import { DEFAULT_CARD_FEE_PCT } from "@/lib/constants"

/**
 * อ่านอัตราค่าธรรมเนียมบัตรเครดิตจากค่าใน settings — ใช้ "ขึ้นป้ายบนหน้าจอ" เท่านั้น
 *
 * ⚠️ ห้ามเอาไปคูณเงิน เงินค่าธรรมเนียมคิดใน view v_card_fee_daily ที่เดียว
 * (กติกาเดิมของโปรเจกต์: สูตรเงินอยู่ใน SQL ไม่ใช่ TS)
 *
 * กติกาการตีความต้องตรงกับ view เป๊ะ ไม่งั้นหน้าจอจะบอก 2% แต่ตัวเลขคิดที่อัตราอื่น:
 *   · ตัวเลขล้วน (มีจุดทศนิยมได้) → ใช้ค่านั้น
 *   · อย่างอื่นทั้งหมด (ว่าง · null · ข้อความ · ติดลบ) → ตกไปที่ค่าตั้งต้น 2
 *     ไม่ใช่ 0 เพราะ 0 แปลว่า "ไม่มีค่าธรรมเนียม" ซึ่งเป็นการโกหกเงียบ ๆ
 */
export function parseCardFeePct(raw: string | null | undefined): number {
  if (raw == null) return DEFAULT_CARD_FEE_PCT
  const text = raw.trim()
  // regex ชุดเดียวกับใน v_card_fee_daily — แก้ที่นี่ต้องแก้ใน migration ด้วย
  if (!/^\d+(\.\d+)?$/.test(text)) return DEFAULT_CARD_FEE_PCT
  const pct = Number(text)
  if (!Number.isFinite(pct)) return DEFAULT_CARD_FEE_PCT
  return pct
}

/** ป้ายอัตราบนหัวบรรทัด เช่น "2%" · "2.5%" — ตัดศูนย์ท้ายทศนิยมออกให้อ่านง่าย */
export function cardFeeLabel(raw: string | null | undefined): string {
  return `${Number(parseCardFeePct(raw).toFixed(2))}%`
}
