import { beforeEach, describe, expect, it, vi } from "vitest"

// mock ทุกอย่างที่แตะ Next/Supabase/เวลา — เทสต์เฉพาะลอจิกด่านเครดิตของ action
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))
// "วันนี้" ตรึงไว้ที่ 2026-08-11 (หลังวันหมดอายุที่ใช้ในเทสต์ทุกเคส) เพื่อพิสูจน์ว่าด่านเครดิต
// เทียบกับวันที่ของบิลจริง ไม่ใช่วันนี้ — ถ้าโค้ดสลับไปใช้ todayInShopTz() แทน เทสต์กลุ่มนี้ต้องล้ม
vi.mock("@/lib/datetime", () => ({
  todayInShopTz: vi.fn(() => "2026-08-11"),
  nowTimeInShopTz: vi.fn(() => "10:00"),
}))

import { getMyProfile } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { MEMBER_CREDIT_METHOD } from "@/lib/constants"
import { createSale, updateSale } from "./sale-actions"

const CUST = "22222222-2222-2222-2222-222222222222"
const CUST_OLD = "33333333-3333-3333-3333-333333333333"
const CUST_NEW = "44444444-4444-4444-4444-444444444444"
const QUEUE = "55555555-5555-5555-5555-555555555555"
const SALE = "66666666-6666-6666-6666-666666666666"

type Result = { data: unknown; error?: { message: string } | null; count?: number }

/** โต๊ะปลอมแบบ sequence — เรียก from(table) ครั้งที่ N ได้ผลลัพธ์ตัวที่ N (ค้างตัวสุดท้ายถ้าเรียกเกิน)
 * รองรับทุกเมธอดที่ action เหล่านี้ใช้: select/eq/or/order/limit/gt/not/insert/update/delete
 * แล้วจบด้วย .single()/.maybeSingle() หรือ await ตรงๆ (แบบ thenable) ก็ได้ทั้งคู่ */
function seqTable(results: Result[], capture?: { insert?: unknown[]; update?: unknown[] }) {
  let i = 0
  return () => {
    const result = results[Math.min(i, results.length - 1)]
    i++
    const q: Record<string, unknown> = {}
    q.select = vi.fn(() => q)
    q.eq = vi.fn(() => q)
    q.or = vi.fn(() => q)
    q.order = vi.fn(() => q)
    q.limit = vi.fn(() => q)
    q.gt = vi.fn(() => q)
    q.not = vi.fn(() => q)
    q.insert = vi.fn((row: unknown) => {
      capture?.insert?.push(row)
      return q
    })
    q.update = vi.fn((row: unknown) => {
      capture?.update?.push(row)
      return q
    })
    q.delete = vi.fn(() => q)
    q.single = vi.fn(async () => result)
    q.maybeSingle = vi.fn(async () => result)
    q.then = (resolve: (r: Result) => void) => resolve(result)
    return q
  }
}

function fakeSupabase(tables: Record<string, () => unknown>) {
  const from = vi.fn((table: string) => {
    const factory = tables[table]
    if (!factory) throw new Error(`unexpected table: ${table}`)
    return factory()
  })
  return {
    from,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1", email: "boss@test.com" } } })) },
  }
}

/** แถวใบเครดิตใน v_topup_balances — โลกใหม่: ด่านเครดิตอ่านรายใบ ไม่ใช่ยอดรวมกระปุก */
const TOPUP_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
function bucketRow(over: Record<string, unknown>) {
  return {
    topup_id: TOPUP_A,
    tier: "Silver",
    topup_date: "2026-01-01",
    expiry_date: "2026-12-31",
    remaining: 0,
    recognize_ratio: 1,
    is_active: true,
    ...over,
  }
}

function baseFormData(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getMyProfile).mockResolvedValue({
    id: "u1", email: "boss@test.com", full_name: "Boss", role: "manager",
  } as never)
})

