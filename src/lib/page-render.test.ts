/**
 * เทสต์ "เปิดหน้าได้จริงไหม" ของสามหน้าที่สร้าง/แก้ 6 ธ.ค. 2569
 *
 * ทำไมต้องมี: บั๊กที่กัดโปรเจกต์นี้หนักสุดคือหน้าเปิดไม่ได้ทั้งที่ tsc/eslint/build
 * และเทสต์ผ่านหมด (หน้า /history 23 ก.ค. · กราฟวงกลม /expenses 5 ส.ค. ·
 * หน้า /team พังทั้งหน้า 2–5 ธ.ค.) ด่านพวกนั้นไม่เคยเรนเดอร์หน้าจริงเลย
 *
 * เทสต์นี้เรียกฟังก์ชันของหน้า (server component) ด้วยข้อมูลรูปร่างเดียวกับของจริง
 * แล้วเรนเดอร์เป็น HTML — จับการพังตอนเรนเดอร์ การอ่านค่าจาก undefined
 * และยืนยันว่าตัวเลขที่ควรขึ้นจอขึ้นจริง
 *
 * ⚠️ สิ่งที่เทสต์นี้พิสูจน์ไม่ได้ (ต้องเช็กด้วยวิธีอื่นเสมอ): RLS ของฐานข้อมูลจริง
 * เพราะ supabase ถูก mock ทั้งก้อน · และการซีเรียลไลซ์ข้าม RSC ของ Next
 * ซึ่งจับด้วย rsc-boundary.test.ts กับการเปิดหน้าจริงบนเบราว์เซอร์
 */

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const KEE = "e41fbbc3-4e23-42ba-9617-fdd2a7db0b7b"
const BOOM_S = "eb2ba498-2f60-4316-9a53-4c422669e8bd"
const BOOM_T = "04b172e3-e506-43d4-b56c-a4691795ae8b"
const LAM = "e293f64a-3749-4acf-b173-f8be632040a3"
const PAT_T = "caf6b117-7dea-4f52-b1ea-c348e7c935c8"
const JOJO = "db8c55e0-9e75-4751-9ba9-a7df36336d4b"

