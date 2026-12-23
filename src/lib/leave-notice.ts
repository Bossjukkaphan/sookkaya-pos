/**
 * คำเตือน "แจ้งกระชั้น" — เตือนอย่างเดียว ไม่บล็อก (เจ้าของร้านตัดสิน 23 ธ.ค. 69)
 *
 * ประกาศกำหนดให้แจ้งล่วงหน้า ชดเชย 7 วัน · ลากิจ 3 วัน · พักร้อน 14 วัน
 * แต่ประกาศข้ออื่นเขียนว่า "เรื่องด่วนจริงให้บอกทันทีที่รู้" และ
 * "ทุกการลาต้องบันทึกในระบบวันนั้น" — ถ้าบล็อกการลงกระชั้นหรือลงย้อนหลัง
 * เคสฉุกเฉินจะบันทึกไม่ได้แล้วกลายเป็นขาดงานแทน ซึ่งแย่กว่าปัญหาเดิม
 * จึงเตือนให้เห็น ปล่อยให้บันทึกได้ แล้วเจ้าของร้านไปดูย้อนหลังเองว่าใครแจ้งกระชั้นบ่อย
 */

/** จำนวนวันที่ต้องแจ้งล่วงหน้าตามประกาศ — ประเภทที่ไม่อยู่ในนี้ไม่ต้องเตือน */
export const NOTICE_DAYS: Record<string, number> = {
  holiday_comp: 7,
  personal: 3,
  vacation: 14,
}

const LABEL: Record<string, string> = {
  holiday_comp: "วันหยุดชดเชย",
  personal: "ลากิจ",
  vacation: "ลาพักร้อน",
}

/** นับวันระหว่างสองวันที่แบบ UTC ล้วน — ไม่ใช้ setDate ที่เลื่อนตามโซนเวลา */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`)
  const b = Date.parse(`${toIso}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000)
}

/**
 * คืนข้อความเตือนถ้าแจ้งกระชั้นกว่าที่ประกาศกำหนด คืน null ถ้าไม่ต้องเตือน
 *
 * ข้อความสั้นตั้งใจ — เจ้าของร้านสั่งว่าหน้าจอไม่ต้องอธิบายกติกายาว ๆ
 * บอกแค่ว่ากระชั้นไปเท่าไร ไม่ต้องสอนว่ากติกาคืออะไรและทำไม
 */
export function shortNoticeWarning(
  plan: string | null,
  workDate: string,
  today: string
): string | null {
  if (!plan) return null
  const required = NOTICE_DAYS[plan]
  if (required === undefined) return null

  const lead = daysBetween(today, workDate)

  // ลงย้อนหลัง — เกิดกับเคสฉุกเฉินที่เพิ่งมาบันทึกทีหลัง บันทึกได้แต่ให้เห็น
  if (lead < 0) return `บันทึก${LABEL[plan]}ย้อนหลัง ${Math.abs(lead)} วัน`

  if (lead >= required) return null
  return `แจ้งล่วงหน้า ${lead} วัน (${LABEL[plan]}ปกติ ${required} วัน)`
}
