/**
 * ตารางเข้างานจริงรายเดือน — กติกา "วันนั้นของคนนั้นเป็นสถานะอะไร" อยู่ที่นี่ที่เดียว
 *
 * ต่างจากหน้า /shifts ที่เป็น **แผน** (ทำงาน/หยุด/ลา ที่ตั้งไว้ล่วงหน้า) —
 * ไฟล์นี้อ่าน **ของจริง** จากตาราง attendance แล้วเอาแผนมาใช้แค่ตอบว่า
 * "วันที่ไม่มานั้น หยุดตามแผน หรือขาด"
 *
 * ⚠️ ไม่มีสูตรเงินแม้แต่บรรทัดเดียว — OT โชว์เป็นเครื่องหมายว่าวันไหนมี ไม่โชว์ยอดเงิน
 * ยอดเงิน OT คิดใน SQL (ot_amount) และดูได้ที่หน้า /overtime กับ /team/{คน}
 *
 * กติกาขาดงานยืมมาจาก absentDates() ใน hr.ts ซึ่งหน้า /team ใช้อยู่ —
 * สองหน้าต้องบอกเลขขาดงานตรงกันเสมอ
 */

import { absentDates } from "./hr"

export type CellStatus =
  /** ลงเป็นหมอวันนั้น (คนที่ลงได้สองฝั่ง) */
  | "therapist"
  /** มาทำงานตามบทบาทของตัวเอง */
  | "worked"
  /** หยุดตามแผน */
  | "off"
  /** ลาตามแผน */
  | "leave"
  /** วันหยุดชดเชยวันหยุดประเพณี — สิทธิ์ที่เก็บไว้จากวันนักขัตฤกษ์ที่ร้านเปิด */
  | "holiday_comp"
  /** ลากิจ — 3 วันแรกของปีได้ค่าจ้าง เกินนั้นลาได้แต่ไม่ได้ค่าจ้าง */
  | "personal"
  /** ลาป่วย — ไม่มีเพดานวันลา ได้ค่าจ้างไม่เกิน 30 วันทำงาน/ปี */
  | "sick"
  /** ลาพักร้อน — 6 วัน/ปี เมื่อทำงานครบ 1 ปี */
  | "vacation"
  /** ร้านเปิด อยู่ในช่วงที่ยังทำงานอยู่ แต่ไม่มาและไม่ได้วางแผนหยุด */
  | "absent"
  /** ร้านไม่เปิดวันนั้น (ไม่มีบิลเลย) */
  | "closed"
  /** วันที่ยังไม่มาถึง */
  | "future"
  /** ร้านเปิดแต่ไม่มีข้อมูลของคนนี้ (ยังไม่เริ่มงาน / ลาออกไปแล้ว) */
  | "none"

/** สถานะที่แปลว่า "ไม่มา แต่วางแผนไว้แล้ว" — ไม่ใช่ขาดงาน */
const PLANNED_OFF = new Set<CellStatus>([
  "off",
  "leave",
  "holiday_comp",
  "personal",
  "sick",
  "vacation",
])

export type OtMark = "none" | "pending" | "approved"

export type GridPerson = {
  /** คีย์ของแถว — ใช้ staff_members.id ถ้ามี ไม่มีก็ therapists.id */
  id: string
  name: string
  kind: "therapist" | "staff"
  role?: string
  staffId?: string | null
  therapistId?: string | null
}

export type GridCell = {
  date: string
  day: number
  weekday: string
  status: CellStatus
  ot: OtMark
}

export type GridRow = {
  personId: string
  name: string
  kind: "therapist" | "staff"
  role?: string
  cells: GridCell[]
  daysWorked: number
  /** วันที่ลงเป็นหมอ (ย่อยของ daysWorked) */
  daysAsTherapist: number
  daysOt: number
  daysOff: number
  /** เฉพาะวันหยุดชดเชย (ส่วนย่อยของ daysOff) — เอาไว้กระทบกับสิทธิ์ 13 วัน */
  daysHolidayComp: number
  daysAbsent: number
}

export type GridAttendance = { workDate: string; staffId: string | null; therapistId: string | null }
export type GridPlan = GridAttendance & { plan: string }
export type GridOvertime = { workDate: string; staffId: string | null; status: string }

