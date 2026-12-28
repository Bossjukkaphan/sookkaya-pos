import { describe, expect, it } from "vitest"

import { buildAttendanceGrid, type GridPerson } from "./attendance-grid"
import { summarizeWorkdays, type AttendanceInput } from "./hr"

const MONTH = "2026-12"
const TODAY = "2026-12-10"

const BOOM: GridPerson = {
  id: "s-boom",
  name: "บูม",
  kind: "staff",
  role: "ต้อนรับ",
  staffId: "s-boom",
  therapistId: "t-boom",
}
const LAMDUAN: GridPerson = {
  id: "s-lam",
  name: "ป้าลำดวน",
  kind: "staff",
  role: "แม่บ้าน",
  staffId: "s-lam",
  therapistId: null,
}
const PAT: GridPerson = {
  id: "t-pat",
  name: "หมอแพท",
  kind: "therapist",
  staffId: null,
  therapistId: "t-pat",
}

/** ช่องของวันที่ให้มา (ทุกเทสต์ด้านล่างอ่านผลผ่านตัวนี้) */
function cell(rows: ReturnType<typeof buildAttendanceGrid>, personId: string, date: string) {
  const row = rows.find((r) => r.personId === personId)
  if (!row) throw new Error(`ไม่มีแถวของ ${personId}`)
  const c = row.cells.find((x) => x.date === date)
  if (!c) throw new Error(`ไม่มีช่องวันที่ ${date}`)
  return c
}

const base = {
  month: MONTH,
  today: TODAY,
  attendance: [],
  plans: [],
  overtime: [],
  openDays: [] as string[],
}

