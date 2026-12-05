import { describe, expect, it } from "vitest"

import {
  buildRoleCalendar,
  firstMonthDays,
  isMonthKey,
  lockedReason,
  monthKeyOf,
  shiftMonthKey,
} from "./staff-month"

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

describe("lockedReason", () => {
  const links = [{ staffId: "s-boom", therapistId: "t-boom" }]

  it("ล็อกฝั่งพนักงานเมื่อลงเป็นหมอไปแล้ว", () => {
    expect(
      lockedReason({
        kind: "staff",
        personId: "s-boom",
        links,
        checkedInTherapistIds: ["t-boom"],
        checkedInStaffIds: [],
      })
    ).toContain('กด "ยกเลิก" ที่แถวฝั่งหมอก่อน')
  })

  it("ล็อกฝั่งหมอเมื่อลงเป็นพนักงานต้อนรับไปแล้ว", () => {
    expect(
      lockedReason({
        kind: "therapist",
        personId: "t-boom",
        links,
        checkedInTherapistIds: [],
        checkedInStaffIds: ["s-boom"],
      })
    ).toContain('กด "ยกเลิก" ที่แถวฝั่งพนักงานก่อน')
  })

  it("ไม่ล็อกฝั่งที่ตัวเองเช็คอินอยู่ เพื่อให้กดยกเลิกได้", () => {
    expect(
      lockedReason({
        kind: "therapist",
        personId: "t-boom",
        links,
        checkedInTherapistIds: ["t-boom"],
        checkedInStaffIds: [],
      })
    ).toBeNull()
  })

  it("ไม่ล็อกคนที่ไม่ได้ผูกตัวตน", () => {
    expect(
      lockedReason({
        kind: "staff",
        personId: "s-kie",
        links,
        checkedInTherapistIds: ["t-run"],
        checkedInStaffIds: [],
      })
    ).toBeNull()
  })
})

describe("isMonthKey", () => {
  it("รับรูปแบบที่ถูก", () => {
    expect(isMonthKey("2026-11-01")).toBe(true)
    expect(isMonthKey("2026-01-01")).toBe(true)
    expect(isMonthKey("2026-12-01")).toBe(true)
  })
  it("ปฏิเสธเดือนที่ไม่มีจริง — ไม่งั้นหน้าขึ้น 'เดือน undefined'", () => {
    expect(isMonthKey("2026-13-01")).toBe(false)
    expect(isMonthKey("2026-00-01")).toBe(false)
    expect(isMonthKey("2026-99-01")).toBe(false)
  })
  it("ปฏิเสธรูปแบบอื่น", () => {
    expect(isMonthKey("2026-11-15")).toBe(false)
    expect(isMonthKey("")).toBe(false)
    expect(isMonthKey("2026-11")).toBe(false)
  })
})

describe("firstMonthDays", () => {
  it("เดือนที่เริ่มงาน — นับจากวันเริ่มถึงสิ้นเดือน (ของจริง: ป้าลำดวน 12 พ.ย. 2569)", () => {
    expect(firstMonthDays("2026-11-01", "2026-11-12")).toEqual({ days: 19, daysInMonth: 30 })
  })

  it("เริ่มวันที่ 1 = ได้ทั้งเดือน", () => {
    expect(firstMonthDays("2026-12-01", "2026-12-01")).toEqual({ days: 31, daysInMonth: 31 })
  })

  it("เริ่มวันสุดท้ายของเดือน = 1 วัน", () => {
    expect(firstMonthDays("2026-11-01", "2026-11-30")).toEqual({ days: 1, daysInMonth: 30 })
  })

  it("เดือนถัดจากเดือนที่เริ่มงาน = ไม่ใช่เดือนแรก", () => {
    expect(firstMonthDays("2026-12-01", "2026-11-12")).toBeNull()
  })

  it("ไม่มีวันเริ่มงาน (คนเก่าก่อนมีระบบ) = ไม่ใช่เดือนแรก", () => {
    expect(firstMonthDays("2026-12-01", null)).toBeNull()
    expect(firstMonthDays("2026-12-01", undefined)).toBeNull()
  })

  it("คีย์เดือนเพี้ยน = null ไม่ใช่ NaN", () => {
    expect(firstMonthDays("2026-13-01", "2026-13-05")).toBeNull()
  })
})