/** ข้อมูลจริงจากฐานข้อมูล ธ.ค. 2569 (ย่อให้พอครบเคส) */
const DATA: Record<string, unknown[]> = {
  therapists: [
    { id: JOJO, name: "โจโจ้", status: "active" },
    { id: BOOM_T, name: "บูม พาร์ตไทม์", status: "active" },
    { id: PAT_T, name: "แพท", status: "active" },
    { id: "resigned-1", name: "กุล", status: "resigned" },
  ],
  staff_members: [
    { id: KEE, name: "กี้ รีเซฟชั่น", role: "พนักงานต้อนรับ", is_active: true, is_part_time: false, therapist_id: null, shares_package_pool: true, started_on: "2026-10-31", confirmed_on: null },
    { id: BOOM_S, name: "บูม รีเซฟชั่น", role: "พนักงานต้อนรับ", is_active: true, is_part_time: false, therapist_id: BOOM_T, shares_package_pool: true, started_on: "2026-10-07", confirmed_on: null },
    { id: LAM, name: "ป้าลำดวน", role: "แม่บ้าน", is_active: true, is_part_time: false, therapist_id: null, shares_package_pool: false, started_on: "2026-11-12", confirmed_on: null },
    // คนเก่าที่ยังไม่มีวันเริ่มงาน — ต้องขึ้นแถบเตือนให้ไล่เก็บ
    { id: "nodate-1", name: "คนเก่าไม่มีวันเริ่ม", role: "พ่อบ้าน", is_active: true, is_part_time: false, therapist_id: null, shares_package_pool: false, started_on: null, confirmed_on: null },
    { id: "gone-1", name: "เค้ก", role: "ผู้ช่วยผู้จัดการ", is_active: false, is_part_time: false, therapist_id: null, shares_package_pool: false, started_on: null, confirmed_on: null },
  ],
  attendance: [
    { work_date: "2026-12-01", staff_id: KEE, therapist_id: null, checked_in_at: "2026-12-01T02:00:00Z", checked_out_at: "2026-12-01T13:30:00Z", created_by: null },
    { work_date: "2026-12-01", staff_id: null, therapist_id: JOJO, checked_in_at: "2026-12-01T02:05:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-01", staff_id: null, therapist_id: PAT_T, checked_in_at: "2026-12-01T02:05:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-02", staff_id: BOOM_S, therapist_id: null, checked_in_at: "2026-12-02T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-02", staff_id: null, therapist_id: JOJO, checked_in_at: "2026-12-02T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-03", staff_id: null, therapist_id: BOOM_T, checked_in_at: "2026-12-03T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-03", staff_id: KEE, therapist_id: null, checked_in_at: "2026-12-03T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-04", staff_id: LAM, therapist_id: null, checked_in_at: "2026-12-04T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-12-04", staff_id: null, therapist_id: PAT_T, checked_in_at: "2026-12-04T02:00:00Z", checked_out_at: null, created_by: null },
    { work_date: "2026-11-10", staff_id: null, therapist_id: PAT_T, checked_in_at: "2026-11-10T02:00:00Z", checked_out_at: null, created_by: null },
    // ป้าลำดวนมาวันที่ 4 และ 6 — คร่อมวันที่ 5 ที่ไม่มีบิลเลย ใช้ดักว่าวันแบบนั้น
    // ถูกนับเป็นวันขาดหรือไม่
    { work_date: "2026-12-06", staff_id: LAM, therapist_id: null, checked_in_at: "2026-12-06T02:00:00Z", checked_out_at: null, created_by: null },
  ],
  shift_plans: [
    { work_date: "2026-12-01", staff_id: BOOM_S, therapist_id: null, plan: "off" },
    { work_date: "2026-12-02", staff_id: KEE, therapist_id: null, plan: "off" },
    { work_date: "2026-12-02", staff_id: null, therapist_id: PAT_T, plan: "leave" },
    // ม.ค. 2570 — ครบทุกประเภทเพื่อให้ตารางเรนเดอร์ทุกสี
    { work_date: "2027-01-13", staff_id: KEE, therapist_id: null, plan: "holiday_comp" },
    { work_date: "2027-01-20", staff_id: KEE, therapist_id: null, plan: "holiday_comp" },
    { work_date: "2027-01-06", staff_id: BOOM_S, therapist_id: null, plan: "personal" },
    { work_date: "2027-01-07", staff_id: BOOM_S, therapist_id: null, plan: "sick" },
    { work_date: "2027-01-08", staff_id: LAM, therapist_id: null, plan: "vacation" },
  ],
  v_leave_balance: [
    { staff_id: KEE, name: "กี้ รีเซฟชั่น", role: "พนักงานต้อนรับ", year: 2027, started_on: null, probation_until: null, comp_entitled: 13, comp_used: 2, comp_remaining: 11, vac_entitled: 0, vac_used: 0, vac_remaining: 0, personal_paid_days: 3, personal_used: 4, personal_unpaid_days: 1, sick_used: 2, sick_paid_cap: 30, legacy_leave_used: 0, comp_payout_baht: 5863, vac_payout_baht: 1066 },
    { staff_id: BOOM_S, name: "บูม รีเซฟชั่น", role: "พนักงานต้อนรับ", year: 2027, started_on: null, probation_until: null, comp_entitled: 13, comp_used: 0, comp_remaining: 13, vac_entitled: 0, vac_used: 0, vac_remaining: 0, personal_paid_days: 3, personal_used: 0, personal_unpaid_days: 0, sick_used: 0, sick_paid_cap: 30, legacy_leave_used: 0, comp_payout_baht: 6500, vac_payout_baht: 0 },
    // ป้าลำดวนเริ่ม 12 พ.ย. 69 — ปี 2570 ยังทำงานไม่ครบ 1 ปีตอนต้นปี สิทธิ์พักร้อนจึงเป็น 0
    { staff_id: LAM, name: "ป้าลำดวน", role: "แม่บ้าน", year: 2027, started_on: "2026-11-12", probation_until: "2027-03-11", comp_entitled: 13, comp_used: 0, comp_remaining: 13, vac_entitled: 0, vac_used: 0, vac_remaining: 0, personal_paid_days: 3, personal_used: 0, personal_unpaid_days: 0, sick_used: 0, sick_paid_cap: 30, legacy_leave_used: 0, comp_payout_baht: 5200, vac_payout_baht: 400 },
  ],
  v_overtime: [
    { id: "ot-1", work_date: "2026-12-01", staff_id: KEE, staff_name: "กี้ รีเซฟชั่น", status: "approved", amount: 100, requested_by: null, note: null, decided_by: null },
    { id: "ot-2", work_date: "2026-12-02", staff_id: BOOM_S, staff_name: "บูม รีเซฟชั่น", status: "pending", amount: 100, requested_by: null, note: null, decided_by: null },
  ],
  v_daily_summary: [
    { sale_date: "2026-12-01", sessions: 8 },
    { sale_date: "2026-12-02", sessions: 6 },
    { sale_date: "2026-12-03", sessions: 7 },
    { sale_date: "2026-12-04", sessions: 5 },
    // วันที่มีแต่ใบเติมเงิน ไม่มีบิลเลย — ต้องไม่ถูกนับเป็น "วันร้านเปิด"
    // (ไม่งั้นหน้านี้จะบอกว่าทุกคนขาด ขัดกับหน้า /team ที่นับจากบิล)
    { sale_date: "2026-12-05", sessions: 0 },
  ],
  sales: [
    { sale_date: "2026-12-01", therapist_id: JOJO, commission: 300, net_amount: 800, is_request: true, customer_id: "c1" },
    { sale_date: "2026-12-03", therapist_id: BOOM_T, commission: 400, net_amount: 1000, is_request: false, customer_id: "c2" },
    { sale_date: "2026-12-04", therapist_id: PAT_T, commission: 250, net_amount: 700, is_request: false, customer_id: "c1" },
  ],
  v_therapist_daily: [
    { work_date: "2026-12-01", therapist_id: JOJO, sessions: 2, total_commission: 300, request_fee: 50, guarantee_amount: 200, total_income: 550, status: "ok" },
    { work_date: "2026-12-03", therapist_id: BOOM_T, sessions: 1, total_commission: 400, request_fee: 0, guarantee_amount: 100, total_income: 500, status: "ok" },
    { work_date: "2026-12-04", therapist_id: PAT_T, sessions: 1, total_commission: 250, request_fee: 0, guarantee_amount: 250, total_income: 500, status: "ok" },
    { work_date: "2026-11-10", therapist_id: PAT_T, sessions: 3, total_commission: 700, request_fee: 100, guarantee_amount: 0, total_income: 800, status: "ok" },
  ],
  v_staff_month: [
    { staff_id: KEE, therapist_id: null, name: "กี้ รีเซฟชั่น", role: "พนักงานต้อนรับ", month: "2026-12-01", base_salary: 16000, month_base_salary: 16000, daily_rate: 533, net_salary: 16000, salary_deduction: 0, commission: 0, ot_amount: 200, ot_days: 2, package_commission: 300, package_topups: 2, therapist_days: 0, unpaid_leave_days: 0, unpaid_leave_deduction: 0, reception_days: 24, guarantee_days: 0, shares_package_pool: true, started_on: null, total_income: 16500 },
    { staff_id: BOOM_S, therapist_id: BOOM_T, name: "บูม รีเซฟชั่น", role: "พนักงานต้อนรับ", month: "2026-12-01", base_salary: 15000, month_base_salary: 15000, daily_rate: 500, net_salary: 13500, salary_deduction: 1500, commission: 1600, ot_amount: 100, ot_days: 1, package_commission: 300, package_topups: 1, therapist_days: 3, unpaid_leave_days: 0, unpaid_leave_deduction: 0, reception_days: 2, guarantee_days: 1, shares_package_pool: true, started_on: null, total_income: 15500 },
    { staff_id: LAM, therapist_id: null, name: "ป้าลำดวน", role: "แม่บ้าน", month: "2026-12-01", base_salary: 12000, month_base_salary: 12000, daily_rate: 400, net_salary: 11200, salary_deduction: 0, commission: 0, ot_amount: 0, ot_days: 0, package_commission: 0, package_topups: 0, therapist_days: 0, unpaid_leave_days: 2, unpaid_leave_deduction: 800, reception_days: 3, guarantee_days: 0, shares_package_pool: false, started_on: "2026-11-12", total_income: 11200 },
  ],
  staff_pay: [
    { staff_id: KEE, base_salary: 16000 },
    { staff_id: BOOM_S, base_salary: 15000 },
    { staff_id: LAM, base_salary: 12000 },
  ],
  v_package_commission_month: [
    { commission: 120, topups: 2, sold_amount: 4000, goes_to_pool: false, seller_kind: "therapist", seller_id: PAT_T, month: "2026-12-01", seller_name: "แพท" },
  ],
}