describe("buildAttendanceGrid", () => {
  it("กางครบทุกวันของเดือน และวันที่ยังไม่ถึงเป็น future", () => {
    const rows = buildAttendanceGrid({ ...base, people: [PAT] })
    expect(rows[0].cells).toHaveLength(31)
    expect(cell(rows, "t-pat", "2026-12-11").status).toBe("future")
    expect(cell(rows, "t-pat", "2026-12-10").status).not.toBe("future")
  })

  it("คนที่ลงได้สองฝั่งมีแถวเดียว · วันลงเป็นหมอขึ้น therapist ไม่ใช่ worked", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [BOOM],
      openDays: ["2026-12-01", "2026-12-02"],
      attendance: [
        { workDate: "2026-12-01", staffId: "s-boom", therapistId: null },
        { workDate: "2026-12-02", staffId: null, therapistId: "t-boom" },
      ],
    })
    expect(rows).toHaveLength(1)
    expect(cell(rows, "s-boom", "2026-12-01").status).toBe("worked")
    expect(cell(rows, "s-boom", "2026-12-02").status).toBe("therapist")
    expect(rows[0].daysWorked).toBe(2)
  })

  it("แผนหยุด/ลา ขึ้น off กับ leave และไม่ถูกนับเป็นขาด", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [LAMDUAN],
      openDays: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
      attendance: [
        { workDate: "2026-12-01", staffId: "s-lam", therapistId: null },
        { workDate: "2026-12-04", staffId: "s-lam", therapistId: null },
      ],
      plans: [
        { workDate: "2026-12-02", staffId: "s-lam", therapistId: null, plan: "off" },
        { workDate: "2026-12-03", staffId: "s-lam", therapistId: null, plan: "leave" },
      ],
    })
    expect(cell(rows, "s-lam", "2026-12-02").status).toBe("off")
    expect(cell(rows, "s-lam", "2026-12-03").status).toBe("leave")
    expect(rows[0].daysOff).toBe(2)
    expect(rows[0].daysAbsent).toBe(0)
  })

  it("วันหยุดชดเชยขึ้น holiday_comp แยกจากลา และนับรวมเป็นวันหยุด", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [LAMDUAN],
      openDays: ["2026-12-01", "2026-12-02", "2026-12-03"],
      attendance: [{ workDate: "2026-12-01", staffId: "s-lam", therapistId: null }],
      plans: [
        { workDate: "2026-12-02", staffId: "s-lam", therapistId: null, plan: "holiday_comp" },
        { workDate: "2026-12-03", staffId: "s-lam", therapistId: null, plan: "leave" },
      ],
    })
    expect(cell(rows, "s-lam", "2026-12-02").status).toBe("holiday_comp")
    expect(cell(rows, "s-lam", "2026-12-03").status).toBe("leave")
    expect(rows[0].daysOff).toBe(2)
    expect(rows[0].daysAbsent).toBe(0)
  })

  it("ลากิจ ลาป่วย วันหยุดชดเชย แยกช่องกันคนละสถานะ และนับรวมเป็นวันหยุดทั้งหมด", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [LAMDUAN],
      openDays: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
      attendance: [{ workDate: "2026-12-01", staffId: "s-lam", therapistId: null }],
      plans: [
        { workDate: "2026-12-02", staffId: "s-lam", therapistId: null, plan: "personal" },
        { workDate: "2026-12-03", staffId: "s-lam", therapistId: null, plan: "sick" },
        { workDate: "2026-12-04", staffId: "s-lam", therapistId: null, plan: "holiday_comp" },
      ],
    })
    expect(cell(rows, "s-lam", "2026-12-02").status).toBe("personal")
    expect(cell(rows, "s-lam", "2026-12-03").status).toBe("sick")
    expect(cell(rows, "s-lam", "2026-12-04").status).toBe("holiday_comp")
    expect(rows[0].daysOff).toBe(3)
    expect(rows[0].daysAbsent).toBe(0)
  })


  it("วันที่ร้านไม่เปิด (ไม่มีบิล) ไม่ใช่วันขาด", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [LAMDUAN],
      openDays: ["2026-12-01", "2026-12-03"],
      attendance: [
        { workDate: "2026-12-01", staffId: "s-lam", therapistId: null },
        { workDate: "2026-12-03", staffId: "s-lam", therapistId: null },
      ],
    })
    expect(cell(rows, "s-lam", "2026-12-02").status).toBe("closed")
    expect(rows[0].daysAbsent).toBe(0)
  })

  it("วันร้านเปิดที่ไม่มาและไม่ได้วางแผนหยุด = ขาด · ก่อนวันเริ่มงานไม่นับ", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [LAMDUAN],
      openDays: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
      attendance: [
        { workDate: "2026-12-02", staffId: "s-lam", therapistId: null },
        { workDate: "2026-12-04", staffId: "s-lam", therapistId: null },
      ],
    })
    // วันที่ 1 ร้านเปิดแต่อยู่ก่อนวันแรกที่มาทำงาน — ว่างไว้ ไม่กล่าวหาว่าขาด
    // และไม่ใช่ "ร้านปิด" ด้วย เพราะวันนั้นร้านเปิด
    expect(cell(rows, "s-lam", "2026-12-01").status).toBe("none")
    expect(cell(rows, "s-lam", "2026-12-03").status).toBe("absent")
    expect(rows[0].daysAbsent).toBe(1)
  })

  it("OT ติดบนช่อง: อนุมัติแล้วกับที่ยังรอ แยกกัน · สถานะอื่นไม่ติด", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [BOOM],
      openDays: ["2026-12-01", "2026-12-02", "2026-12-03"],
      attendance: [
        { workDate: "2026-12-01", staffId: "s-boom", therapistId: null },
        { workDate: "2026-12-02", staffId: "s-boom", therapistId: null },
        { workDate: "2026-12-03", staffId: "s-boom", therapistId: null },
      ],
      overtime: [
        { workDate: "2026-12-01", staffId: "s-boom", status: "approved" },
        { workDate: "2026-12-02", staffId: "s-boom", status: "pending" },
        { workDate: "2026-12-03", staffId: "s-boom", status: "rejected" },
      ],
    })
    expect(cell(rows, "s-boom", "2026-12-01").ot).toBe("approved")
    expect(cell(rows, "s-boom", "2026-12-02").ot).toBe("pending")
    expect(cell(rows, "s-boom", "2026-12-03").ot).toBe("none")
    expect(rows[0].daysOt).toBe(1)
  })

  it("OT ของคนอื่นไม่หลุดมาติดช่องเรา", () => {
    const rows = buildAttendanceGrid({
      ...base,
      people: [BOOM, LAMDUAN],
      openDays: ["2026-12-01"],
      attendance: [
        { workDate: "2026-12-01", staffId: "s-boom", therapistId: null },
        { workDate: "2026-12-01", staffId: "s-lam", therapistId: null },
      ],
      overtime: [{ workDate: "2026-12-01", staffId: "s-boom", status: "approved" }],
    })
    expect(cell(rows, "s-boom", "2026-12-01").ot).toBe("approved")
    expect(cell(rows, "s-lam", "2026-12-01").ot).toBe("none")
  })

  it("จำนวนวันขาดต้องเท่ากับที่หน้าทีมงานนับ (กติกาเดียวกัน ไฟล์เดียวกัน)", () => {
    const openDays = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]
    const attendance = [
      { workDate: "2026-12-01", staffId: "s-lam", therapistId: null },
      { workDate: "2026-12-05", staffId: "s-lam", therapistId: null },
    ]
    const plans = [
      { workDate: "2026-12-02", staffId: "s-lam", therapistId: null, plan: "off" },
    ]
    const rows = buildAttendanceGrid({ ...base, people: [LAMDUAN], openDays, attendance, plans })

    const forTeamPage: AttendanceInput[] = attendance.map((a) => ({
      personId: a.staffId!,
      workDate: a.workDate,
      checkedInAt: `${a.workDate}T02:00:00Z`,
      checkedOutAt: null,
      estimated: false,
    }))
    const summary = summarizeWorkdays({
      people: [{ id: "s-lam", name: "ป้าลำดวน" }],
      attendance: forTeamPage,
      sales: [],
      openDays,
      plannedOffDays: { "s-lam": ["2026-12-02"] },
    })
    expect(rows[0].daysAbsent).toBe(summary[0].daysAbsent)
    expect(rows[0].daysAbsent).toBe(2)
    expect(rows[0].daysWorked).toBe(summary[0].daysWorked)
  })
})