describe("createSale — ด่านเครดิตหมดอายุ", () => {
  it("เทียบวันหมดอายุกับวันที่ของบิล (คิวที่ผูก) ไม่ใช่วันนี้ — บิลที่ให้บริการก่อนหมดอายุต้องบันทึกได้แม้วันนี้เลยวันหมดอายุไปแล้ว", async () => {
    // คิวถูกจองไว้วันที่ 2026-07-01 (ก่อนหมดอายุ 2026-07-15) แต่พนักงานเพิ่งมาคีย์บิลวันนี้ (ตรึงไว้ 2026-08-11
    // ซึ่งเลยวันหมดอายุไปแล้ว) — ถ้าด่านเครดิตใช้ "วันนี้" แทนวันที่บิล จะบล็อกบิลนี้ผิด ๆ
    const tables = {
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      queue_entries: seqTable([
        { data: { queue_date: "2026-07-01" } }, // select saleDate จากคิว
        { data: null }, // update ปิดคิวเป็น paid ท้ายฟังก์ชัน
      ]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-07-15", remaining: 1000 })] },
      ]),
      sale_credit_allocations: seqTable([{ data: null }]),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0001" } }]),
      point_transactions: seqTable([{ data: null }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const fd = baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: MEMBER_CREDIT_METHOD,
      customer_id: CUST,
      discount: "0",
      queue_entry_id: QUEUE,
    })

    const r = await createSale(fd)

    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.creditAfter).toBe(500) // 1000 - 500 (ราคาบริการเต็มบิล)
    }
  })

  it("เครดิตหมดอายุก่อนวันที่ของบิล ต้องปฏิเสธ แม้ยอดคงเหลือจะพอเหลือเฟือ", async () => {
    const written: { insert: unknown[] } = { insert: [] }
    // หมุดของด่านเครดิตฝั่ง createSale: ยอด 5,000 พอจ่ายบิล 500 สบาย ๆ แต่หมดอายุไปตั้งแต่ 2026-06-30
    // ก่อนวันที่ของบิล (คิว 2026-07-01) — ยอดที่ยังอยู่ในกระปุกคือเครดิต "แช่แข็ง" ใช้ไม่ได้จนกว่าจะเติมใหม่
    //
    // เทสต์นี้ล้มทันทีถ้าใครถอด checkCreditSpend กลับไปเป็นเงื่อนไขเดิม `if (credit < wanted)`
    // (เช่นตอนแก้ merge conflict) ซึ่งเป็นทางเดียวที่เครดิตแช่แข็งทั้งก้อนจะถูกใช้ฟรีอีกครั้ง
    const tables = {
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      queue_entries: seqTable([{ data: { queue_date: "2026-07-01" } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-06-30", remaining: 5000 })] },
      ]),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0002" } }], written),
      point_transactions: seqTable([{ data: null }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const fd = baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: MEMBER_CREDIT_METHOD,
      customer_id: CUST,
      discount: "0",
      queue_entry_id: QUEUE,
    })

    const r = await createSale(fd)

    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain("หมดอายุ")
      // ข้อความต้องบอกยอดที่ยังอยู่ครบ เพื่อให้พนักงานชวนลูกค้าเติมแพ็กเกจใหม่/ยืดอายุใบ ไม่ใช่บอกว่าเงินหาย
      expect(r.error).toContain("5000")
    }
    // ด่านต้องกันก่อนเขียน — ไม่ใช่ปฏิเสธหลังบิลลงตารางไปแล้ว
    expect(written.insert).toHaveLength(0)
  })

  it("ตัดเครดิตแบ่งชำระ (credit_requested) ก็ต้องผ่านด่านเดียวกัน ไม่ใช่เฉพาะช่องทาง Member Credit", async () => {
    // ทางเข้าที่สองของการตัดเครดิต: จ่ายเงินสดแล้วตัดเครดิตบางส่วน — ถ้าด่านครอบเฉพาะ
    // paymentMethod === "Member Credit" เครดิตแช่แข็งจะไหลออกทางนี้แทนแบบเงียบ ๆ
    const tables = {
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      queue_entries: seqTable([{ data: { queue_date: "2026-07-01" } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-06-30", remaining: 5000 })] },
      ]),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0003" } }]),
      point_transactions: seqTable([{ data: null }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const fd = baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "เงินสด",
      customer_id: CUST,
      discount: "0",
      credit_requested: "200",
      queue_entry_id: QUEUE,
    })

    const r = await createSale(fd)

    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain("หมดอายุ")
  })
})

describe("updateSale — ด่านเครดิตหมดอายุ", () => {
  // wanted = service.price - discount + roomFee(0) — ราคาบริการมาจากตาราง services ที่ mock ไว้ต่อเคส
  // (ไม่ใช่จาก formData) ฟังก์ชันนี้จึงรับแค่ customerId
  function editFormData(customerId: string): FormData {
    return baseFormData({
      updated_at: "v1",
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: MEMBER_CREDIT_METHOD,
      customer_id: customerId,
      discount: "0",
    })
  }

  it("เทียบวันหมดอายุกับ sale_date เดิมของบิล ไม่ใช่วันนี้ — แก้บิลเก่าที่คีย์ก่อนหมดอายุต้องทำได้แม้วันนี้เลยหมดอายุไปแล้ว", async () => {
    const tables = {
      sales: seqTable([
        { data: { sale_date: "2026-08-01", credit_used: 0, customer_id: CUST, updated_at: "v1" } }, // existing
        { data: [{ id: SALE }] }, // update สำเร็จ
      ]),
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-08-05", remaining: 1000 })] },
      ]),
      sale_credit_allocations: seqTable([{ data: [] }, { data: null }, { data: null }]),
      queue_entries: seqTable([{ data: null }]),
      bill_payments: seqTable([{ data: null, count: 0 }]), // sync มิเรอร์การ์ดคิว (ไม่มีการ์ดผูกก็ไม่เป็นไร)
      point_transactions: seqTable([{ data: null }]),
      v_point_balances: seqTable([{ data: { balance: 0 } }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, editFormData(CUST))

    expect(r.ok).toBe(true)
  })

  it("แก้บิลเดิมของลูกค้าคนเดิม ตัดเท่าเดิมหลังหมดอายุ — previouslyUsed ต้องยังให้แก้ได้", async () => {
    // บิลเดิมวันที่ 2026-08-10 ตัดเครดิตไป 300 อยู่แล้ว วันหมดอายุ 2026-08-05 (หมดอายุไปแล้วตอนบิลนี้เกิดขึ้นจริง)
    // แก้บิล (ตัดเท่าเดิม 300) ต้องยังทำได้ ไม่ใช่การ "ใช้เครดิตใหม่" หลังหมดอายุ
    const tables = {
      sales: seqTable([
        { data: { sale_date: "2026-08-10", credit_used: 300, customer_id: CUST, updated_at: "v1" } },
        { data: [{ id: SALE }] },
      ]),
      services: seqTable([{ data: { name: "นวดไทย", price: 300, commission: 100, duration_min: 60 } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-08-05", remaining: 500 })] },
      ]),
      // select โควตาเดิม → ลบชุดเก่า → เขียนชุดใหม่
      sale_credit_allocations: seqTable([
        { data: [{ topup_id: TOPUP_A, amount: 300 }] },
        { data: null },
        { data: null },
      ]),
      queue_entries: seqTable([{ data: null }]),
      bill_payments: seqTable([{ data: null, count: 0 }]),
      point_transactions: seqTable([{ data: null }]),
      v_point_balances: seqTable([{ data: { balance: 0 } }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, editFormData(CUST))

    expect(r.ok).toBe(true)
  })

  it("สลับลูกค้าในบิลตอนแก้ — เครดิตที่เคยตัดของลูกค้าเดิมต้องไม่ตามมาด้วย ถ้าลูกค้าใหม่เครดิตหมดอายุต้องบล็อก", async () => {
    // บิลเดิมเป็นของ CUST_OLD ตัดเครดิตไป 300 · พนักงานแก้บิลสลับไปเป็น CUST_NEW ที่เครดิตหมดอายุไปแล้ว
    // (หมดอายุ 2026-08-05 ก่อนวันที่บิล 2026-08-10) — previouslyUsed ของ CUST_OLD ต้องไม่ใช้เป็นข้ออ้างปลดล็อก
    // ให้ CUST_NEW เพราะเป็นคนละคน ต้องถูกบล็อกเหมือนลูกค้าใหม่ที่ไม่เคยตัดอะไรมาก่อนเลย
    const tables = {
      sales: seqTable([
        { data: { sale_date: "2026-08-10", credit_used: 300, customer_id: CUST_OLD, updated_at: "v1" } },
      ]),
      services: seqTable([{ data: { name: "นวดไทย", price: 300, commission: 100, duration_min: 60 } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-08-05", remaining: 150 })] },
      ]),
      bill_payments: seqTable([{ data: null, count: 0 }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, editFormData(CUST_NEW))

    expect(r.ok).toBe(false)
    if (!r.ok) {
      // คนละคน → โควตาเดิมของบิลไม่ถูกโหลด ลูกค้าใหม่มีแต่ใบหมดอายุ = ถูกบล็อกด้วยเหตุ "หมดอายุ"
      expect(r.error).toContain("หมดอายุ")
      expect(r.error).toContain("150")
    }
  })

  it("ข้อความหมดอายุต้องบอกยอดจริงในกระปุกลูกค้า ไม่ใช่ headroom ที่บวก previouslyUsed ของบิลนี้เข้าไปด้วย", async () => {
    // ลูกค้าคนเดิม เครดิตเหลือจริง 150 บาท เคยตัดบิลนี้ไปแล้ว 300 (headroom = 150+300 = 450)
    // แก้บิลนี้ให้ตัดเพิ่มเป็น 400 (มากกว่าที่เคยตัดไว้ 300) บนบิลที่หมดอายุไปแล้ว → ต้องถูกบล็อก
    // และข้อความต้องพูดถึง 150 (ยอดจริงที่ลูกค้ามี) ไม่ใช่ 450 (headroom) — พนักงานอ่านให้ลูกค้าฟังหน้าเคาน์เตอร์
    const tables = {
      sales: seqTable([
        { data: { sale_date: "2026-08-10", credit_used: 300, customer_id: CUST, updated_at: "v1" } },
      ]),
      services: seqTable([{ data: { name: "นวดไทย", price: 400, commission: 100, duration_min: 60 } }]),
      v_topup_balances: seqTable([
        { data: [bucketRow({ expiry_date: "2026-08-05", remaining: 150 })] },
      ]),
      // บิลนี้เคยตัดใบ (หมดอายุแล้ว) ไว้ 300 — เพดานแก้ได้จริงคือโควตาเดิม 300 ไม่ใช่ 150+300
      sale_credit_allocations: seqTable([
        { data: [{ topup_id: TOPUP_A, amount: 300 }] },
      ]),
      bill_payments: seqTable([{ data: null, count: 0 }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, editFormData(CUST))

    expect(r.ok).toBe(false)
    if (!r.ok) {
      // ใบหมดอายุ → ตัดใหม่เพิ่มไม่ได้ เพดานจริง = โควตาเดิม 300 (ไม่ใช่ 450 ที่รวมยอดใบแช่แข็ง)
      expect(r.error).toContain("300")
      expect(r.error).not.toContain("450")
    }
  })
})

describe("updateSale — บิลที่มีบรรทัดรับเงินแล้ว ช่องทางยึดตามฐานข้อมูล ไม่ใช่ฟอร์ม", () => {
  // เคสจริง 14/10/2569 (บิลพั้นซ์): ผู้จัดการกด "แก้ช่องทาง" ที่บรรทัดเป็นบัตรเครดิต
  // แล้วกดบันทึกฟอร์มใหญ่ที่เปิดค้างไว้ต่อทันที — hidden input พกค่า QR เก่าตอนเปิดกล่อง
  // มาเขียนทับหัวบิลกลับ สองตารางเลยไม่ตรงกัน (ด่าน tracked_bill_method_mismatch จับได้)
  it("ฟอร์มส่ง QR แต่บิลมีบรรทัดรับเงิน — หัวบิลต้องคงบัตรเครดิตตามฐานข้อมูล", async () => {
    const captured: { update: unknown[] } = { update: [] }
    const tables = {
      sales: seqTable(
        [
          { data: { sale_date: "2026-08-10", credit_used: 0, customer_id: null,
                    updated_at: "v1", payment_method: "บัตรเครดิต", bill_id: null } },
          { data: [{ id: SALE }] },
        ],
        captured
      ),
      bill_payments: seqTable([{ data: null, count: 1 }]),
      services: seqTable([{ data: { name: "นวดน้ำมันอุ่น", price: 1090, commission: 300, duration_min: 90 } }]),
      queue_entries: seqTable([{ data: null }]),
      point_transactions: seqTable([{ data: null }]),
      v_point_balances: seqTable([{ data: { balance: 0 } }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, baseFormData({
      updated_at: "v1",
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "QR Code", // ค่าค้างจากตอนเปิดกล่อง — ต้องถูกเมิน
      discount: "300",
    }))

    expect(r.ok).toBe(true)
    const patch = captured.update[0] as { payment_method: string }
    expect(patch.payment_method).toBe("บัตรเครดิต")
  })

  it("บิลไม่มีบรรทัดรับเงิน (เก่า/Gowabi) — ช่องทางจากฟอร์มยังใช้ได้ตามเดิม", async () => {
    const captured: { update: unknown[] } = { update: [] }
    const tables = {
      sales: seqTable(
        [
          { data: { sale_date: "2026-08-10", credit_used: 0, customer_id: null,
                    updated_at: "v1", payment_method: "เงินสด", bill_id: null } },
          { data: [{ id: SALE }] },
        ],
        captured
      ),
      bill_payments: seqTable([{ data: null, count: 0 }]),
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      queue_entries: seqTable([{ data: null }]),
      point_transactions: seqTable([{ data: null }]),
      v_point_balances: seqTable([{ data: { balance: 0 } }]),
    }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await updateSale(SALE, baseFormData({
      updated_at: "v1",
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "QR Code",
      discount: "0",
    }))

    expect(r.ok).toBe(true)
    const patch = captured.update[0] as { payment_method: string }
    expect(patch.payment_method).toBe("QR Code")
  })
})

describe("createSale — วันเงินเข้าของบรรทัดชำระ", () => {
  // "วันนี้" ถูกตรึงไว้ที่ 2026-08-11 ในไฟล์นี้ (ดู vi.mock ด้านบนสุด) เทสต์กลุ่มนี้จึงพิสูจน์ได้ว่า
  // โค้ดใช้วันของบิล ไม่ใช่วันที่กดคีย์ โดยไม่ต้องพึ่งวันจริงของเครื่องที่รันเทสต์
  function tablesFor(queueDate: string | null, capture: { insert: unknown[] }) {
    return {
      services: seqTable([{ data: { name: "นวดแผนไทย", price: 550, commission: 225, duration_min: 90 } }]),
      queue_entries: seqTable([
        { data: queueDate ? { queue_date: queueDate } : null },
        { data: null }, // update ปิดคิวเป็น paid ท้ายฟังก์ชัน
      ]),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0100" } }]),
      bill_payments: seqTable([{ data: null }], capture),
      point_transactions: seqTable([{ data: null }]),
    }
  }

  function saleForm(extra: Record<string, string>): FormData {
    return baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "QR Code",
      discount: "0",
      payments: JSON.stringify([{ method: "QR Code", amount: 550 }]),
      ...extra,
    })
  }

  /** บรรทัดชำระถูก insert เป็นอาร์เรย์ก้อนเดียว — คืนแถวแรกออกมาตรวจ */
  function firstLine(capture: { insert: unknown[] }) {
    expect(capture.insert).toHaveLength(1)
    const rows = capture.insert[0] as { received_date: string; amount: number }[]
    expect(rows).toHaveLength(1)
    return rows[0]
  }

  it("บิลที่ผูกคิวย้อนหลัง วันเงินเข้าต้องเป็นวันที่ให้บริการ ไม่ใช่วันที่กดคีย์", async () => {
    // เคสจริง 2026-08-13: บิลนิกกี้เป็นงานของวันที่ 2 ส.ค. แต่พนักงานเพิ่งมาคีย์วันที่ 13
    // เดิมระบบประทับวันที่กด เงิน 550 บาทเลยไปโผล่ในยอดเงินเข้าของวันที่ 13 จนไม่ตรงกับ ThaiHand
    const lines = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(tablesFor("2026-08-02", lines)) as never
    )

    const r = await createSale(saleForm({ queue_entry_id: QUEUE }))

    expect(r.ok).toBe(true)
    expect(firstLine(lines).received_date).toBe("2026-08-02")
  })

  it("บิลของวันนี้ วันเงินเข้ายังเป็นวันนี้เหมือนเดิม", async () => {
    // กันการแก้เกินขอบเขต: บิลปกติ (ไม่ผูกคิวย้อนหลัง) พฤติกรรมต้องไม่เปลี่ยนเลย
    const lines = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tablesFor(null, lines)) as never)

    const r = await createSale(saleForm({}))

    expect(r.ok).toBe(true)
    expect(firstLine(lines).received_date).toBe("2026-08-11")
  })
})

describe("createSale — เตือนเตียงชนตอนจ่ายเงิน segment-aware (bedClashWarning)", () => {
  // เคสจริง 9/8/2569: เอ็ม เมธี เมนู 120 นาที เริ่ม 13:55 เก้าอี้ 3 → ย้ายเตียงไทย 2 (thai2)
  // ตอน 14:55 (bed_id_2 ของการ์ดคิว) · กอล์ฟฟี่ เมนู 90 นาที เริ่ม 15:00 เก้าอี้ 3
  // เช็คแบบเดิม (เต็มโปรแกรมห้องเดียว 13:55–15:55) จะเห็นชนกอล์ฟฟี่ทั้งที่ไม่ได้ชนจริง —
  // segment-aware ต้องเช็คเก้าอี้ 3 แค่ช่วง 13:55–14:55 (ครึ่งแรก) เท่านั้น
  function tablesFor(queueEntries: Result[]) {
    return {
      services: seqTable([
        {
          data: {
            name: "นวดคลายเท้า & คอบ่าไหล่ 120 นาที",
            price: 900,
            commission: 300,
            duration_min: 120,
          },
        },
      ]),
      queue_entries: seqTable(queueEntries),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0200" } }]),
      point_transactions: seqTable([{ data: null }, { data: null }]),
    }
  }

  function saleForm(bedId: string): FormData {
    return baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "เงินสด",
      customer_id: CUST,
      discount: "0",
      queue_entry_id: QUEUE,
      bed_id: bedId,
      sale_time: "13:55",
    })
  }

  it("การ์ดย้ายห้องกลางคัน — ไม่เตือนเท็จเมื่อคิวถัดไปจองห้องแรกหลังลูกค้าย้ายออกไปแล้ว", async () => {
    const tables = tablesFor([
      { data: { queue_date: "2026-08-09", bed_id_2: "thai2" } }, // linkedQueue select
      { data: [] }, // ด่านที่นั่ง: ลูกค้าคนนี้ไม่มีคิวซ้อนเวลากับหมอคนอื่น
      {
        // segment 1: เก้าอี้ 3 ช่วง 13:55–14:55 — กอล์ฟฟี่เริ่ม 15:00 ไม่ทับ
        data: [
          {
            id: "golffy",
            customer_name: "กอล์ฟฟี่",
            service_name: "นวดไทย 90 นาที",
            duration_min: 90,
            start_time: "15:00",
            started_at: null,
            bed_id: "chair3",
            bed_id_2: null,
          },
        ],
      },
      { data: [] }, // segment 2: เตียงไทย 14:55–15:55 — ไม่มีใครอยู่
      { data: null }, // มิเรอร์การ์ดคิวท้ายฟังก์ชัน
    ])
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await createSale(saleForm("chair3"))

    expect(r.ok).toBe(true)
    if (r.ok) expect(r.warning).toBeUndefined()
  })

  it("ครึ่งหลังชนจริง (เตียงไทยมีคิวอื่นทับ) — ต้องเตือน", async () => {
    const tables = tablesFor([
      { data: { queue_date: "2026-08-09", bed_id_2: "thai2" } },
      { data: [] }, // ด่านที่นั่ง: ลูกค้าคนนี้ไม่มีคิวซ้อนเวลากับหมอคนอื่น
      { data: [] }, // segment 1 ไม่ชน
      {
        // segment 2: อีกคนจองเตียงไทยทับช่วง 14:55–15:55
        data: [
          {
            id: "other",
            customer_name: "มายด์",
            service_name: "นวดไทย 60 นาที",
            duration_min: 60,
            start_time: "15:30",
            started_at: null,
            bed_id: "thai2",
            bed_id_2: null,
          },
        ],
      },
      { data: null },
    ])
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await createSale(saleForm("chair3"))

    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.warning).toContain("ชนกับ")
      expect(r.warning).toContain("มายด์")
    }
  })

  it("เช็คเตียงชนพลาด (query error) — ไม่บล็อกเงิน แต่เตือนว่าตรวจไม่สำเร็จ ไม่ใช่เงียบว่าไม่ชน", async () => {
    const tables = tablesFor([
      { data: { queue_date: "2026-08-09", bed_id_2: "thai2" } },
      { data: [] }, // ด่านที่นั่ง: ลูกค้าคนนี้ไม่มีคิวซ้อนเวลากับหมอคนอื่น
      { data: null, error: { message: "timeout" } }, // segment 1 query พัง
      { data: null }, // มิเรอร์การ์ดคิวท้ายฟังก์ชันยังทำงานต่อได้ตามปกติ
    ])
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tables) as never)

    const r = await createSale(saleForm("chair3"))

    // บิลต้องยังบันทึกได้ — bedClashWarning เป็นแค่คำเตือน ไม่ใช่ด่านกันเงินเข้า
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.warning).toContain("ตรวจสอบเตียงชนไม่สำเร็จ")
      expect(r.warning).toContain("timeout")
    }
  })
})