/** ตารางที่ถูกสั่งให้ "อ่านไม่สำเร็จ" ในเทสต์นั้น */
let failing = new Set<string>()
/** ตารางที่ให้คืนลิสต์ว่าง (เลียนแบบ RLS ปิดสิทธิ์) */
let empty = new Set<string>()

type Row = Record<string, unknown>

/** ตัวปลอมของ supabase-js เท่าที่หน้าเหล่านี้เรียกใช้ */
function fakeClient() {
  const builder = (table: string) => {
    const rows = () =>
      failing.has(table) || empty.has(table) ? [] : ((DATA[table] ?? []) as Row[])
    const filters: ((r: Row) => boolean)[] = []
    const result = () => {
      if (failing.has(table)) return { data: null, error: { message: `อ่าน ${table} ไม่สำเร็จ` }, count: null }
      const data = rows().filter((r) => filters.every((f) => f(r)))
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
      neq: (col: string, v: unknown) => {
        filters.push((r) => String(r[col] ?? "") !== String(v))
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
      maybeSingle: () => {
        const r = result()
        return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error })
      },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return api
  }
  return { from: (table: string) => builder(table), rpc: () => Promise.resolve({ data: null, error: null }) }
}

let role = "admin"

// หน้า /settings มีฟอร์มที่เป็น client component และ import server action มา
// ซึ่งลากเอา @/lib/line (import "server-only") เข้ามาในกราฟโมดูลแบนของ vitest
// ของจริงไม่พังเพราะ "use server" กันขอบให้ — ที่นี่จึงปิดปากมันแทน
vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fakeClient() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: async () => ({ id: "u1", role }) }))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
  // หน้า /shifts มีตารางที่เป็น client component และเรียก useRouter ตอนเรนเดอร์
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}))

