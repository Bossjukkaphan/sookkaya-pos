import { describe, expect, it } from "vitest"

import { buildRoleCalendar, monthKeyOf, shiftMonthKey } from "./staff-month"

describe("monthKeyOf", () => {
  it("คืนวันที่ 1 ของเดือนนั้น", () => {
    expect(monthKeyOf("2026-11-15")).toBe("2026-11-01")
  })
})

describe("shiftMonthKey", () => {
  it("ถอยข้ามปีได้", () => {
    expect(shiftMonthKey("2026-01-01", -1)).toBe("2025-12-01")
  })
  it("เดินหน้าข้ามปีได้", () => {
    expect(shiftMonthKey("2026-12-01", 1)).toBe("2027-01-01")
  })
})

describe("buildRoleCalendar", () => {
  it("กางครบทุกวันของเดือน และติดป้ายบทบาทถูกวัน", () => {
    const cal = buildRoleCalendar("2026-11-01", ["2026-11-08", "2026-11-15"], ["2026-11-02"])
    expect(cal).toHaveLength(30)
    expect(cal[7]).toEqual({ date: "2026-11-08", role: "therapist" })
    expect(cal[1]).toEqual({ date: "2026-11-02", role: "reception" })
    expect(cal[0]).toEqual({ date: "2026-11-01", role: "off" })
  })
  it("วันหมอชนะเมื่อมีทั้งสองฝั่ง (ข้อมูลเก่าก่อนมีกติกา)", () => {
    const cal = buildRoleCalendar("2026-11-01", ["2026-11-08"], ["2026-11-08"])
    expect(cal[7].role).toBe("therapist")
  })
  it("เดือนกุมภาพันธ์ปีอธิกสุรทินได้ 29 วัน", () => {
    expect(buildRoleCalendar("2028-02-01", [], [])).toHaveLength(29)
  })
})
