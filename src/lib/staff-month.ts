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

/**
 * รูปแบบคีย์เดือนที่ยอมรับได้ = "YYYY-MM-01" โดย MM ต้องเป็น 01-12
 *
 * `\d{2}` เฉย ๆ ยอมรับ 13-99 ซึ่งทำให้ชื่อเดือนบนหน้าจอขึ้น "เดือน undefined"
 * (THAI_MONTHS[12] ไม่มีค่า) จึงต้องจำกัดช่วงจริง
 */
export function isMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-01$/.test(value)
}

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

/** คู่ตัวตนของคนที่เป็นได้ทั้งพนักงานและหมอ */
export type IdentityLink = { staffId: string; therapistId: string }

/**
 * เหตุผลที่ฝั่งนี้ถูกล็อกบนหน้าเช็คอิน (null = กดได้ตามปกติ)
 *
 * เป็นแค่ชั้นบนหน้าจอให้ผู้ใช้เห็นก่อนกด — ตัวกันจริงคือ trigger
 * attendance_one_role ในฐานข้อมูล (migration 20261130110000) ซึ่งทำงานกับทุกทาง
 * ที่เขียนลงตาราง ไม่ใช่แค่หน้านี้
 *
 * ไม่ล็อกฝั่งที่ตัวเขาเองเช็คอินอยู่ ไม่งั้นจะกด "ยกเลิก" ไม่ได้
 *
 * ⚠️ ข้อความต้องบอกวิธีปลดล็อกด้วย ไม่ใช่บอกแค่ว่าล็อกอยู่ (ของจริง 3 ธ.ค. 2569:
 * พี่บูมลงเป็นพนักงานตอนเช้า บ่ายจะสลับไปยืนหมอ ที่ร้านกด "ออกงาน" แล้วยังสลับไม่ได้
 * ถามกันในไลน์อยู่หลายนาที) · "ออกงาน" แค่ประทับเวลาเลิกงาน แถวเข้างานยังอยู่
 * วันนั้นจึงยังเป็นของบทบาทเดิม — ต้อง "ยกเลิก" ถึงจะลบแถวและปลดล็อก
 */
export function lockedReason({
  kind,
  personId,
  links,
  checkedInTherapistIds,
  checkedInStaffIds,
}: {
  kind: "therapist" | "staff"
  personId: string
  links: IdentityLink[]
  checkedInTherapistIds: string[]
  checkedInStaffIds: string[]
}): string | null {
  const link = links.find((l) => (kind === "staff" ? l.staffId : l.therapistId) === personId)
  if (!link) return null

  if (kind === "staff") {
    if (checkedInStaffIds.includes(link.staffId)) return null
    return checkedInTherapistIds.includes(link.therapistId)
      ? 'วันนี้ลงเป็นหมอแล้ว · จะสลับต้องกด "ยกเลิก" ที่แถวฝั่งหมอก่อน ("ออกงาน" ไม่ปลดล็อก)'
      : null
  }
  if (checkedInTherapistIds.includes(link.therapistId)) return null
  return checkedInStaffIds.includes(link.staffId)
    ? 'วันนี้ลงเป็นพนักงานต้อนรับแล้ว · จะสลับต้องกด "ยกเลิก" ที่แถวฝั่งพนักงานก่อน ("ออกงาน" ไม่ปลดล็อก)'
    : null
}

/**
 * เดือนนี้เป็น "เดือนแรกที่เริ่มงาน" ไหม และนับได้กี่วัน (null = ไม่ใช่เดือนแรก)
 *
 * ⚠️ ไม่ใช่สูตรเงิน — คืนแค่ "จำนวนวัน" ไว้เขียนป้ายอธิบายบนหน้าจอ
 * ยอดเงินจริงมาจาก `v_staff_month.month_base_salary` ที่ฐานข้อมูลคิดมาแล้ว
 * (migration 20261205140000) ฝั่งนี้ห้ามคูณหารเงินเอง
 */
export function firstMonthDays(
  monthKey: string,
  startedOn: string | null | undefined
): { days: number; daysInMonth: number } | null {
  if (!startedOn || !isMonthKey(monthKey)) return null
  if (startedOn.slice(0, 7) !== monthKey.slice(0, 7)) return null
  const [y, m] = monthKey.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const startDay = Number(startedOn.slice(8, 10))
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > daysInMonth) return null
  return { days: daysInMonth - startDay + 1, daysInMonth }
}
