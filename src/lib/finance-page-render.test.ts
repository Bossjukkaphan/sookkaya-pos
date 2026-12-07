/**
 * เทสต์ "เปิดหน้าได้จริงไหม" ของหน้าที่แก้ตอนเพิ่มค่าธรรมเนียมบัตรเครดิต (7 ธ.ค. 2569)
 *
 * ทำไมต้องมี: งานนี้แก้หน้า /finance · /finance/unit-economics · /reports แต่คนทำ
 * เข้าแอปด้วยบัญชีเจ้าของร้านไม่ได้ จึงเปิดดูด้วยตาไม่ได้เลย ด่าน tsc/eslint/build
 * ไม่เคยเรนเดอร์หน้าจริง (เคยปล่อยหน้า /history, /expenses, /team พังมาแล้ว)
 * เทสต์นี้เรียก server component ของหน้าด้วยข้อมูลรูปร่างเดียวกับของจริงแล้วเรนเดอร์เป็น HTML
 *
 * ⚠️ พิสูจน์ไม่ได้: RLS จริง (supabase ถูก mock) และสูตรเงิน (อยู่ใน view ตรวจที่
 * reconciliation.sql) — ที่นี่ตรวจแค่ว่าหน้าไม่พังและเลขที่ view ส่งมาขึ้นจอถูกช่อง
 */

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Row = Record<string, unknown>

/** ข้อมูลรูปร่างเดียวกับของจริง: พ.ย. 2569 รูดบัตร 153,760 → ค่าธรรมเนียม 3,075.20 */
let DATA: Record<string, Row[]> = {}

function baseData(): Record<string, Row[]> {
  return {
    settings: [
      { key: "monthly_target", value: "400000" },
      { key: "credit_card_fee_pct", value: "2" },
    ],
    v_monthly_pl: [
      {
        month: "2026-10", net_revenue: 410077.36, cash_in: 430000, sessions: 500,
        commission_cost: 150000, guarantee_topup: 0, expense_total: 317519.31,
        fixed_cost: 100000, variable_cost: 180000, onetime_cost: 37519.31,
        payroll_paid: 90000, profit_cash: 89498.85, profit_accrual: 96418.85,
        prev_net_revenue: null, ytd_net_revenue: 0, ytd_profit_cash: 0,
        card_charged: 152960, card_fee: 3059.2,
      },
      {
        month: "2026-11", net_revenue: 417973.71, cash_in: 440000, sessions: 510,
        commission_cost: 160000, guarantee_topup: 0, expense_total: 288699.91,
        fixed_cost: 100000, variable_cost: 150000, onetime_cost: 38699.91,
        payroll_paid: 90000, profit_cash: 126198.6, profit_accrual: 115833.6,
        prev_net_revenue: 410077.36, ytd_net_revenue: 0, ytd_profit_cash: 0,
        card_charged: 153760, card_fee: 3075.2,
      },
    ],
    // สามงวดค่ามือของเดือน — ไม่ให้แถบเตือน "งวดค่ามือผิดปกติ" ขึ้นมากวน
    expenses: [
      { item: "ค่ามือพนักงานนวด 1-10/11/69", amount: 40000, expense_date: "2026-11-11", category: "HR / payroll (ค่ามือหมอ)", cost_type: "variable" },
      { item: "ค่ามือพนักงานนวด 11-20/11/69", amount: 41000, expense_date: "2026-11-21", category: "HR / payroll (ค่ามือหมอ)", cost_type: "variable" },
      { item: "ค่ามือพนักงานนวด 21-30/11/69", amount: 42000, expense_date: "2026-12-01", category: "HR / payroll (ค่ามือหมอ)", cost_type: "variable" },
    ],
    v_card_fee_daily: [
      { fee_date: "2026-11-05", card_charged: 53760, card_fee: 1075.2 },
      { fee_date: "2026-11-20", card_charged: 100000, card_fee: 2000 },
    ],
    v_daily_summary: [
      { sale_date: "2026-11-05", sessions: 10, volume: 20000, net_revenue: 20000, discount_total: 0, cash_in: 120000, room_fee_total: 0 },
      { sale_date: "2026-11-20", sessions: 12, volume: 24000, net_revenue: 24000, discount_total: 0, cash_in: 150000, room_fee_total: 0 },
    ],
    member_topups: [
      { cash_received: 100000, payment_method: "บัตรเครดิต", tier: "Gold" },
    ],
    v_bill_payments: [
      { bill_key: "b1", method: "บัตรเครดิต", amount: 53760 },
    ],
    services: [
      { name: "นวดแผนไทย 60 นาที", price: 450, commission: 180, material_cost: 20, is_active: true, duration_min: 60 },
    ],
  }
}