describe('createSale — ด่านที่นั่ง "คนเดียวนวดสองเตียงพร้อมกันไม่ได้"', () => {
  // เคสจริง 10/12/2569: 7 คู่ที่มาด้วยกันถูกลงชื่อลูกค้าคนเดียวซ้ำสองแถว (เวลาเดียวกัน หมอคนละคน)
  // จำนวนลูกค้าของร้านวันนั้นต่ำกว่าหัวคนจริง 7 คน — ด่านนี้ต้องบล็อกก่อนข้อมูลผิดลงฐาน
  function tablesFor(seatRows: Result[], capture?: { insert: unknown[] }) {
    return {
      services: seqTable([
        { data: { name: "นวดแก้ออฟฟิศซินโดรม 120 นาที", price: 1290, commission: 400, duration_min: 120 } },
      ]),
      // ไม่ผูกคิว → queue_entries ถูกเรียกครั้งแรกที่ด่านที่นั่ง แล้วค่อยสร้างการ์ดท้ายฟังก์ชัน
      queue_entries: seqTable([...seatRows, { data: null }], capture),
      profiles: seqTable([{ data: { full_name: "Boss" } }]),
      sales: seqTable([{ data: { id: SALE, receipt_no: "R0300" } }], capture),
      point_transactions: seqTable([{ data: null }, { data: null }]),
    }
  }

  const otherTherapistCard = {
    id: "card-เพื่อน",
    customer_name: "นุ่น",
    service_name: "นวดคอ บ่า ไหล่ 60 นาที",
    duration_min: 60,
    start_time: "20:00",
    started_at: null,
    therapist_id: "th-อื่น",
    guest_seat: 1,
  }

  function saleForm(extra: Record<string, string> = {}): FormData {
    return baseFormData({
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "เงินสด",
      customer_id: CUST,
      discount: "0",
      sale_time: "20:00",
      ...extra,
    })
  }

  it("ลูกค้าคนเดียวกัน เวลาทับ หมอคนละคน → บล็อก ไม่บันทึกบิล", async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(tablesFor([{ data: [otherTherapistCard] }], capture)) as never
    )

    const r = await createSale(saleForm())

    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain("คนที่มาด้วย")
      expect(r.error).toContain("20:00–21:00")
    }
    // ห้ามมีบิลหลุดลงฐานเลยแม้แถวเดียว
    expect(capture.insert).toHaveLength(0)
  })

  it('เลือก "คนที่มาด้วย" (ที่นั่ง 2) → บันทึกได้ และบิลเก็บที่นั่ง 2', async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(tablesFor([{ data: [otherTherapistCard] }], capture)) as never
    )

    const r = await createSale(saleForm({ guest_seat: "2" }))

    expect(r.ok).toBe(true)
    const saleRow = capture.insert[0] as { guest_seat: number; customer_id: string }
    expect(saleRow.guest_seat).toBe(2)
    // เงินยังผูกคนจ่ายคนเดิม — ที่นั่งไม่เปลี่ยนเจ้าของเงิน
    expect(saleRow.customer_id).toBe(CUST)
  })

  it("ไม่มีคิวซ้อน → ที่นั่งเริ่มต้นเป็นเจ้าของบิล (1)", async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(tablesFor([{ data: [] }], capture)) as never
    )

    const r = await createSale(saleForm())

    expect(r.ok).toBe(true)
    expect((capture.insert[0] as { guest_seat: number }).guest_seat).toBe(1)
  })

  it("หมอคนเดียวกันต่อคอร์ส (เวลาทับเพราะคีย์เวลาเท่ากัน) → ไม่บล็อก ไม่ใช่เรื่องที่นั่ง", async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(
        tablesFor([{ data: [{ ...otherTherapistCard, therapist_id: "th1" }] }], capture)
      ) as never
    )

    const r = await createSale(saleForm())

    expect(r.ok).toBe(true)
  })

  it("ด่านที่นั่งเช็คไม่สำเร็จ (query พัง) → ไม่บล็อกเงิน บิลต้องเข้าระบบ", async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(
        tablesFor([{ data: null, error: { message: "timeout" } }], capture)
      ) as never
    )

    const r = await createSale(saleForm())

    expect(r.ok).toBe(true)
    expect(capture.insert).toHaveLength(2) // บิล + การ์ดคิวที่สร้างให้อัตโนมัติ
  })

  it("ลูกค้าเดินเข้าไม่ผูกระเบียน (ไม่มี customer_id) → ไม่ยิงด่าน ไม่บล็อก", async () => {
    const capture = { insert: [] as unknown[] }
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase(tablesFor([{ data: [otherTherapistCard] }], capture)) as never
    )

    const r = await createSale(
      baseFormData({
        therapist_id: "th1",
        service_id: "svc1",
        payment_method: "เงินสด",
        discount: "0",
        sale_time: "20:00",
      })
    )

    expect(r.ok).toBe(true)
  })
})

