import { describe, expect, it } from "vitest"
import { MEMBER_TIERS } from "./constants"
import { addDays, shopDateOf, thaiMonthAbbr } from "./datetime"

describe("thaiMonthAbbr", () => {
  it("คืนชื่อเดือนไทยย่อจากวันที่", () => {
    expect(thaiMonthAbbr("2026-06-15")).toBe("มิ.ย.")
    expect(thaiMonthAbbr("2026-01-01")).toBe("ม.ค.")
    expect(thaiMonthAbbr("2026-12-31")).toBe("ธ.ค.")
  })
})

describe("shopDateOf", () => {
  // ข้อมูลจริงจากโปรดักชัน — เที่ยงคืนไทยคือ 17:00 UTC (ไทย = UTC+7)
  it("ข้ามเที่ยงคืนไทยที่ 17:00 UTC พอดี", () => {
    expect(shopDateOf(new Date("2026-08-04T17:05:26Z"))).toBe("2026-08-05")
    expect(shopDateOf(new Date("2026-08-04T16:59:59Z"))).toBe("2026-08-04")
  })
})

describe("addDays — อายุเครดิตสมาชิกนับเป็นจำนวนวัน ไม่ใช่เดือนปฏิทิน", () => {
  // กติกา 31 ธ.ค. 2569: ยืนวิธีนับของไทยแฮนด์ เพราะจำนวนวันเท่ากันทุกใบ
  // ไม่ขึ้นกับว่าเติมเดือนไหน (addMonths ให้ 181-184 วันแล้วแต่เดือน = สองระบบไม่ตรงกัน)
  it("บวกวันตรงไปตรงมา ข้ามเดือนและข้ามปีได้", () => {
    expect(addDays("2026-12-20", 180)).toBe("2027-06-18")
    expect(addDays("2026-08-18", 180)).toBe("2027-02-14")
    expect(addDays("2026-10-13", 180)).toBe("2027-04-11")
  })

  it("ให้จำนวนวันเท่ากันเสมอ ไม่ว่าจะเติมเดือนที่มี 28 หรือ 31 วัน", () => {
    const dayMs = 86_400_000
    const gap = (from: string, to: string) =>
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs
    for (const d of ["2026-02-15", "2026-07-21", "2026-08-31", "2027-01-30"]) {
      expect(gap(d, addDays(d, 180))).toBe(180)
    }
  })

  it("ปีอธิกสุรทินก็ยังนับเป็นวันจริง", () => {
    // 2028 เป็นปีอธิกสุรทิน — 365 วันจาก 1 มี.ค. 2027 ต้องได้ 29 ก.พ. 2028
    expect(addDays("2027-03-01", 365)).toBe("2028-02-29")
  })
})

describe("MEMBER_TIERS — อายุแต่ละระดับเป็นจำนวนวันคงที่ ตรงกับไทยแฮนด์", () => {
  it("Silver 180 วัน · Gold และ Platinum 365 วัน", () => {
    const byTier = Object.fromEntries(MEMBER_TIERS.map((t) => [t.tier, t.days]))
    expect(byTier).toEqual({ Silver: 180, Gold: 365, Platinum: 365 })
  })
})
