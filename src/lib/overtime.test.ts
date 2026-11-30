import { describe, expect, it } from "vitest"

import {
  canFileOvertime,
  fileOvertimeError,
  otMonthSummary,
  otStatusLabel,
  type OtRow,
} from "./overtime"

describe("otStatusLabel", () => {
  it("ครบสามสถานะ", () => {
    expect(otStatusLabel("pending")).toBe("รออนุมัติ")
    expect(otStatusLabel("approved")).toBe("อนุมัติแล้ว")
    expect(otStatusLabel("rejected")).toBe("ไม่อนุมัติ")
  })

  // ช่วงที่ฐานข้อมูลใหม่กว่าโค้ด (เพิ่งรัน migration ก่อน deploy เสร็จ) สถานะแปลกหน้า
  // ต้องไม่ทำให้ช่องบนหน้าจอว่างเปล่าโดยไม่มีอะไรบอก
  it("สถานะแปลกหน้าคืนค่าดิบ ไม่ใช่ค่าว่าง", () => {
    expect(otStatusLabel("weird")).toBe("weird")
    expect(otStatusLabel("")).toBe("ไม่ทราบสถานะ")
  })
})

describe("canFileOvertime", () => {
  const base = {
    checkedInAsStaff: true,
    existing: false,
    workDate: "2026-12-06",
    today: "2026-12-06",
  }

  it("เงื่อนไขครบ = กรอกได้", () => {
    expect(canFileOvertime(base)).toBeNull()
  })

  it("ยังไม่ได้ลงเข้างานฝั่งพนักงาน", () => {
    expect(canFileOvertime({ ...base, checkedInAsStaff: false })).toBe(
      "ต้องลงเข้างานเป็นพนักงานก่อน"
    )
  })

  it("มีใบของวันนั้นแล้ว", () => {
    expect(canFileOvertime({ ...base, existing: true })).toBe("วันนี้แจ้ง OT ไว้แล้ว")
  })

  it("อนาคตแจ้งไม่ได้", () => {
    expect(canFileOvertime({ ...base, workDate: "2026-12-07" })).toBe(
      "แจ้ง OT ล่วงหน้าไม่ได้"
    )
  })

  it("ก่อนวันเริ่มระบบ (1 ธ.ค. 2569) แจ้งไม่ได้", () => {
    expect(canFileOvertime({ ...base, workDate: "2026-11-30", today: "2026-12-02" })).toBe(
      "ระบบ OT เริ่มนับ 1 ธ.ค. 2569"
    )
  })

  it("เดือนก่อนที่พ้นวันผ่อนผันแล้ว = ปิดงบ", () => {
    expect(canFileOvertime({ ...base, workDate: "2026-12-20", today: "2027-01-04" })).toBe(
      "เดือนนั้นปิดงบแล้ว"
    )
  })

  it("เดือนก่อนที่ยังอยู่ในวันผ่อนผัน = กรอกได้", () => {
    expect(
      canFileOvertime({ ...base, workDate: "2026-12-20", today: "2027-01-03" })
    ).toBeNull()
  })

  // ลำดับการตรวจสำคัญ: ถ้าอนาคตขึ้นก่อน คนกดจะได้เหตุผลที่ตรงกับสิ่งที่เขาเพิ่งทำ
  it("ยังไม่เช็คอิน + วันอนาคต → บอกเรื่องอนาคตก่อน", () => {
    expect(
      canFileOvertime({ ...base, checkedInAsStaff: false, workDate: "2026-12-31" })
    ).toBe("แจ้ง OT ล่วงหน้าไม่ได้")
  })
})

describe("otMonthSummary", () => {
  const row = (staffId: string, name: string | null, date: string, amount: number): OtRow => ({
    id: `${staffId}-${date}`,
    staff_id: staffId,
    staff_name: name,
    work_date: date,
    status: "approved",
    amount,
  })

  it("รวมรายคน เรียงยอดมากก่อน", () => {
    expect(
      otMonthSummary([
        row("a", "กี้", "2026-12-06", 100),
        row("a", "กี้", "2026-12-07", 100),
        row("b", "บูม", "2026-12-07", 100),
      ])
    ).toEqual([
      { staffId: "a", name: "กี้", days: 2, total: 200 },
      { staffId: "b", name: "บูม", days: 1, total: 100 },
    ])
  })

  it("ไม่มีแถว = ลิสต์ว่าง", () => {
    expect(otMonthSummary([])).toEqual([])
  })

  it("ชื่อหาย = ไม่โชว์ช่องว่าง", () => {
    expect(otMonthSummary([row("a", null, "2026-12-06", 100)])[0].name).toBe("(ไม่ทราบชื่อ)")
  })

  // Supabase ส่ง numeric มาเป็นสตริง — ถ้าบวกตรง ๆ จะได้ "100100" ไม่ใช่ 200
  it("amount ที่มาเป็นสตริงต้องบวกเป็นเลข", () => {
    const rows = [
      { ...row("a", "กี้", "2026-12-06", 0), amount: "100" as unknown as number },
      { ...row("a", "กี้", "2026-12-07", 0), amount: "100" as unknown as number },
    ]
    expect(otMonthSummary(rows)).toEqual([{ staffId: "a", name: "กี้", days: 2, total: 200 }])
  })
})

describe("fileOvertimeError", () => {
  // ตารางชน unique = คนละเครื่องกดพร้อมกัน · ข้อความดิบของ Postgres เป็นอังกฤษ
  // และหน้าจอโชว์ error.message ตรง ๆ จึงต้องแปลก่อน
  it("ชน unique = มีใบแล้ว", () => {
    expect(
      fileOvertimeError("23505", 'duplicate key value violates unique constraint "x"')
    ).toBe("วันนี้แจ้ง OT ไว้แล้ว")
  })

  it("ชน check = วันนั้นอยู่นอกช่วงที่ระบบรับ", () => {
    expect(fileOvertimeError("23514", "violates check constraint")).toContain("1 ธ.ค. 2569")
  })

  // ข้อความจาก trigger เป็นภาษาไทยอ่านรู้เรื่องอยู่แล้ว ต้องส่งต่อตรง ๆ
  it("ข้อความอื่นส่งต่อตามเดิม", () => {
    expect(fileOvertimeError(undefined, "ยังไม่ได้ลงเข้างานเป็นพนักงานวันนั้น แจ้ง OT ไม่ได้")).toBe(
      "ยังไม่ได้ลงเข้างานเป็นพนักงานวันนั้น แจ้ง OT ไม่ได้"
    )
    expect(fileOvertimeError("", "")).toBe("แจ้ง OT ไม่สำเร็จ")
  })
})