async function renderPage(
  mod: Promise<{ default: (args: never) => Promise<unknown> }>,
  args: unknown
): Promise<string> {
  const Page = (await mod).default
  const tree = await Page(args as never)
  return renderToStaticMarkup(tree as React.ReactElement)
}

const attendancePage = (month?: string) =>
  renderPage(import("../app/(app)/attendance/page"), {
    searchParams: Promise.resolve(month ? { month } : {}),
  })
const shiftsPage = (month?: string) =>
  renderPage(import("../app/(app)/shifts/page"), {
    searchParams: Promise.resolve(month ? { month } : {}),
  })
const teamPage = (from?: string, to?: string) =>
  renderPage(import("../app/(app)/team/page"), {
    searchParams: Promise.resolve(from ? { from, to } : {}),
  })
const settingsPage = () => renderPage(import("../app/(app)/settings/page"), {})
const staffPage = (id: string, month = "2026-12-01") =>
  renderPage(import("../app/(app)/team/[id]/page"), {
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({ month }),
  })
const therapistPage = (id: string, month = "2026-12-01") =>
  renderPage(import("../app/(app)/team/therapist/[id]/page"), {
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({ month }),
  })

beforeEach(() => {
  failing = new Set()
  empty = new Set()
  role = "admin"
  vi.useFakeTimers()
  // เวลาร้าน = UTC+7 · ตั้งให้ "วันนี้" = 6 ธ.ค. 2569 ตรงกับข้อมูลจริง
  vi.setSystemTime(new Date("2026-12-06T05:00:00Z"))
})

