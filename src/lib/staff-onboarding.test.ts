import { describe, expect, it } from "vitest"

import {
  PROBATION_DAYS,
  addDays,
  incompleteStaff,
  isOnProbation,
  isRealIsoDate,
  parseStaffForm,
  probationUntil,
  staffAddedLineMessage,
} from "./staff-onboarding"

const TODAY = "2026-12-22"
const ok = (input: Parameters<typeof parseStaffForm>[0], admin = true) => {
  const r = parseStaffForm(input, TODAY, admin)
  if (!r.ok) throw new Error(`ควรผ่านแต่ไม่ผ่าน: ${r.error}`)
  return r.value
}
const err = (input: Parameters<typeof parseStaffForm>[0], admin = true) => {
  const r = parseStaffForm(input, TODAY, admin)
  if (r.ok) throw new Error("ควรไม่ผ่านแต่ผ่าน")
  return r.error
}
const base = {
  kind: "staff",
  name: "นุ่น",
  role: "พนักงานต้อนรับ",
  startedOn: "2027-01-05",
}

describe("วันที่", () => {
  it("รับเฉพาะวันที่มีอยู่จริงบนปฏิทิน", () => {
    expect(isRealIsoDate("2026-12-22")).toBe(true)
    // 2569 ไม่ใช่ปีอธิกสุรทิน — Date() จะเลื่อนเป็น 1 มี.ค. ให้เงียบ ๆ ถ้าไม่ดัก
    expect(isRealIsoDate("2026-02-29")).toBe(false)
    expect(isRealIsoDate("2026-02-31")).toBe(false)
    expect(isRealIsoDate("2026-13-01")).toBe(false)
    expect(isRealIsoDate("22/12/2026")).toBe(false)
    expect(isRealIsoDate("")).toBe(false)
  })

  it("บวกวันข้ามเดือนข้ามปีได้ถูก", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01")
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29") // 2571 เป็นอธิกสุรทิน
  })
})

describe("วันพ้นทดลองงาน", () => {
  it("คิดจากวันเริ่มงาน + 119 วัน ตรงกับของจริงทั้งสามคน", () => {
    expect(PROBATION_DAYS).toBe(119)
    expect(probationUntil("2026-10-07", null)).toBe("2027-02-03") // บูม
    expect(probationUntil("2026-10-31", null)).toBe("2027-02-27") // กี้
    expect(probationUntil("2026-11-12", null)).toBe("2027-03-11") // ป้าลำดวน
  })

  it("วันบรรจุที่กรอกเองชนะการคำนวณเสมอ ทั้งก่อนและหลังครบกำหนด", () => {
    expect(probationUntil("2026-10-07", "2026-12-01")).toBe("2026-12-01")
    expect(probationUntil("2026-10-07", "2027-06-01")).toBe("2027-06-01")
  })

  it("ไม่รู้วันเริ่มงาน = ไม่ถือว่าอยู่ในทดลองงาน (ไม่ไปบล็อกคนเก่า)", () => {
    expect(probationUntil(null, null)).toBeNull()
    expect(probationUntil("", null)).toBeNull()
    expect(isOnProbation(null, null, TODAY)).toBe(false)
  })

  it("วันสุดท้ายของทดลองงานยังนับว่าทดลองงาน วันพ้นแล้วไม่นับ", () => {
    expect(isOnProbation("2026-10-31", null, "2027-02-26")).toBe(true)
    expect(isOnProbation("2026-10-31", null, "2027-02-27")).toBe(false)
    expect(isOnProbation("2026-10-31", null, "2027-03-01")).toBe(false)
  })
})