/** supabase ปลอม เท่าที่หน้าเหล่านี้เรียกใช้ */
function fakeClient() {
  const builder = (table: string) => {
    const filters: ((r: Row) => boolean)[] = []
    const result = () => {
      const data = (DATA[table] ?? []).filter((r) => filters.every((f) => f(r)))
      return { data, error: null, count: data.length }
    }
    const api: Record<string, unknown> = {
      select: () => api,
      order: () => api,
      limit: () => api,
      eq: (col: string, v: unknown) => {
        filters.push((r) => String(r[col] ?? "") === String(v))
        return api
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.map(String).includes(String(r[col] ?? "")))
        return api
      },
      ilike: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, "").toLowerCase()
        filters.push((r) => String(r[col] ?? "").toLowerCase().includes(needle))
        return api
      },
      gte: (col: string, v: string) => {
        filters.push((r) => String(r[col] ?? "") >= v)
        return api
      },
      lte: (col: string, v: string) => {
        filters.push((r) => String(r[col] ?? "") <= v)
        return api
      },
      lt: (col: string, v: string) => {
        filters.push((r) => String(r[col] ?? "") < v)
        return api
      },
      gt: (col: string, v: number | string) => {
        filters.push((r) =>
          typeof v === "number" ? Number(r[col] ?? 0) > v : String(r[col] ?? "") > v
        )
        return api
      },
      maybeSingle: () => Promise.resolve({ data: result().data[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return api
  }
  return {
    from: (table: string) => builder(table),
    rpc: () => Promise.resolve({ data: null, error: null }),
  }
}

let role = "admin"

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fakeClient() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: async () => ({ id: "u1", role }) }))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))

async function renderPage(
  mod: Promise<{ default: (args: never) => Promise<unknown> }>,
  args: unknown
): Promise<string> {
  const Page = (await mod).default
  const tree = await Page(args as never)
  return renderToStaticMarkup(tree as React.ReactElement)
}

const financePage = (month = "2026-11") =>
  renderPage(import("../app/(app)/finance/page"), {
    searchParams: Promise.resolve({ month }),
  })
const unitPage = (month = "2026-11") =>
  renderPage(import("../app/(app)/finance/unit-economics/page"), {
    searchParams: Promise.resolve({ month }),
  })
const reportsPage = () =>
  renderPage(import("../app/(app)/reports/page"), {
    searchParams: Promise.resolve({ from: "2026-11-01", to: "2026-11-30" }),
  })

beforeEach(() => {
  DATA = baseData()
  role = "admin"
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-07T05:00:00Z"))
})

