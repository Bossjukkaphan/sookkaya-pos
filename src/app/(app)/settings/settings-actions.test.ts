import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { updateTag } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { saveService, saveSetting, saveTherapist } from "./settings-actions"

// settings-actions เรียก @/lib/line (import "server-only") เพื่อแจ้งไลน์ตอนเพิ่มคนใหม่
// ของจริงไม่พังเพราะ "use server" กันขอบ — กราฟโมดูลแบนของ vitest ไม่มีขอบนั้น
vi.mock("server-only", () => ({}))

/**
 * supabase ปลอมที่ insert/update/upsert/select สำเร็จเสมอ — เทสต์นี้สนแค่ว่า
 * tag ถูกล้างเมื่อไหร่ ไม่ได้ตรวจ payload ที่ส่งเข้า DB
 * ครอบ method ตามที่ saveTherapist/saveService/saveSetting เรียกจริง:
 * - saveTherapist: insert/update + eq
 * - saveService (ไม่มี id ในเทสต์นี้): insert อย่างเดียว (ไม่ผ่านสาขา select current price/commission)
 * - saveSetting: upsert
 */
function okSupabase() {
  const chain: Record<string, unknown> = {}
  for (const m of ["update", "insert", "upsert", "select", "eq", "single", "maybeSingle"]) {
    chain[m] = vi.fn(() => chain)
  }
  chain.then = (resolve: (v: { error: null }) => void) => resolve({ error: null })
  return { from: vi.fn(() => chain) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(createClient).mockResolvedValue(okSupabase() as never)
})

function fd(pairs: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(pairs)) f.set(k, v)
  return f
}

describe("cache invalidation ของข้อมูลกึ่งนิ่ง", () => {
  it("บันทึกหมอนวดสำเร็จ → ล้าง tag therapists ทันที (updateTag ไม่ใช่ revalidateTag)", async () => {
    const r = await saveTherapist(fd({ name: "ครูใหม่", status: "active" }))
    expect(r.ok).toBe(true)
    expect(updateTag).toHaveBeenCalledWith("therapists")
  })

  it("บันทึกเมนูบริการสำเร็จ → ล้าง tag services", async () => {
    const r = await saveService(fd({ name: "นวดไทย", price: "300", commission: "100" }))
    expect(r.ok).toBe(true)
    expect(updateTag).toHaveBeenCalledWith("services")
  })

  it("บันทึกตั้งค่าสำเร็จ → ล้าง tag settings", async () => {
    const r = await saveSetting("shop_open", "10:00")
    expect(r.ok).toBe(true)
    expect(updateTag).toHaveBeenCalledWith("settings")
  })

  it("ข้อมูลไม่ผ่าน validation → ไม่แตะ cache", async () => {
    const r = await saveTherapist(fd({ name: "", status: "active" }))
    expect(r.ok).toBe(false)
    expect(updateTag).not.toHaveBeenCalled()
  })
})

/**
 * supabase ปลอมที่ "จำได้" ว่าถูกสั่งอะไรไปบ้าง — ใช้ตรวจ saveStaffMember
 * ซึ่งเขียนหลายตารางต่อกัน (therapists → staff_members → staff_pay) จุดที่พังเงียบได้
 */
type Call = { table: string; op: string; payload?: Record<string, unknown> }
function spySupabase(opts: {
  /** ตารางที่ให้ล้มเหลว เพื่อทดสอบการเก็บกวาด */
  failOn?: string
  /** แถวที่ maybeSingle ของ staff_members คืน (คนที่มีอยู่แล้ว) */
  existing?: Record<string, unknown> | null
  settings?: string
} = {}) {
  const calls: Call[] = []
  const from = vi.fn((table: string) => {
    let op = ""
    let payload: Record<string, unknown> | undefined
    const result = () =>
      opts.failOn === table
        ? { data: null, error: { code: "XX000", message: `${table} ล้มเหลว` } }
        : { data: { id: `${table}-new-id` }, error: null }
    const chain: Record<string, unknown> = {}
    const rec = () => {
      calls.push({ table, op, payload })
    }
    chain.insert = vi.fn((p: Record<string, unknown>) => {
      op = "insert"
      payload = p
      rec()
      return chain
    })
    chain.update = vi.fn((p: Record<string, unknown>) => {
      op = "update"
      payload = p
      rec()
      return chain
    })
    chain.delete = vi.fn(() => {
      op = "delete"
      rec()
      return chain
    })
    chain.select = vi.fn(() => chain)
    chain.eq = vi.fn(() => chain)
    chain.single = vi.fn(() => Promise.resolve(result()))
    chain.maybeSingle = vi.fn(() =>
      Promise.resolve(
        table === "settings"
          ? { data: opts.settings ? { value: opts.settings } : null, error: null }
          : { data: opts.existing ?? null, error: null }
      )
    )
    chain.then = (resolve: (v: unknown) => void) => resolve(result())
    return chain
  })
  return { client: { from }, calls }
}

const staffForm = (over: Record<string, string> = {}) =>
  fd({
    kind: "staff",
    name: "นุ่น",
    role: "พนักงานต้อนรับ",
    started_on: "2026-12-01",
    status: "active",
    ...over,
  })

