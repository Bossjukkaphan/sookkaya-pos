import { formatThaiDate } from "./datetime"

/**
 * ตรรกะของฟอร์มเพิ่มคนเข้าทีม — ตรวจค่าที่กรอก คิดวันพ้นทดลองงาน และข้อความแจ้งไลน์
 *
 * ทำไมต้องแยกไฟล์: ทั้งหมดนี้เป็นฟังก์ชันล้วน ไม่แตะฐานข้อมูล จึงเทสต์ได้จริงโดยไม่ต้อง
 * ยิง Supabase · ตัว server action เหลือหน้าที่แค่เขียนลงตารางตามผลที่ได้จากที่นี่
 *
 * ⚠️ ไม่มีสูตรเงินอยู่ในไฟล์นี้ เงินเดือน/การหักคิดใน SQL ที่เดียวเหมือนเดิม
 * (staff_month_net_salary) ที่นี่แค่รับเลขเงินเดือนตั้งต้นไปเก็บ
 */

/** 119 วัน — ต้องตรงกับ setting probation_days ฝั่งฐานข้อมูล */
export const PROBATION_DAYS = 119

export type StaffKind = "therapist" | "staff" | "both"

export type StaffFormInput = {
  id?: string
  kind?: string
  name?: string
  role?: string
  roleCustom?: string
  startedOn?: string
  confirmedOn?: string
  baseSalary?: string
  status?: string
  isPartTime?: boolean
  sharesPackagePool?: boolean
}

export type StaffFormValue = {
  id: string | null
  kind: StaffKind
  name: string
  /** ว่างได้เฉพาะหมอนวดล้วน ซึ่งไม่มีแถวใน staff_members */
  role: string
  startedOn: string
  confirmedOn: string | null
  /** null = ไม่ได้กรอกมา (ผู้จัดการแก้เงินเดือนไม่ได้ ช่องจึงถูกล็อก) */
  baseSalary: number | null
  isActive: boolean
  isPartTime: boolean
  sharesPackagePool: boolean
}