describe("หน้าตารางเข้างาน /attendance", () => {
  it("เรนเดอร์ได้ และโชว์คนครบทุกกลุ่มโดยพี่บูมไม่ซ้ำสองแถว", async () => {
    const html = await attendancePage("2026-12")
    expect(html).toContain("ตารางเข้างานจริง")
    expect(html).toContain("กี้ รีเซฟชั่น")
    expect(html).toContain("ป้าลำดวน")
    expect(html).toContain("โจโจ้")
    // หมอที่เป็นพนักงานด้วย ต้องไม่โผล่ในกลุ่มหมอ
    expect(html).not.toContain("บูม พาร์ตไทม์")
    expect(html).toContain("บูม รีเซฟชั่น")
    // หมอที่ลาออกและไม่มีแถวเข้างาน ไม่ต้องโชว์
    expect(html).not.toContain("กุล")
    // พนักงานที่ลาออกแล้วและไม่ได้มาเดือนนี้ ไม่ต้องโชว์
    expect(html).not.toContain("เค้ก")
  })

  it("มี OT ขึ้นในสรุปท้ายชื่อ และนับเฉพาะใบที่อนุมัติแล้ว", async () => {
    const html = await attendancePage("2026-12")
    expect(html).toContain("OT 1") // กี้ อนุมัติ 1 วัน
    expect(html).toContain("วัน OT (อนุมัติแล้ว)")
  })

  it("วันที่ไม่มีบิลเลย (มีแต่ใบเติมเงิน) ต้องไม่ถูกนับเป็นวันขาด", async () => {
    const html = await attendancePage("2026-12")
    // ป้าลำดวนมาวันที่ 4 และ 6 · วันที่ 5 มีแต่ใบเติมเงิน ไม่มีบิล
    // ถ้าเผลอนับวันนั้นเป็น "วันร้านเปิด" เธอจะถูกนับขาด 1 วันทันที
    const row = html.slice(html.indexOf("ป้าลำดวน"), html.indexOf("ป้าลำดวน") + 300)
    expect(row).toContain("มา 2")
    expect(row).not.toContain("ขาด")
  })

  it("อ่านข้อมูลไม่สำเร็จ ต้องขึ้นกรอบแดง ไม่ใช่ตารางว่างเงียบ ๆ", async () => {
    failing.add("attendance")
    const html = await attendancePage("2026-12")
    expect(html).toContain("อ่านข้อมูลไม่สำเร็จ")
  })

  it("เดือนที่ยังไม่มีข้อมูลเลย ก็เรนเดอร์ได้ ไม่พัง", async () => {
    const html = await attendancePage("2027-03")
    expect(html).toContain("ตารางเข้างานจริง")
  })

  it("เดือนในพารามิเตอร์ที่ไม่ถูกรูปแบบ ต้องตกไปใช้เดือนปัจจุบัน ไม่พัง", async () => {
    const html = await attendancePage("2026-13")
    expect(html).toContain("ธันวาคม")
  })

  it("บัญชีพนักงานทั่วไปเข้าไม่ได้", async () => {
    role = "staff"
    await expect(attendancePage("2026-12")).rejects.toThrow("REDIRECT /")
  })
})