export const WEEKDAY_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"]

/** จำนวนวันของเดือน "YYYY-MM" (สตริงล้วน ไม่พึ่ง timezone เครื่อง) */
export function daysInMonthOf(month: string): number {
  const [y, m] = month.split("-").map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** แถวนี้ (เข้างาน/แผน) เป็นของคนนี้ไหม — คนที่ลงได้สองฝั่งต้องจับทั้งสองทาง */
function belongsTo(person: GridPerson, row: { staffId: string | null; therapistId: string | null }) {
  if (row.staffId && person.staffId && row.staffId === person.staffId) return true
  if (row.therapistId && person.therapistId && row.therapistId === person.therapistId) return true
  return false
}

export function buildAttendanceGrid({
  month,
  today,
  people,
  attendance,
  plans,
  overtime,
  openDays,
}: {
  /** "YYYY-MM" */
  month: string
  /** วันนี้ตามเวลาร้าน "YYYY-MM-DD" */
  today: string
  people: GridPerson[]
  attendance: GridAttendance[]
  plans: GridPlan[]
  overtime: GridOvertime[]
  /** วันที่ร้านเปิด = วันที่มีบิลอย่างน้อยหนึ่งใบ */
  openDays: string[]
}): GridRow[] {
  const days = Array.from({ length: daysInMonthOf(month) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`
    return { date, day: i + 1, weekday: WEEKDAY_TH[new Date(date + "T00:00:00Z").getUTCDay()] }
  })
  const open = new Set(openDays)

  return people.map((person) => {
    const mine = attendance.filter((a) => belongsTo(person, a))
    const workedDates = [...new Set(mine.map((a) => a.workDate))]
    const asTherapist = new Set(mine.filter((a) => a.therapistId).map((a) => a.workDate))

    const myPlans = plans.filter((p) => belongsTo(person, p))
    const planOf = new Map(myPlans.map((p) => [p.workDate, p.plan]))
    const plannedOffDates = myPlans.filter((p) => p.plan !== "work").map((p) => p.workDate)

    const absent = new Set(absentDates({ workedDates, plannedOffDates, openDays }))

    // OT มีเฉพาะฝั่งพนักงาน (หมอไม่มี OT) — จับด้วย staffId เท่านั้น
    const otOf = new Map<string, OtMark>()
    if (person.staffId) {
      for (const o of overtime) {
        if (o.staffId !== person.staffId) continue
        if (o.status === "approved") otOf.set(o.workDate, "approved")
        else if (o.status === "pending" && otOf.get(o.workDate) !== "approved")
          otOf.set(o.workDate, "pending")
      }
    }

    const worked = new Set(workedDates)
    const cells: GridCell[] = days.map((d) => {
      const ot = otOf.get(d.date) ?? "none"
      let status: CellStatus
      if (worked.has(d.date)) status = asTherapist.has(d.date) ? "therapist" : "worked"
      else if (d.date > today) status = "future"
      else {
        const plan = planOf.get(d.date)
        if (plan === "leave") status = "leave"
        else if (plan === "holiday_comp") status = "holiday_comp"
        else if (plan === "personal") status = "personal"
        else if (plan === "sick") status = "sick"
        else if (plan === "vacation") status = "vacation"
        else if (plan === "off") status = "off"
        else if (!open.has(d.date)) status = "closed"
        else if (absent.has(d.date)) status = "absent"
        else status = "none"
      }
      return { ...d, status, ot }
    })

    return {
      personId: person.id,
      name: person.name,
      kind: person.kind,
      role: person.role,
      cells,
      daysWorked: cells.filter((c) => c.status === "worked" || c.status === "therapist").length,
      daysAsTherapist: cells.filter((c) => c.status === "therapist").length,
      daysOt: cells.filter((c) => c.ot === "approved").length,
      daysOff: cells.filter((c) => PLANNED_OFF.has(c.status)).length,
      daysHolidayComp: cells.filter((c) => c.status === "holiday_comp").length,
      daysAbsent: cells.filter((c) => c.status === "absent").length,
    }
  })
}
