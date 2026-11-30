/**
 * ตรรกะ OT ฝั่งหน้าจอ — สถานะ เงื่อนไขการแจ้ง และการรวมรายคน
 *
 * ⚠️ ที่นี่ไม่มีสูตรเงินแม้แต่บรรทัดเดียว — ค่า OT ต่อวันคิดใน SQL ที่เดียว
 * (ฟังก์ชัน ot_amount + trigger ที่เติมเรตจาก settings ดู migration 20261201100000)
 * ฝั่งนี้บวกเฉพาะ "ยอดที่ view คิดมาแล้ว" เท่านั้น ห้ามคูณชั่วโมงกับเรตเอง
 * ดู docs/superpowers/specs/2026-11-30-overtime-design.md
 */

import { canEditExpenseOn } from "./accounting-window"

export type OtStatus = "pending" | "approved" | "rejected"

/** แถวจาก view v_overtime เท่าที่หน้าจอใช้ (numeric จาก Supabase มาเป็นสตริง) */
export type OtRow = {
  id: string
  staff_id: string
  staff_name: string | null
  work_date: string
  status: string
  amount: number
}

/**
 * วันแรกที่ระบบ OT เริ่มนับ (เจ้าของร้านสั่ง 1 ธ.ค. 2569)
 *
 * ตัวกันจริงคือ check constraint `overtime_requests_start_date` ในฐานข้อมูล
 * ค่าที่นี่มีไว้บอกเหตุผลเป็นภาษาคนก่อนกด ไม่ใช่แหล่งความจริง — แก้ที่ DB ต้องแก้ที่นี่ด้วย
 */
export const OT_START_DATE = "2026-12-01"

const STATUS_LABEL: Record<string, string> = {
  pending: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
}

/** ป้ายสถานะภาษาไทย — สถานะแปลกหน้าคืนค่าดิบ ไม่ใช่ค่าว่าง */
export function otStatusLabel(status: string): string {
  return STATUS_LABEL[status] ?? (status || "ไม่ทราบสถานะ")
}

/**
 * เหตุผลที่แจ้ง OT ของวันนี้ไม่ได้ (null = แจ้งได้)
 *
 * เป็นชั้นบนหน้าจอให้คนกดรู้ก่อน — ตัวกันจริงคือ trigger + constraint + RLS ในฐานข้อมูล
 * ซึ่งทำงานกับทุกทางที่เขียนลงตาราง ไม่ใช่แค่หน้านี้
 *
 * ลำดับการตรวจมีความหมาย: เรื่องที่ตรงกับสิ่งที่คนเพิ่งทำต้องขึ้นก่อน
 */
export function canFileOvertime({
  checkedInAsStaff,
  existing,
  workDate,
  today,
}: {
  /** วันนั้นมีแถวเข้างาน "ฝั่งพนักงาน" ของคนนี้ไหม (วันที่ลงเป็นหมอ = false) */
  checkedInAsStaff: boolean
  /** มีใบ OT ของคนนี้วันนั้นอยู่แล้วไหม */
  existing: boolean
  workDate: string
  today: string
}): string | null {
  if (workDate > today) return "แจ้ง OT ล่วงหน้าไม่ได้"
  if (workDate < OT_START_DATE) return "ระบบ OT เริ่มนับ 1 ธ.ค. 2569"
  if (!checkedInAsStaff) return "ต้องลงเข้างานเป็นพนักงานก่อน"
  if (existing) return "วันนี้แจ้ง OT ไว้แล้ว"
  // เงินของเดือนที่ปิดงบไปแล้วต้องไม่ขยับ — ใช้หน้าต่างเดียวกับรายจ่าย
  if (!canEditExpenseOn(workDate, today)) return "เดือนนั้นปิดงบแล้ว"
  return null
}

/**
 * รวม OT รายคนจากแถวที่ view ส่งมา — เรียงยอดมากก่อน
 *
 * ผู้เรียกต้องกรองสถานะมาก่อน (ปกติคือ approved) ที่นี่ไม่ตัดสินว่าใบไหนนับ
 * เพราะหน้าสรุปกับหน้ารออนุมัติใช้ฟังก์ชันเดียวกันแต่ส่งคนละชุด
 */
export function otMonthSummary(
  rows: OtRow[]
): { staffId: string; name: string; days: number; total: number }[] {
  const byStaff = new Map<string, { staffId: string; name: string; days: number; total: number }>()
  for (const r of rows) {
    const cur = byStaff.get(r.staff_id) ?? {
      staffId: r.staff_id,
      name: r.staff_name?.trim() || "(ไม่ทราบชื่อ)",
      days: 0,
      total: 0,
    }
    cur.days += 1
    // Number() สำคัญ: Supabase ส่ง numeric มาเป็นสตริง บวกตรง ๆ จะได้การต่อสตริง
    cur.total += Number(r.amount ?? 0)
    byStaff.set(r.staff_id, cur)
  }
  return [...byStaff.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "th"))
}

/**
 * แปลง error จากฐานข้อมูลเป็นข้อความที่หน้าร้านอ่านรู้เรื่อง
 *
 * ข้อความจาก trigger เป็นภาษาไทยอยู่แล้วจึงส่งต่อตรง ๆ แต่การชน constraint
 * ให้ข้อความอังกฤษดิบของ Postgres ซึ่งหน้าจอเอาไปโชว์ทั้งก้อน
 * (เกิดจริงได้เมื่อสองเครื่องกด "+ แจ้ง OT" ของคนเดียววันเดียวพร้อมกัน —
 *  ปุ่ม busy กันได้แค่ในเครื่องตัวเอง)
 */
export function fileOvertimeError(code: string | undefined, message: string): string {
  if (code === "23505") return "วันนี้แจ้ง OT ไว้แล้ว"
  if (code === "23514") return "แจ้ง OT ของวันนั้นไม่ได้ — ระบบ OT เริ่มนับ 1 ธ.ค. 2569"
  return message || "แจ้ง OT ไม่สำเร็จ"
}
