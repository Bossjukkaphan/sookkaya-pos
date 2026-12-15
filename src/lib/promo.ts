/**
 * ทำข้อความโปรโมชั่นที่พนักงานพิมพ์มือให้เป็นคีย์เดียวกัน
 *
 * ต้องให้ผลตรงกับฟังก์ชัน SQL `public.promo_key()` ทุกกรณี — ถ้าสองฝั่งไม่ตรง
 * หน้าตั้งค่าจะแสดงกลุ่มหนึ่งแต่รายงาน ROI จะนับอีกกลุ่ม
 *
 * รหัสจอง Gowabi ยุบเป็นคำเดียว เพราะเลขจองไม่ซ้ำกันเลยสักรายการ
 * ถ้าไม่ยุบจะกลายเป็นโปรโมชั่น 55 ตัวที่ใช้ตัวละ 1 ครั้ง
 */
export function promoKey(text: string | null | undefined): string {
  const key = (text ?? "").toLowerCase().replace(/\s+/g, "")
  return key.startsWith("gowabi") ? "gowabi" : key
}

/**
 * แปลงโปรส่วนลด % เป็นจำนวนเงินบาท คิดถึงสตางค์ ปัดที่ทศนิยม 2 ตำแหน่ง (690 ลด 15% = 103.50)
 * เดิมปัดเป็นบาทเต็ม — เจ้าของร้านสั่งเปลี่ยนเป็นคิดทศนิยมเต็ม 13/10/2569
 * (ช่องส่วนลดทุกฟอร์มต้องตั้ง step="0.01" คู่กันเสมอ ไม่งั้นเบราว์เซอร์บล็อกปุ่มชำระ)
 */
export function promoDiscountBaht(price: number, pct: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(pct)) return 0
  if (price <= 0 || pct <= 0) return 0
  return Math.min(Math.round(price * pct) / 100, price)
}

/** คีย์มาตรฐานของโปร Happy Hours (เทียบด้วย promoKey ของชื่อโปรที่เลือก) */
export const HAPPY_HOUR_KEY = "happyhours"

/**
 * โปร Happy Hour: เลือกเมนูนวด 90 นาที จ่ายราคา 60 นาทีของเมนูเดียวกัน
 * คืนส่วนลดเป็นบาทเต็ม หรือ null ถ้าไม่เข้าเงื่อนไข
 * (ทรีตเมนต์กับนวดคอบ่าไหล่ไม่ร่วมรายการ · เงื่อนไขวัน-เวลาให้พนักงานตัดสิน)
 */
export function happyHourDiscountBaht(
  service: { name: string; price: number },
  services: { name: string; price: number }[]
): number | null {
  const m = service.name.match(/^(.+) 90 นาที$/)
  if (!m) return null
  const base = m[1]
  if (!base.includes("นวด") || base.includes("ทรีตเมนต์")) return null
  if (base.replace(/\s+/g, "") === "นวดคอบ่าไหล่") return null
  const sixty = services.find((s) => s.name === `${base} 60 นาที`)
  if (!sixty) return null
  const discount = Math.round(service.price - sixty.price)
  return discount > 0 ? discount : null
}

/**
 * ข้อความเดียวที่ทั้งจอขายและ server ใช้บอกพนักงาน — แก้ที่นี่ที่เดียว
 */
export const CREDIT_HAPPY_HOUR_ERROR =
  "เครดิตสมาชิกใช้ร่วมกับ Happy Hour ไม่ได้ — เลือกอย่างใดอย่างหนึ่ง: " +
  "ตัดเครดิตในราคาเต็ม หรือ รับเงินสด/โอน/บัตร ในราคา Happy Hour"

/**
 * กติกาเจ้าของร้าน (สั่ง 15/12/2569): บิลที่ตัดเครดิตสมาชิกห้ามมีโปร Happy Hour
 *
 * เหตุผล: แพ็กเกจแถมเครดิตให้ 20% อยู่แล้ว (จ่าย 5,000 ใช้ได้ 6,000) ส่วน Happy Hour
 * มีไว้เติมเตียงว่างช่วงเช้าด้วยลูกค้าที่ไวราคา — ซ้อนสองอย่างแล้วเตียง 90 นาที
 * เหลือกำไรแค่ ~100 ฿ หลังหักค่ามือหมอ (เคสจริง 11 ธ.ค. 2569 บิลคุณดิว 2 ใบ ลดเกินไป 600 ฿)
 *
 * บล็อกเฉพาะ Happy Hour — โปรอื่นและคูปองแลกแต้มยังตัดเครดิตได้เหมือนเดิม
 *
 * คืนข้อความบอกพนักงาน หรือ null ถ้าบิลนี้ผ่าน
 * (ด่านจริงอยู่ฝั่ง server ทั้ง createSale/updateSale และ CHECK ในฐานข้อมูล —
 *  ฝั่งจอเรียกตัวเดียวกันเพื่อบอกก่อนยิง network ไม่ใช่ด่านสุดท้าย)
 */
export function creditHappyHourError(input: {
  promoName: string | null | undefined
  /** ยอดเครดิตที่บิลนี้ตัด (แบ่งชำระ) — ไม่ส่งมาถือว่า 0 */
  creditUsed?: number | null
  /** ช่องทางจ่ายเป็นเครดิตเต็มบิล (Member Credit) ซึ่งยังไม่มีตัวเลขเครดิตตอนตรวจ */
  isMemberCredit?: boolean
}): string | null {
  if (promoKey(input.promoName) !== HAPPY_HOUR_KEY) return null
  const credit = Number(input.creditUsed)
  const usesCredit = input.isMemberCredit === true || (Number.isFinite(credit) && credit > 0)
  return usesCredit ? CREDIT_HAPPY_HOUR_ERROR : null
}