describe("ตรวจฟอร์ม", () => {
  it("กรอกครบผ่าน และคืนค่าที่ตัดช่องว่างแล้ว", () => {
    const v = ok({ ...base, name: "  นุ่น  ", baseSalary: "15000" })
    expect(v.name).toBe("นุ่น")
    expect(v.kind).toBe("staff")
    expect(v.startedOn).toBe("2027-01-05")
    expect(v.baseSalary).toBe(15000)
    expect(v.isActive).toBe(true)
  })

  it("ไม่กรอกวันเริ่มงาน = บันทึกไม่ได้ (ต้นตอของปัญหากี้กับบูม)", () => {
    expect(err({ ...base, startedOn: "" })).toContain("วันเริ่มงาน")
  })

  it("วันเริ่มงานที่พิมพ์ปีผิดหรือล่วงหน้าเกินไป ต้องถูกตีกลับ", () => {
    expect(err({ ...base, startedOn: "2016-10-07" })).toContain("เก่าเกินไป")
    expect(err({ ...base, startedOn: "2027-12-01" })).toContain("ล่วงหน้า")
    expect(err({ ...base, startedOn: "2026-02-31" })).toContain("ไม่ถูกต้อง")
    // 90 วันพอดียังรับได้ ไว้นัดคนล่วงหน้า
    expect(ok({ ...base, startedOn: addDays(TODAY, 90) }).startedOn).toBe(addDays(TODAY, 90))
  })

  it("วันบรรจุก่อนวันเริ่มงานเป็นไปไม่ได้", () => {
    expect(err({ ...base, confirmedOn: "2026-12-01" })).toContain("ไม่ก่อนวันเริ่มงาน")
    expect(ok({ ...base, confirmedOn: "2027-01-05" }).confirmedOn).toBe("2027-01-05")
    expect(ok({ ...base, confirmedOn: "" }).confirmedOn).toBeNull()
  })

  it("ไม่เลือกบทบาท หรือไม่ระบุตำแหน่ง = บันทึกไม่ได้", () => {
    expect(err({ ...base, kind: "" })).toContain("บทบาท")
    expect(err({ ...base, kind: "ceo" })).toContain("บทบาท")
    expect(err({ ...base, role: "" })).toContain("ตำแหน่ง")
    expect(err({ ...base, name: "  " })).toContain("ชื่อ")
  })

  it("ตำแหน่งที่พิมพ์เองใช้แทนตัวเลือกได้", () => {
    expect(ok({ ...base, role: "", roleCustom: "เด็กฝึกงาน" }).role).toBe("เด็กฝึกงาน")
  })

  it("หมอนวดล้วนไม่ต้องมีตำแหน่งและไม่มีเงินเดือน", () => {
    const v = ok({ kind: "therapist", name: "น้องใหม่", startedOn: "2027-01-05", baseSalary: "9999" })
    expect(v.role).toBe("")
    expect(v.baseSalary).toBeNull()
  })

  it("เงินเดือนช่องว่างต้องไม่กลายเป็น 0 ทับของจริง", () => {
    expect(ok({ ...base, baseSalary: "" }).baseSalary).toBeNull()
    expect(ok({ ...base, baseSalary: "   " }).baseSalary).toBeNull()
    // แต่ 0 ที่พิมพ์เองยังบันทึกได้ เช่นแม่บ้านที่ยังไม่ตั้งเงินเดือน
    expect(ok({ ...base, baseSalary: "0" }).baseSalary).toBe(0)
  })

  it("เงินเดือนติดลบหรือไม่ใช่ตัวเลข ต้องถูกตีกลับ", () => {
    expect(err({ ...base, baseSalary: "-1" })).toContain("เงินเดือน")
    expect(err({ ...base, baseSalary: "abc" })).toContain("เงินเดือน")
  })

  it("ผู้จัดการแก้เงินเดือนไม่ได้ ค่าที่ส่งมาต้องถูกทิ้ง ไม่ใช่ error", () => {
    const v = ok({ ...base, baseSalary: "99999" }, false)
    expect(v.baseSalary).toBeNull()
    expect(v.name).toBe("นุ่น")
  })

  it("สถานะนอกเหนือจากสองค่าที่รู้จัก ต้องถูกตีกลับ", () => {
    expect(err({ ...base, status: "พักงาน" })).toContain("สถานะ")
    expect(ok({ ...base, status: "resigned" }).isActive).toBe(false)
  })
})