export type ParseResult =
  | { ok: true; value: StaffFormValue }
  | { ok: false; error: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** วันที่ ISO ที่มีอยู่จริงบนปฏิทิน — กัน 2026-02-31 ที่ Date() ดันรับแล้วเลื่อนเป็น 3 มี.ค. */
export function isRealIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/** บวกวันแบบ UTC ล้วน — ไม่ใช้ setDate เพราะเขตเวลาเครื่องทำวันเพี้ยนได้ */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * วันแรกที่พ้นทดลองงาน — ต้องให้ผลเดียวกับ staff_probation_until() ในฐานข้อมูล
 *
 * null = ไม่อยู่ในช่วงทดลองงาน (บรรจุแล้ว หรือไม่รู้วันเริ่มงาน)
 * กรอกวันบรรจุมาเมื่อไร ค่านั้นชนะการคำนวณเสมอ เพราะบางคนบรรจุก่อนหรือหลังครบ 119 วัน
 */
export function probationUntil(
  startedOn: string | null | undefined,
  confirmedOn?: string | null
): string | null {
  if (confirmedOn && isRealIsoDate(confirmedOn)) return confirmedOn
  if (!startedOn || !isRealIsoDate(startedOn)) return null
  return addDays(startedOn, PROBATION_DAYS)
}

/** ยังทดลองงานอยู่ไหม ณ วันที่กำหนด */
export function isOnProbation(
  startedOn: string | null | undefined,
  confirmedOn: string | null | undefined,
  onDate: string
): boolean {
  const until = probationUntil(startedOn, confirmedOn)
  return until !== null && onDate < until
}

/**
 * ตรวจค่าที่กรอกจากฟอร์ม
 *
 * `today` ส่งเข้ามาแทนการอ่านนาฬิกาเอง เทสต์จะได้ตรึงวันได้
 * `canEditSalary` = เป็นเจ้าของร้าน (นโยบาย staff_pay_update เป็น admin เท่านั้น)
 */
export function parseStaffForm(
  input: StaffFormInput,
  today: string,
  canEditSalary: boolean
): ParseResult {
  const kindRaw = (input.kind ?? "").trim()
  if (!["therapist", "staff", "both"].includes(kindRaw)) {
    return { ok: false, error: "กรุณาเลือกบทบาท" }
  }
  const kind = kindRaw as StaffKind

  const name = (input.name ?? "").trim()
  if (!name) return { ok: false, error: "กรุณากรอกชื่อ" }

  // ตำแหน่งใช้เฉพาะคนที่มีแถวใน staff_members — หมอนวดล้วนไม่มี
  let role = ""
  if (kind !== "therapist") {
    role = ((input.role ?? "").trim() || (input.roleCustom ?? "").trim()).trim()
    if (!role) return { ok: false, error: "กรุณาระบุตำแหน่ง" }
  }

  const startedOn = (input.startedOn ?? "").trim()
  if (!startedOn) return { ok: false, error: "กรุณากรอกวันเริ่มงาน" }
  if (!isRealIsoDate(startedOn)) return { ok: false, error: "วันเริ่มงานไม่ถูกต้อง" }
  // ร้านเปิดปี 2569 — วันก่อนหน้านั้นคือพิมพ์ปีผิด (เช่น 2026 เป็น 2016)
  if (startedOn < "2025-01-01") {
    return { ok: false, error: "วันเริ่มงานเก่าเกินไป ตรวจปีที่กรอกอีกครั้ง" }
  }
  // นัดคนเข้างานล่วงหน้าได้ แต่เกิน 90 วันคือกรอกผิดแน่
  if (startedOn > addDays(today, 90)) {
    return { ok: false, error: "วันเริ่มงานล่วงหน้าเกิน 90 วัน ตรวจอีกครั้ง" }
  }

  const confirmedRaw = (input.confirmedOn ?? "").trim()
  let confirmedOn: string | null = null
  if (confirmedRaw) {
    if (!isRealIsoDate(confirmedRaw)) {
      return { ok: false, error: "วันบรรจุไม่ถูกต้อง" }
    }
    if (confirmedRaw < startedOn) {
      return { ok: false, error: "วันบรรจุต้องไม่ก่อนวันเริ่มงาน" }
    }
    confirmedOn = confirmedRaw
  }

  const status = (input.status ?? "active").trim()
  if (!["active", "resigned"].includes(status)) {
    return { ok: false, error: "สถานะไม่ถูกต้อง" }
  }

  // ⚠️ ช่องว่างห้ามกลายเป็น 0 — Number("") = 0 แล้วจะเขียนทับเงินเดือนจริงเป็นศูนย์
  // (บทเรียนเดียวกับการ์ดเงินเดือนหน้า /team) · 0 ที่พิมพ์เองยังบันทึกได้ตามปกติ
  let baseSalary: number | null = null
  const salaryRaw = (input.baseSalary ?? "").trim()
  if (kind !== "therapist" && canEditSalary && salaryRaw !== "") {
    const n = Number(salaryRaw)
    if (!Number.isFinite(n) || n < 0) {
      return { ok: false, error: "เงินเดือนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" }
    }
    baseSalary = n
  }

  return {
    ok: true,
    value: {
      id: (input.id ?? "").trim() || null,
      kind,
      name,
      role,
      startedOn,
      confirmedOn,
      baseSalary,
      isActive: status === "active",
      isPartTime: Boolean(input.isPartTime),
      sharesPackagePool: Boolean(input.sharesPackagePool),
    },
  }
}

const KIND_LABEL: Record<StaffKind, string> = {
  therapist: "หมอนวด",
  staff: "พนักงาน",
  both: "หมอนวด + พนักงาน",
}

/**
 * ข้อความแจ้งเจ้าของร้านทางไลน์เมื่อมีคนใหม่
 *
 * ⚠️ ห้ามใส่ตัวเลขเงินเดือนเด็ดขาด — รายชื่อผู้รับไลน์มีพนักงานอยู่ด้วย
 * บอกได้แค่ว่า "ยังไม่ได้ตั้งเงินเดือน" เพื่อให้เจ้าของร้านรู้ว่าต้องไปใส่
 */
export function staffAddedLineMessage(value: {
  name: string
  kind: StaffKind
  role: string
  startedOn: string
  confirmedOn: string | null
  hasSalary: boolean
  savedBy: string
}): string {
  const until = probationUntil(value.startedOn, value.confirmedOn)
  const lines = [
    "👤 เพิ่มคนเข้าทีมใหม่",
    `ชื่อ: ${value.name}`,
    `บทบาท: ${KIND_LABEL[value.kind]}${value.role ? ` · ${value.role}` : ""}`,
    `เริ่มงาน: ${formatThaiDate(value.startedOn)}`,
  ]
  if (value.confirmedOn) {
    lines.push(`บรรจุแล้ว: ${formatThaiDate(value.confirmedOn)}`)
  } else if (until) {
    lines.push(`พ้นทดลองงาน: ${formatThaiDate(until)}`)
  }
  if (value.kind !== "therapist" && !value.hasSalary) {
    lines.push("⚠️ ยังไม่ได้ตั้งเงินเดือน — ใส่ได้ที่หน้าตั้งค่า")
  }
  lines.push(`บันทึกโดย: ${value.savedBy}`)
  return lines.join("\n")
}

/** คนที่ข้อมูลยังไม่ครบ — เอาไปขึ้นแถบเตือนในหน้าตั้งค่าให้ไล่เก็บ */
export function incompleteStaff<
  T extends { name: string; is_active: boolean; started_on?: string | null },
>(rows: T[], paidIds: Set<string>, idOf: (row: T) => string): {
  missingStartedOn: T[]
  missingSalary: T[]
} {
  const active = rows.filter((r) => r.is_active)
  return {
    missingStartedOn: active.filter((r) => !r.started_on),
    missingSalary: active.filter((r) => !paidIds.has(idOf(r))),
  }
}