describe("เพิ่มคนเข้าทีมด้วยฟอร์มเดียว", () => {
  async function run(form: FormData, opts: Parameters<typeof spySupabase>[0] = {}, roleName = "admin") {
    const { getMyProfile } = await import("@/lib/auth")
    vi.mocked(getMyProfile).mockResolvedValue({ id: "u1", role: roleName } as never)
    const spy = spySupabase(opts)
    vi.mocked(createClient).mockResolvedValue(spy.client as never)
    const { saveStaffMember } = await import("./settings-actions")
    return { result: await saveStaffMember(form), calls: spy.calls }
  }

  it("พนักงานล้วน: เขียนแถวเดียวที่ staff_members พร้อมวันเริ่มงาน ไม่สร้างหมอ", async () => {
    const { result, calls } = await run(staffForm())
    expect(result.ok).toBe(true)
    expect(calls.filter((c) => c.table === "therapists")).toEqual([])
    const row = calls.find((c) => c.table === "staff_members" && c.op === "insert")
    expect(row?.payload).toMatchObject({
      name: "นุ่น",
      role: "พนักงานต้อนรับ",
      started_on: "2026-12-01",
      confirmed_on: null,
      is_active: true,
    })
  })

  it("ทั้งสองอย่าง: สร้างหมอก่อนแล้วผูก therapist_id ให้เอง ไม่ต้องไปอีกแท็บ", async () => {
    const { result, calls } = await run(staffForm({ kind: "both" }))
    expect(result.ok).toBe(true)
    const t = calls.find((c) => c.table === "therapists" && c.op === "insert")
    expect(t?.payload).toMatchObject({ name: "นุ่น", started_on: "2026-12-01" })
    const s = calls.find((c) => c.table === "staff_members" && c.op === "insert")
    expect(s?.payload).toMatchObject({ therapist_id: "therapists-new-id" })
  })

  it("หมอนวดล้วน: ไม่สร้างแถวพนักงานและไม่แตะเงินเดือน", async () => {
    const { result, calls } = await run(
      staffForm({ kind: "therapist", base_salary: "15000" })
    )
    expect(result.ok).toBe(true)
    expect(calls.map((c) => c.table)).toEqual(["therapists"])
  })

  it("สร้างหมอแล้วแถวพนักงานล้ม ต้องลบหมอที่เพิ่งสร้างทิ้ง ไม่ปล่อยหมอผีค้างในหน้าขาย", async () => {
    const { result, calls } = await run(staffForm({ kind: "both" }), {
      failOn: "staff_members",
    })
    expect(result.ok).toBe(false)
    expect(calls.some((c) => c.table === "therapists" && c.op === "delete")).toBe(true)
  })

  it("เจ้าของร้านกรอกเงินเดือน → เขียนลง staff_pay", async () => {
    const { calls } = await run(staffForm({ base_salary: "15000" }))
    const pay = calls.find((c) => c.table === "staff_pay")
    expect(pay?.payload).toEqual({ base_salary: 15000 })
  })

  it("ผู้จัดการส่งเงินเดือนมาด้วย → ต้องไม่แตะ staff_pay เลย (นโยบายเป็นของ admin)", async () => {
    const { result, calls } = await run(
      staffForm({ base_salary: "99999" }),
      {},
      "manager"
    )
    expect(result.ok).toBe(true)
    expect(calls.filter((c) => c.table === "staff_pay")).toEqual([])
  })

  it("ปล่อยช่องเงินเดือนว่าง → ไม่เขียนทับของเดิมด้วยศูนย์", async () => {
    const { calls } = await run(staffForm({ base_salary: "" }))
    expect(calls.filter((c) => c.table === "staff_pay")).toEqual([])
  })

  it("ไม่กรอกวันเริ่มงาน → ไม่เขียนอะไรลงฐานข้อมูลเลย", async () => {
    const { result, calls } = await run(staffForm({ started_on: "" }))
    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it("แก้คนเก่าที่เป็นหมออยู่แล้วให้กลับเป็นพนักงานล้วนไม่ได้ และต้องไม่เขียนอะไร", async () => {
    const { result, calls } = await run(staffForm({ id: "s1", kind: "staff" }), {
      existing: { therapist_id: "t1" },
    })
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.error).toContain("ปลดออกไม่ได้")
    expect(calls.filter((c) => c.op !== "")).toEqual([])
  })

  it("แก้ชื่อคนที่ลงนวดด้วย → ชื่อฝั่งหมอต้องเปลี่ยนตาม ไม่หลุดจากกัน", async () => {
    const { result, calls } = await run(
      staffForm({ id: "s1", kind: "both", name: "บูมใหม่" }),
      { existing: { therapist_id: "t1" } }
    )
    expect(result.ok).toBe(true)
    const t = calls.find((c) => c.table === "therapists" && c.op === "update")
    expect(t?.payload).toMatchObject({ name: "บูมใหม่" })
  })

  it("ยังไม่ตั้งผู้รับแจ้งไลน์ → บันทึกได้ตามปกติ ไม่ล้มเพราะเรื่องแจ้งเตือน", async () => {
    const { result } = await run(staffForm(), { settings: "" })
    expect(result.ok).toBe(true)
  })
})