describe("ข้อความแจ้งไลน์", () => {
  const msg = (over: Partial<Parameters<typeof staffAddedLineMessage>[0]> = {}) =>
    staffAddedLineMessage({
      name: "นุ่น",
      kind: "staff",
      role: "พนักงานต้อนรับ",
      startedOn: "2027-01-05",
      confirmedOn: null,
      hasSalary: false,
      savedBy: "ผู้จัดการ",
      ...over,
    })

  it("บอกชื่อ บทบาท วันเริ่มงาน และวันพ้นทดลองงาน", () => {
    const t = msg()
    expect(t).toContain("นุ่น")
    expect(t).toContain("พนักงานต้อนรับ")
    expect(t).toContain("5 ม.ค. 2570")
    expect(t).toContain("พ้นทดลองงาน")
    expect(t).toContain("ผู้จัดการ")
  })

  it("ห้ามมีตัวเลขเงินเดือนในข้อความ เพราะพนักงานก็อยู่ในรายชื่อผู้รับ", () => {
    const t = staffAddedLineMessage({
      name: "นุ่น",
      kind: "staff",
      role: "พนักงานต้อนรับ",
      startedOn: "2027-01-05",
      confirmedOn: null,
      hasSalary: true,
      savedBy: "ผู้จัดการ",
    })
    // ฟังก์ชันรับแค่ธงว่ามีเงินเดือนหรือยัง ไม่เคยรับตัวเลข จึงรั่วไม่ได้ตั้งแต่ต้น
    expect(t).not.toContain("฿")
    expect(t).not.toContain("เงินเดือน")
  })

  it("ยังไม่ตั้งเงินเดือน ต้องเตือนให้เจ้าของร้านไปใส่", () => {
    expect(msg({ hasSalary: false })).toContain("ยังไม่ได้ตั้งเงินเดือน")
    expect(msg({ hasSalary: true })).not.toContain("ยังไม่ได้ตั้งเงินเดือน")
  })

  it("หมอนวดล้วนไม่ต้องเตือนเรื่องเงินเดือน เพราะได้ค่ามือ", () => {
    expect(msg({ kind: "therapist", role: "", hasSalary: false })).not.toContain("เงินเดือน")
  })

  it("บรรจุแล้วให้บอกวันบรรจุแทนวันพ้นทดลองงาน", () => {
    const t = msg({ confirmedOn: "2027-05-04" })
    expect(t).toContain("บรรจุแล้ว")
    expect(t).not.toContain("พ้นทดลองงาน")
  })
})

describe("คนที่ข้อมูลยังไม่ครบ", () => {
  const rows = [
    { id: "a", name: "กี้", is_active: true, started_on: "2026-10-31" },
    { id: "b", name: "คนเก่า", is_active: true, started_on: null },
    { id: "c", name: "ลาออกแล้ว", is_active: false, started_on: null },
  ]

  it("ไล่เฉพาะคนที่ยังทำงานอยู่ คนลาออกไม่ต้องตาม", () => {
    const r = incompleteStaff(rows, new Set(["a"]), (x) => x.id)
    expect(r.missingStartedOn.map((x) => x.name)).toEqual(["คนเก่า"])
    expect(r.missingSalary.map((x) => x.name)).toEqual(["คนเก่า"])
  })

  it("ครบทุกคนแล้วต้องไม่เหลืออะไรให้เตือน", () => {
    const r = incompleteStaff(
      [{ id: "a", name: "กี้", is_active: true, started_on: "2026-10-31" }],
      new Set(["a"]),
      (x) => x.id
    )
    expect(r.missingStartedOn).toEqual([])
    expect(r.missingSalary).toEqual([])
  })
})