describe("หน้าจัดวันหยุด /shifts", () => {
  it("เรนเดอร์ได้ และโชว์ทั้งหมอและพนักงาน", async () => {
    const html = await shiftsPage("2026-12")
    expect(html).toContain("จัดวันหยุดล่วงหน้า")
    expect(html).toContain("กี้ รีเซฟชั่น")
    expect(html).toContain("ป้าลำดวน")
    expect(html).toContain("โจโจ้")
  })

  it("ปี 2569 ยังไม่มีสิทธิ์ — ต้องไม่โชว์การ์ดสรุป", async () => {
    const html = await shiftsPage("2026-12")
    expect(html).not.toContain("สิทธิ์การลา ปี")
  })

  it("ปี 2570 โชว์ยอดคงเหลือทุกสิทธิ์ และยอดพักร้อนค้างที่ต้องจ่ายตอนลาออก", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain("สิทธิ์การลา ปี 2570")
    // ชดเชยรายคนข้างชื่อ: ใช้ไป 2 จาก 13
    expect(html).toContain("ชด 2/13")
    // พักร้อนค้างรายคน และยอดรวม 1,066 + 0 + 400 (ม.67 ต้องจ่ายตอนเลิกจ้าง)
    expect(html).toContain("1,066")
    expect(html).toContain("1,466")
  })

  it("ห้ามสัญญาจ่ายคืนวันหยุดชดเชยสิ้นปี เจ้าของร้านตัดข้อนี้ออกแล้ว 22 ธ.ค. 69", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).not.toContain("จ่ายคืนสิ้นปี")
    expect(html).not.toContain("จ่ายเป็นเงินตอนสิ้นปี")
    // 17,563 = ยอดกันไว้จ่ายคืนชดเชยของเดิม ต้องไม่โผล่ที่ไหนอีก
    expect(html).not.toContain("17,563")
  })

  it("หน้าจอต้องไม่อธิบายกติกาการลา เจ้าของร้านแจ้งเป็นกฎทีเดียว (สั่ง 23 ธ.ค. 69)", async () => {
    const html = await shiftsPage("2027-01")
    for (const ประโยคกติกา of [
      "30 วันทำงาน",
      "ไม่มีเพดาน",
      "ม.67",
      "3 วันแรกของปี",
      "ระหว่างทดลองงาน",
      "ไม่เกิน 2 วัน",
      "สิทธิ์ยังสะสม",
    ]) {
      expect(html).not.toContain(ประโยคกติกา)
    }
    // แต่ของที่ต้องใช้ทำงานต้องยังอยู่: ตัวเลขสิทธิ์ คำอธิบายสี และคำเตือนวันเริ่มงาน
    expect(html).toContain("สิทธิ์การลา ปี 2570")
    expect(html).toContain("ชด 2/13")
    expect(html).toContain("ยังไม่ได้กรอกวันเริ่มงาน")
    expect(html).toContain("= วันหยุดชดเชย")
  })

  it("คนที่ยังทำงานไม่ครบ 1 ปี ต้องขึ้นว่ายังไม่มีสิทธิ์พักร้อน ไม่ใช่เลข 0", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain("ยังไม่ครบ 1 ปี")
  })

  it("คนที่ยังไม่ได้กรอกวันเริ่มงาน ต้องเตือนให้เห็น ไม่ใช่เงียบแล้วให้สิทธิ์ 0", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain("ไม่มีวันเริ่มงาน")
    expect(html).toContain("ยังไม่ได้กรอกวันเริ่มงาน")
  })

  it("คนที่ยังทดลองงานอยู่ ต้องขึ้นวันที่พ้นทดลองงานข้างชื่อ", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain("ทดลองงานถึง 11/03")
  })

  it("ผู้จัดการต้องไม่เห็นยอดพักร้อนค้างเป็นบาท (บัญชีใช้ร่วมกันทั้งร้าน)", async () => {
    role = "manager"
    try {
      const html = await shiftsPage("2027-01")
      // ตัวเลขสิทธิ์ยังต้องเห็น ไม่งั้นจัดวันหยุดไม่ได้
      expect(html).toContain("ชด 2/13")
      expect(html).toContain("สิทธิ์การลา ปี 2570")
      // แต่ยอดเงินต้องหายทั้งหัวตาราง ช่อง และแถวรวม
      expect(html).not.toContain("พักร้อนค้าง")
      expect(html).not.toContain("1,066")
      expect(html).not.toContain("1,466")
      expect(html).not.toContain("รวมที่ต้องกันไว้")
    } finally {
      role = "admin"
    }
  })

  it("เจ้าของร้านยังเห็นยอดพักร้อนค้างตามเดิม", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain("พักร้อนค้าง")
    expect(html).toContain("1,066")
    expect(html).toContain("1,466")
  })

  it("ลากิจที่เกินโควตาต้องเห็นว่าเกิน แต่ไม่ต้องอธิบายเรื่องค่าจ้างบนจอ", async () => {
    const html = await shiftsPage("2027-01")
    // กี้ใช้ลากิจ 4 วัน จากโควตา 3 — ต้องเห็นว่าเกิน
    expect(html).toContain("4/3")
    expect(html).toContain("(เกิน)")
    // แต่ห้ามอธิบายผลเรื่องเงิน เจ้าของร้านแจ้งเอง (23 ธ.ค. 69)
    expect(html).not.toContain("ไม่ได้ค่าจ้าง")
  })

  it("แผนทุกประเภทขึ้นช่องของตัวเองในตาราง", async () => {
    const html = await shiftsPage("2027-01")
    expect(html).toContain(">ชด<")
    expect(html).toContain(">กิจ<")
    expect(html).toContain(">ป่วย<")
    expect(html).toContain(">พัก<")
  })

  it("บัญชีพนักงานทั่วไปเข้าไม่ได้", async () => {
    role = "staff"
    await expect(shiftsPage("2026-12")).rejects.toThrow("REDIRECT /")
  })
})

