import { describe, expect, it } from "vitest"

import { daysBetween, shortNoticeWarning } from "./leave-notice"

describe("daysBetween", () => {
  it("นับข้ามเดือนและข้ามปีถูก", () => {
    expect(daysBetween("2027-01-01", "2027-01-08")).toBe(7)
    expect(daysBetween("2026-12-28", "2027-01-04")).toBe(7)
    expect(daysBetween("2027-03-01", "2027-02-26")).toBe(-3)
  })

  it("ข้ามวันเปลี่ยน DST ของโซนอื่นแล้วยังได้จำนวนเต็มวัน", () => {
    // ใช้ UTC ล้วน ไม่งั้นบางคู่วันจะได้ 6.958 แล้วปัดเป็น 7 บ้างไม่เป็นบ้าง
    expect(daysBetween("2027-03-13", "2027-03-15")).toBe(2)
    expect(daysBetween("2027-11-06", "2027-11-08")).toBe(2)
  })

  it("วันที่พังคืน 0 ไม่โยน error ใส่หน้าจอ", () => {
    expect(daysBetween("ไม่ใช่วันที่", "2027-01-01")).toBe(0)
  })
})

describe("shortNoticeWarning", () => {
  it("ชดเชยต้องแจ้งก่อน 7 วัน — ครบแล้วไม่เตือน", () => {
    expect(shortNoticeWarning("holiday_comp", "2027-01-08", "2027-01-01")).toBeNull()
    expect(shortNoticeWarning("holiday_comp", "2027-02-01", "2027-01-01")).toBeNull()
  })

  it("ชดเชยแจ้งกระชั้น ต้องเตือนพร้อมบอกว่าเหลือกี่วัน", () => {
    expect(shortNoticeWarning("holiday_comp", "2027-01-05", "2027-01-01")).toBe(
      "แจ้งล่วงหน้า 4 วัน (วันหยุดชดเชยปกติ 7 วัน)"
    )
  })

  it("ลากิจกับวันหยุดชดเชย ใช้เกณฑ์คนละตัว", () => {
    expect(shortNoticeWarning("personal", "2027-01-04", "2027-01-01")).toBeNull()
    expect(shortNoticeWarning("personal", "2027-01-03", "2027-01-01")).toContain("ลากิจปกติ 3 วัน")
    expect(shortNoticeWarning("holiday_comp", "2027-01-09", "2027-01-01")).toBeNull()
  })

  it("ลาพักร้อนถูกตัดออกแล้ว ต้องไม่มีเกณฑ์เหลืออยู่ (สั่ง 28 ธ.ค. 69)", () => {
    expect(shortNoticeWarning("vacation", "2027-01-02", "2027-01-01")).toBeNull()
  })

  it("ลงวันนี้เลยก็เตือน ไม่ใช่เงียบ", () => {
    expect(shortNoticeWarning("personal", "2027-01-01", "2027-01-01")).toBe(
      "แจ้งล่วงหน้า 0 วัน (ลากิจปกติ 3 วัน)"
    )
  })

  it("ลงย้อนหลังต้องบอกว่าย้อนหลังกี่วัน ไม่ใช่โชว์เลขติดลบ", () => {
    const t = shortNoticeWarning("personal", "2026-12-28", "2027-01-01")
    expect(t).toBe("บันทึกลากิจย้อนหลัง 4 วัน")
    expect(t).not.toContain("-")
  })

  it("หยุดประจำสัปดาห์ ลาป่วย และลบแผน ไม่ต้องเตือน", () => {
    expect(shortNoticeWarning("off", "2027-01-01", "2027-01-01")).toBeNull()
    expect(shortNoticeWarning("sick", "2027-01-01", "2027-01-01")).toBeNull()
    expect(shortNoticeWarning("leave", "2027-01-01", "2027-01-01")).toBeNull()
    expect(shortNoticeWarning(null, "2027-01-01", "2027-01-01")).toBeNull()
  })

  it("ข้อความต้องสั้น ไม่อธิบายกติกา ตามที่เจ้าของร้านสั่ง", () => {
    const t = shortNoticeWarning("holiday_comp", "2027-01-02", "2027-01-01")!
    expect(t.length).toBeLessThan(60)
    for (const ยาวเกิน of ["เพราะ", "สิทธิ์", "กฎหมาย", "ทดลองงาน"]) {
      expect(t).not.toContain(ยาวเกิน)
    }
  })
})
