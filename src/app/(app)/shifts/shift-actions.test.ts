import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { getMyProfile } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { setShiftPlan, type PlanKind } from "./shift-actions"

/**
 * ด่านฝั่งแอปของการลงแผนวันหยุด
 *
 * ทำไมต้องมี: `plan` ถูกประกาศเป็น PlanKind ก็จริง แต่ server action รับค่าจาก
 * ฝั่งไคลเอนต์ และชนิดของ TypeScript หายไปตอนรันจริง หน้าจอกดให้เกิดไม่ได้
 * ไม่ได้แปลว่าเกิดไม่ได้ — 23 ธ.ค. 69 พบว่าหมอนวดลง "ลากิจ" ได้จริงบน production
 * เพราะ STAFF_ONLY ลืมใส่ personal ไว้ และทริกเกอร์ก็เทียบกับ staff_id ที่เป็น null
 * แล้วเงียบไปเอง (อุดทั้งสองชั้นแล้ว เทสต์นี้ล็อกชั้นแอปไว้)
 */
function spySupabase() {
  const writes: { plan?: unknown }[] = []
  const chain: Record<string, unknown> = {}
  chain.delete = vi.fn(() => chain)
  chain.insert = vi.fn((p: { plan?: unknown }) => {
    writes.push(p)
    return chain
  })
  chain.eq = vi.fn(() => chain)
  chain.then = (resolve: (v: { error: null }) => void) => resolve({ error: null })
  return { client: { from: vi.fn(() => chain) }, writes }
}

let writes: { plan?: unknown }[]

beforeEach(() => {
  vi.clearAllMocks()
  const spy = spySupabase()
  writes = spy.writes
  vi.mocked(createClient).mockResolvedValue(spy.client as never)
  vi.mocked(getMyProfile).mockResolvedValue({ id: "u1", role: "manager" } as never)
})

const THERAPIST = { therapistId: "11111111-1111-1111-1111-111111111111" }
const STAFF = { staffId: "22222222-2222-2222-2222-222222222222" }
const DAY = "2027-06-10"

describe("สิทธิ์หยุดแล้วยังได้เงิน ลงให้หมอนวดไม่ได้", () => {
  it.each<PlanKind>(["holiday_comp", "personal", "vacation"])(
    "หมอนวด + %s → ตีกลับ และไม่เขียนลงฐานข้อมูลเลย",
    async (plan) => {
      const r = await setShiftPlan(DAY, THERAPIST, plan)
      expect(r.ok).toBe(false)
      expect(r.ok === false && r.error).toContain("เงินเดือน")
      expect(writes).toEqual([])
    }
  )

  it("ข้อความที่ตีกลับต้องบอกทางออก ไม่ใช่แค่ห้าม", async () => {
    const r = await setShiftPlan(DAY, THERAPIST, "personal")
    expect(r.ok === false && r.error).toContain("หยุด")
    expect(r.ok === false && r.error).toContain("ลา")
  })
})

describe("สิ่งที่หมอนวดยังลงได้ตามเดิม", () => {
  it.each<PlanKind>(["off", "leave", "sick"])(
    "หมอนวด + %s → ลงได้ (ลาป่วยของหมอควรบันทึกไว้ มีผลกับการจัดกำลัง)",
    async (plan) => {
      const r = await setShiftPlan(DAY, THERAPIST, plan)
      expect(r.ok).toBe(true)
      expect(writes.at(-1)?.plan).toBe(plan)
    }
  )

  it("ลบแผนออก (null) ยังทำได้ ไม่ติดด่านใด", async () => {
    expect((await setShiftPlan(DAY, THERAPIST, null)).ok).toBe(true)
    expect(writes).toEqual([])
  })
})

describe("พนักงานเงินเดือนยังใช้สิทธิ์ได้ครบ", () => {
  it.each<PlanKind>(["off", "leave", "holiday_comp", "personal", "sick", "vacation"])(
    "พนักงาน + %s → ผ่านชั้นแอป (ด่านสิทธิ์จริงอยู่ที่ทริกเกอร์)",
    async (plan) => {
      const r = await setShiftPlan(DAY, STAFF, plan)
      expect(r.ok).toBe(true)
      expect(writes.at(-1)?.plan).toBe(plan)
    }
  )
})

describe("ด่านพื้นฐานที่ต้องไม่หลุด", () => {
  it("วันที่ผิดรูปแบบ → ตีกลับก่อนแตะฐานข้อมูล", async () => {
    expect((await setShiftPlan("10/06/2027", STAFF, "off")).ok).toBe(false)
    expect(writes).toEqual([])
  })

  it("ระบุทั้งหมอและพนักงานพร้อมกัน หรือไม่ระบุเลย → ตีกลับ", async () => {
    expect((await setShiftPlan(DAY, { ...THERAPIST, ...STAFF }, "off")).ok).toBe(false)
    expect((await setShiftPlan(DAY, {}, "off")).ok).toBe(false)
    expect(writes).toEqual([])
  })

  it("ไม่ใช่ผู้จัดการ/แอดมิน → ตีกลับ", async () => {
    vi.mocked(getMyProfile).mockResolvedValue({ id: "u2", role: "staff" } as never)
    const r = await setShiftPlan(DAY, STAFF, "off")
    expect(r.ok).toBe(false)
    expect(writes).toEqual([])
  })
})
