export const PAYMENT_METHODS = [
  "QR Code",
  "เงินสด",
  "บัตรเครดิต",
  "E-Wallet",
  "Gowabi",
  "KOL",
  "Member Credit",
] as const

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/**
 * ช่องทางเงินจริงที่ลูกค้าจ่ายตรงกับร้าน — ได้แต้ม · แบ่งจ่ายได้ · เติมเงินสมาชิกได้
 * ต่างจาก Gowabi/KOL (เงินผ่านคนกลาง) และ Member Credit (จ่ายไปแล้วตอนเติมเงิน)
 *
 * เคยก๊อปรายชื่อนี้ไว้ 3 ที่ (บรรทัดแบ่งจ่าย · แต้มสะสม · ฟอร์มเติมเงิน) แล้วเพิ่ม
 * ช่องทางใหม่ทีไรก็ลืมบางจุด — รวมมาไว้ที่เดียวแล้ว ห้ามก๊อปกลับไปอีก
 *
 * ลำดับนี้คือลำดับปุ่มบนหน้าจอ และตัวแรกเป็นค่าตั้งต้นของกล่องเก็บเงินค้าง
 * (collect-due-dialog.tsx) — สลับลำดับแล้วพฤติกรรมหน้าจอเปลี่ยนตาม
 *
 * `satisfies` บังคับตอน compile ว่าทุกตัวต้องอยู่ใน PAYMENT_METHODS ด้วย
 */
export const REAL_MONEY_METHODS = [
  "เงินสด",
  "QR Code",
  "บัตรเครดิต",
  "E-Wallet",
] as const satisfies readonly PaymentMethod[]

/** ช่องทางที่ตัดเครดิตสมาชิก — ต้องเลือกลูกค้าและเช็คยอดคงเหลือก่อนบันทึก */
export const MEMBER_CREDIT_METHOD: PaymentMethod = "Member Credit"

/** Gowabi เก็บโค้ดไว้ในช่อง coupon_promo และยอดรับจริงอาจต่างจากราคาปกติ */
export const GOWABI_METHOD: PaymentMethod = "Gowabi"

/**
 * credit = ยอดที่ใช้ได้จริงทั้งหมด (bonus รวมอยู่ในนี้แล้ว ไม่ใช่บวกเพิ่ม)
 * เช่น Silver จ่าย 5,000 ใช้ได้ 6,000 โดย 1,000 คือส่วนที่แถม
 */
export const MEMBER_TIERS = [
  { tier: "Silver", cash: 5000, credit: 6000, bonus: 1000, months: 6 },
  { tier: "Gold", cash: 10000, credit: 12000, bonus: 2000, months: 12 },
  { tier: "Platinum", cash: 20000, credit: 25000, bonus: 5000, months: 12 },
] as const

/** ประกันมือขั้นต่ำต่อวัน (ค่า default — ค่าจริงอ่านจาก settings) */
export const DEFAULT_MIN_COMMISSION = 500

/**
 * ค่ารีเควสหมอ — ราคาเดียวตายตัว ติ๊กแล้วระบบคิดให้เลย ไม่ให้พิมพ์เอง
 * (ตรวจบิลจริงทั้ง 200 ใบที่มีรีเควส = 40 บาททุกใบ · พนักงานขอให้ล็อกกันคีย์ผิด)
 */
export const REQUEST_FEE = 40

/**
 * ค่าห้องสปาส่วนตัว — บริการเสริมผูกกับบริการหลัก ราคาเดียวตายตัว ลูกค้าเป็นคนจ่าย
 * เข้า net_amount (รายได้ร้าน · เข้าแต้ม/ตัดเครดิต/งบอัตโนมัติ)
 * ต่างจาก REQUEST_FEE ที่ร้านจ่ายให้หมอเอง ลูกค้าไม่จ่าย — ห้ามปนกัน
 */
export const PRIVATE_ROOM_FEE = 100

/**
 * ค่าธรรมเนียมบัตรเครดิตที่ธนาคารหักร้าน (%) — ค่าตั้งต้นเท่านั้น
 * ค่าที่ใช้จริงอยู่ใน settings key `credit_card_fee_pct` และสูตรคิดเงินอยู่ใน
 * view v_card_fee_daily ที่เดียว (สูตรเงินห้ามอยู่ใน TS)
 *
 * ใช้เฉพาะช่องทาง 'บัตรเครดิต' — QR Code / เงินสด / E-Wallet ไม่มีค่าธรรมเนียม
 * ถ้าวันหนึ่งช่องทางอื่นมีค่าธรรมเนียมด้วย ต้องแก้ที่ view ไม่ใช่เพิ่มเลขตรงนี้
 */
export const DEFAULT_CARD_FEE_PCT = 2

export function formatBaht(amount: number): string {
  return new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

/** วันแรกที่ระบบเก็บ "ที่นั่ง" ในบิล (เจ้าของร้านสั่งเริ่มใช้วันนี้ ไม่แก้ย้อนหลัง)
 *  ก่อนวันนี้: คู่/กลุ่มที่มาด้วยกันถูกลงชื่อลูกค้าคนเดียว หัวคนจึงเท่ากับ "ลูกค้าไม่ซ้ำ"
 *  หน้าจอที่โชว์หัวคนต้องบอกเองเมื่อดูวันก่อนเส้นนี้ ไม่ให้ใครเอาสองช่วงมาเทียบกันผิดๆ */
export const GUEST_SEAT_SINCE = "2026-12-11"
