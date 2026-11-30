/**
 * ตรรกะเดือน/บทบาทของหน้ารายได้รายคน และการล็อกฝั่งบนหน้าเช็คอิน
 *
 * คำนวณวันด้วยสตริง ISO กับ Date.UTC เท่านั้น ไม่พึ่ง timezone ของเครื่อง
 * (แบบเดียวกับ monthRange/shiftMonth ในหน้า /team)
 *
 * ⚠️ ที่นี่ไม่มีสูตรเงินแม้แต่บรรทัดเดียว — เงินเดือน/ค่ามือ/ยอดรวมคิดใน view
 * v_staff_month ที่เดียว ฝั่งนี้อ่านตัวเลขไปแสดงเท่านั้น
 * ดู docs/superpowers/specs/2026-11-30-staff-pay-privacy-and-dual-role-design.md
 */

/** คืน "YYYY-MM-01" ของเดือนที่วันที่นี้อยู่ */
export function monthKeyOf(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

/** เลื่อนเดือนไปข้างหน้า/ถอยหลัง คืนเป็น "YYYY-MM-01" */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`
}

export type DayRole = "therapist" | "reception" | "off"

/**
 * กางทุกวันของเดือนพร้อมป้ายบทบาท เรียงจากวันที่ 1
 *
 * วันหมอชนะเมื่อมีทั้งสองฝั่ง — เกิดได้เฉพาะกับข้อมูลเก่าก่อนมี trigger
 * วันละหนึ่งบทบาท (ดู migration 20261130110000) ข้อมูลใหม่จะไม่มีวันแบบนี้อีก
 */
export function buildRoleCalendar(
  monthKey: string,
  therapistDates: string[],
  receptionDates: string[]
): { date: string; role: DayRole }[] {
  const [y, m] = monthKey.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const therapist = new Set(therapistDates)
  const reception = new Set(receptionDates)

  return Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${monthKey.slice(0, 8)}${String(i + 1).padStart(2, "0")}`
    const role: DayRole = therapist.has(date)
      ? "therapist"
      : reception.has(date)
        ? "reception"
        : "off"
    return { date, role }
  })
}
