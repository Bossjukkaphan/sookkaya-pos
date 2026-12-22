import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getMyProfile: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { createClient } from "@/lib/supabase/server"
import { saveSetting } from "./settings-actions"

// settings-actions เรียก @/lib/line (import "server-only") เพื่อแจ้งไลน์ตอนเพิ่มคนใหม่
// ของจริงไม่พังเพราะ "use server" กันขอบ — กราฟโมดูลแบนของ vitest ไม่มีขอบนั้น
vi.mock("server-only", () => ({}))

/**
 * ค่าในตาราง settings ถูก view ใน SQL เอาไป cast เป็นตัวเลขตรง ๆ
 * (credit_card_fee_pct → v_card_fee_daily → หน้า /finance ·
 *  min_commission_guarantee → v_therapist_daily → ค่ามือหมอทั้งระบบ)
 * ค่าขยะหลุดเข้าไปทีเดียว view พังทั้ง view — ด่านนี้เฝ้าทางเข้าทางเดียวที่มี
 */
function fakeSupabase() {
  const saved: Record<string, unknown>[] = []
  const upsert = vi.fn(async (row: Record<string, unknown>) => {
    saved.push(row)
    return { error: null }
  })
  vi.mocked(createClient).mockResolvedValue({
    from: vi.fn(() => ({ upsert })),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return { saved }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("saveSetting — ช่องตัวเลข", () => {
  it("ไม่ยอมรับค่าที่ cast เป็นตัวเลขไม่ได้ และไม่เขียนลงฐานข้อมูลเลย", async () => {
    const { saved } = fakeSupabase()
    for (const bad of ["", "   ", "สองเปอร์เซ็นต์", "2%", "-2", "2,5", "1e2"]) {
      const result = await saveSetting("credit_card_fee_pct", bad)
      expect(result.ok, `ค่า ${JSON.stringify(bad)} ต้องไม่ผ่าน`).toBe(false)
    }
    expect(saved).toEqual([])
  })

  it("ไม่ยอมรับค่าเกินเพดานของช่องนั้น", async () => {
    const { saved } = fakeSupabase()
    expect(await saveSetting("credit_card_fee_pct", "101")).toEqual({
      ok: false,
      error: "ค่าธรรมเนียมบัตรเครดิต (%) ต้องไม่เกิน 100",
    })
    expect(await saveSetting("min_commission_guarantee", "100001")).toMatchObject({ ok: false })
    expect(saved).toEqual([])
  })

  it("ยอมรับตัวเลขและทศนิยม เก็บแบบตัดช่องว่างแล้ว", async () => {
    const { saved } = fakeSupabase()
    expect(await saveSetting("credit_card_fee_pct", " 2.5 ")).toEqual({ ok: true })
    expect(await saveSetting("min_commission_guarantee", "500")).toEqual({ ok: true })
    expect(saved).toEqual([
      { key: "credit_card_fee_pct", value: "2.5" },
      { key: "min_commission_guarantee", value: "500" },
    ])
  })

  it("ช่องที่ไม่ใช่ตัวเลขเก็บตามที่พิมพ์ ไม่ถูกตรวจและไม่ถูกตัดช่องว่าง", async () => {
    const { saved } = fakeSupabase()
    expect(await saveSetting("shop_name", " สุขกายา ")).toEqual({ ok: true })
    expect(saved).toEqual([{ key: "shop_name", value: " สุขกายา " }])
  })
})