describe("หน้าทีมงาน /team", () => {
  it("เรนเดอร์ได้ และโชว์รวมรับจริงรายคนของเดือนนั้น", async () => {
    const html = await teamPage()
    expect(html).toContain("ทีมงาน")
    expect(html).toContain("รวมรับจริง")
    expect(html).toContain("16,500")
    expect(html).toContain("15,500")
    // ป้าลำดวนลาระหว่างทดลองงาน 2 วัน → 12,000 − 800 = 11,200
    expect(html).toContain("11,200")
  })

  it("ชื่อหมอกดได้ · หมอที่เป็นพนักงานด้วยลิงก์ไปหน้าฝั่งพนักงาน", async () => {
    const html = await teamPage()
    expect(html).toContain(`/team/therapist/${JOJO}?month=2026-12-01`)
    // บูม: ลิงก์ของโปรไฟล์หมอต้องชี้ไปหน้าพนักงาน ไม่ใช่หน้าหมอ
    expect(html).not.toContain(`/team/therapist/${BOOM_T}`)
    expect(html).toContain(`/team/${BOOM_S}?month=2026-12-01`)
  })

  it("ช่วงที่ไม่ใช่เดือนเต็ม ต้องไม่โชว์รวมรับจริง (และไม่โชว์ 0 ฿)", async () => {
    const html = await teamPage("2026-12-01", "2026-12-15")
    expect(html).toContain("ไม่ใช่เดือนเต็ม")
    // หัวคอลัมน์ต้องไม่มี (คำอธิบายใต้หัวตารางพูดถึงคำนี้ได้ จึงเช็กเฉพาะหัวคอลัมน์)
    expect(html).not.toContain(">รวมรับจริง<")
  })

  it("อ่านรวมรับจริงไม่สำเร็จ ต้องซ่อนคอลัมน์พร้อมบอกเหตุผล", async () => {
    failing.add("v_staff_month")
    const html = await teamPage()
    expect(html).toContain("อ่านรวมรับจริงไม่สำเร็จ")
    expect(html).not.toContain(">รวมรับจริง<")
  })

  it("ผู้จัดการเปิดได้ และไม่เห็นการ์ดแก้เงินเดือน", async () => {
    role = "manager"
    const html = await teamPage()
    expect(html).toContain("รวมรับจริง")
    expect(html).not.toContain("เงินเดือนตั้งต้นพนักงานประจำ")
  })
})