describe("updateSale — แก้ที่นั่งย้อนหลังได้ และฟอร์มที่ไม่มีช่องนี้ต้องไม่ล้างที่นั่งเดิม", () => {
  function tablesFor(captured: { update: unknown[] }) {
    return {
      sales: seqTable(
        [
          { data: { sale_date: "2026-08-10", credit_used: 0, customer_id: CUST,
                    updated_at: "v1", payment_method: "เงินสด", bill_id: null } },
          { data: [{ id: SALE }] },
        ],
        captured
      ),
      bill_payments: seqTable([{ data: null, count: 0 }]),
      services: seqTable([{ data: { name: "นวดไทย", price: 500, commission: 100, duration_min: 60 } }]),
      queue_entries: seqTable([{ data: null }]),
      point_transactions: seqTable([{ data: null }]),
      v_point_balances: seqTable([{ data: { balance: 0 } }]),
      v_topup_balances: seqTable([{ data: [] }]),
    }
  }

  it("เลือกคนที่ 2 ในกล่องแก้บิล → เขียนที่นั่ง 2 (คู่ที่ถูกคีย์เป็นคนเดียวแก้ได้)", async () => {
    const captured: { update: unknown[] } = { update: [] }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tablesFor(captured)) as never)

    const r = await updateSale(SALE, baseFormData({
      updated_at: "v1",
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "เงินสด",
      discount: "0",
      customer_id: CUST,
      guest_seat: "2",
    }))

    expect(r.ok).toBe(true)
    expect((captured.update[0] as { guest_seat: number }).guest_seat).toBe(2)
  })

  it("ฟอร์มไม่ส่งช่องที่นั่งมาเลย → patch ต้องไม่มี guest_seat (ห้ามล้างเป็น 1 เงียบๆ)", async () => {
    const captured: { update: unknown[] } = { update: [] }
    vi.mocked(createClient).mockResolvedValue(fakeSupabase(tablesFor(captured)) as never)

    const r = await updateSale(SALE, baseFormData({
      updated_at: "v1",
      therapist_id: "th1",
      service_id: "svc1",
      payment_method: "เงินสด",
      discount: "0",
      customer_id: CUST,
    }))

    expect(r.ok).toBe(true)
    expect(captured.update[0] as object).not.toHaveProperty("guest_seat")
  })
})