describe("หน้าการเงิน /finance", () => {
  it("เรนเดอร์ได้ และโชว์ค่าธรรมเนียมบัตรพร้อมอัตราที่ตั้งไว้", async () => {
    const html = await financePage()
    expect(html).toContain("ค่าธรรมเนียมบัตรเครดิต 2%")
    // ติดลบในการ์ดกำไร — ต้องขึ้นเป็นรายจ่าย ไม่ใช่รายรับ
    expect(html).toContain("-3,075.2")
    // บรรทัดอธิบายที่มา: ยอดรูดบัตรรวมของเดือน
    expect(html).toContain("153,760")
  })

  it("อัตราในหน้าจอมาจาก settings ไม่ใช่ตัวเลขฝังในโค้ด", async () => {
    DATA.settings = [{ key: "credit_card_fee_pct", value: "2.5" }]
    const html = await financePage()
    expect(html).toContain("ค่าธรรมเนียมบัตรเครดิต 2.5%")
  })

  it("อัตราเป็นค่าขยะ ป้ายตกไปที่ 2% ไม่ใช่ 0% และหน้าไม่พัง", async () => {
    DATA.settings = [{ key: "credit_card_fee_pct", value: "สองเปอร์เซ็นต์" }]
    const html = await financePage()
    expect(html).toContain("ค่าธรรมเนียมบัตรเครดิต 2%")
    expect(html).not.toContain("ค่าธรรมเนียมบัตรเครดิต 0%")
  })

  it("ไม่มีแถว settings เลยก็ยังเปิดได้ (อ่านไม่สำเร็จห้ามทำหน้าล่ม)", async () => {
    DATA.settings = []
    const html = await financePage()
    expect(html).toContain("ค่าธรรมเนียมบัตรเครดิต 2%")
  })

  it("คอลัมน์รายจ่ายในตาราง 6 เดือนรวมค่าธรรมเนียมบัตร ให้สามคอลัมน์บวกกันลงตัว", async () => {
    const html = await financePage()
    // 288,699.91 + 3,075.20 = 291,775.11 · และ 417,973.71 − 291,775.11 = 126,198.60 = กำไร
    expect(html).toContain("291,775.11")
  })

  it("เดือนที่ไม่มียอดรูดบัตร ไม่ขึ้นบรรทัดอธิบายยอดรูด", async () => {
    DATA.v_monthly_pl = [
      { ...baseData().v_monthly_pl[1], card_charged: 0, card_fee: 0 },
    ]
    const html = await financePage()
    expect(html).toContain("ค่าธรรมเนียมบัตรเครดิต 2%")
    expect(html).not.toContain("ธนาคารหัก")
    // ห้ามขึ้น "-0 ฿" — ค่าธรรมเนียมศูนย์ที่ถูกใส่ลบหน้าจะกลายเป็น -0 ถ้าไม่ดัก
    expect(html).not.toContain("-0 ฿")
  })
})

describe("หน้าจุดคุ้มทุน /finance/unit-economics", () => {
  it("นับค่าธรรมเนียมบัตรเป็นต้นทุนผันแปร ไม่งั้นกำไรต่อเซสชันดูดีเกินจริง", async () => {
    const html = await unitPage()
    // variable 150,000 + fee 3,075.20 = 153,075.20 ÷ 510 เซสชัน = 300 (ปัดแล้ว)
    expect(html).toContain("300")
    // รายได้/เซสชัน 417,973.71 ÷ 510 = 820 → กำไรต่อเซสชัน 820 − 300 = 520
    expect(html).toContain("520")
  })
})

describe("หน้ารายงาน /reports", () => {
  it("โชว์เงินเข้าสุทธิหลังหักค่าธรรมเนียมบัตร โดยไม่แก้เลขเงินเข้าเดิม", async () => {
    const html = await reportsPage()
    expect(html).toContain("หักค่าธรรมเนียมบัตรเครดิต")
    expect(html).toContain("เงินเข้าสุทธิที่ธนาคารโอนให้")
    // เงินเข้า 270,000 · ค่าธรรมเนียม 3,075.20 → สุทธิ 266,924.80
    expect(html).toContain("270,000")
    expect(html).toContain("266,924.8")
  })

  it("ช่วงที่ไม่มีการรูดบัตรเลย ไม่ขึ้นบล็อกค่าธรรมเนียม", async () => {
    DATA.v_card_fee_daily = []
    const html = await reportsPage()
    expect(html).not.toContain("หักค่าธรรมเนียมบัตรเครดิต")
  })
})