describe("หน้าตั้งค่า /settings — แท็บคนในทีม", () => {
  it("เปิดมาเจอแท็บคนในทีมก่อน พร้อมปุ่มเพิ่มคน", async () => {
    const html = await settingsPage()
    expect(html).toContain("เพิ่มคนเข้าทีม")
    expect(html).toContain("ป้าลำดวน")
    expect(html).toContain("กี้ รีเซฟชั่น")
  })

  it("คนที่ยังไม่มีวันเริ่มงาน ต้องขึ้นแถบเตือนพร้อมชื่อ", async () => {
    const html = await settingsPage()
    expect(html).toContain("ยังไม่ได้กรอกวันเริ่มงาน")
    expect(html).toContain("คนเก่าไม่มีวันเริ่ม")
  })

  it("คนลาออกแล้วต้องไม่ถูกไล่ตามเรื่องข้อมูลไม่ครบ", async () => {
    const html = await settingsPage()
    const warn = html.slice(html.indexOf("ยังไม่ได้กรอกวันเริ่มงาน"))
    expect(warn.slice(0, 500)).not.toContain("เค้ก")
  })

  it("คนที่ยังทดลองงานอยู่ ต้องติดป้ายบอกวันพ้นทดลองงาน", async () => {
    // ป้าลำดวนเริ่ม 12 พ.ย. 69 → พ้น 11 มี.ค. 70
    const html = await settingsPage()
    expect(html).toContain("ทดลองงานถึง 11 มี.ค. 2570")
  })

  it("คนที่ลงนวดเองด้วยต้องติดป้ายให้เห็น ไม่ต้องไปเปิดอีกแท็บ", async () => {
    expect(await settingsPage()).toContain("ลงนวดด้วย")
  })

  it("ผู้จัดการต้องเห็นว่าช่องเงินเดือนไม่ใช่ของตัวเอง", async () => {
    role = "manager"
    try {
      expect(await settingsPage()).toContain("รอเจ้าของร้านใส่ให้")
    } finally {
      role = "admin"
    }
  })

  it("อ่าน staff_pay ไม่ได้ (RLS ปิด) ต้องยังเรนเดอร์รายชื่อได้ ไม่ใช่ทั้งหน้าพัง", async () => {
    empty = new Set(["staff_pay"])
    try {
      expect(await settingsPage()).toContain("ป้าลำดวน")
    } finally {
      empty = new Set()
    }
  })
})

describe("หน้ารายได้รายคนของพนักงาน /team/[id]", () => {
  it("คนที่ลาระหว่างทดลองงาน ต้องโชว์บรรทัดหักเงินแยกจากหักวันไปเป็นหมอ", async () => {
    const html = await staffPage(LAM)
    expect(html).toContain("หักวันลาระหว่างทดลองงาน")
    expect(html).toContain("2 วัน")
    expect(html).toContain("800")
    // เงินเดือนหลังหัก 12,000 − 800
    expect(html).toContain("11,200")
  })

  it("คนที่ไม่มีวันลาที่ถูกหัก ต้องไม่โชว์บรรทัดนั้นเลย", async () => {
    const html = await staffPage(KEE)
    expect(html).not.toContain("หักวันลาระหว่างทดลองงาน")
  })

  it("หักวันที่ไปเป็นหมอยังคิดแยกกันกับวันลา", async () => {
    const html = await staffPage(BOOM_S)
    expect(html).toContain("หักวันที่ไปเป็นหมอ")
    expect(html).not.toContain("หักวันลาระหว่างทดลองงาน")
  })
})

describe("หน้าค่ามือรายคนของหมอ /team/therapist/[id]", () => {
  it("เรนเดอร์ได้ และโชว์ค่ามือจาก view ไม่ใช่คอมในบิล", async () => {
    const html = await therapistPage(PAT_T)
    expect(html).toContain("แพท")
    expect(html).toContain("ค่ามือรวมเดือนนี้")
    expect(html).toContain("500") // total_income ของวันที่ 4
    expect(html).toContain("ใช้ประกัน 500")
  })

  it("หมอที่เป็นพนักงานด้วย ต้องมีทางไปหน้าฝั่งพนักงาน", async () => {
    const html = await therapistPage(BOOM_T)
    expect(html).toContain(`/team/${BOOM_S}?month=2026-12-01`)
  })

  it("เดือนก่อน 1 ธ.ค. 69 คอมแพ็กเกจฝั่งหมอต้องไม่โชว์ตัวเลข", async () => {
    const html = await therapistPage(PAT_T, "2026-11-01")
    expect(html).toContain("ก่อน 1 ธ.ค. 69")
  })

  it("ไม่มีหมอคนนี้ → notFound", async () => {
    await expect(therapistPage("ไม่มีจริง")).rejects.toThrow("NOT_FOUND")
  })

  it("บัญชีพนักงานทั่วไปเข้าไม่ได้", async () => {
    role = "staff"
    await expect(therapistPage(PAT_T)).rejects.toThrow("REDIRECT /")
  })
})
