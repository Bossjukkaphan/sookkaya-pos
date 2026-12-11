/**
 * "ที่นั่ง" ในบิลหนึ่งใบ — แยก "คนจ่าย" ออกจาก "คนที่มานวดจริง"
 *
 * ปัญหาที่แก้ (ตรวจ 10/12/2569): คู่/ครอบครัวที่มาด้วยกันถูกลงชื่อลูกค้าคนเดียวซ้ำหลายแถว
 * 30 วันล่าสุด 205 จาก 653 รายการ (31%) ที่ชื่อลูกค้าซ้ำกันในวันเดียว จำนวนลูกค้าของร้าน
 * จึงต่ำกว่าหัวคนจริงเสมอ (10/12/2569: 27 รายการ · ลูกค้าไม่ซ้ำ 19 · หัวคนจริง 26)
 *
 * กติกา: ที่นั่ง 1 = เจ้าของบิล (คนจ่าย/คนโทรจอง) · 2 ขึ้นไป = คนที่มาด้วยของใบเดียวกัน
 * คนที่มาด้วย "ไม่ต้องมีชื่อหรือเบอร์ และไม่สร้างระเบียนลูกค้าใหม่" (เจ้าของร้านสั่ง
 * 11/12/2569 — ลูกค้าที่มาเป็นกลุ่มไม่สะดวกให้ชื่อทุกคน แต่ร้านต้องนับหัวคนได้ถูก)
 *
 * เงินไม่เกี่ยวกับที่นั่งเลย: ทุกแถวยังผูก customer_id ของคนจ่ายเหมือนเดิม เครดิต แต้ม
 * ค่ามือ และ view ที่นับตามลูกค้า (v_customer_ltv/v_customer_issues/v_promo_roi) ไม่ขยับ
 */
export const OWNER_SEAT = 1

/** เพดานที่นั่งต่อหนึ่งใบ — ใหญ่กว่าจำนวนเตียงทั้งร้าน ไม่มีกลุ่มจริงเกินนี้ */
export const MAX_SEAT = 20

/** ข้อมูลเก่า (ก่อน 11/12/2569) ไม่มีที่นั่ง = ถือเป็นเจ้าของบิล เหมือนพฤติกรรมเดิมเป๊ะ */
export function normalizeSeat(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n) || n <= OWNER_SEAT) return OWNER_SEAT
  return Math.min(Math.floor(n), MAX_SEAT)
}

/** ป้ายบนการ์ดคิว/ใบเสร็จ — เจ้าของบิลไม่ต้องมีป้าย (ไม่รกจอ) */
export function seatLabel(value: unknown): string {
  const seat = normalizeSeat(value)
  return seat === OWNER_SEAT ? "" : `คนที่ ${seat}`
}

/** แถวขายเท่าที่ต้องใช้นับหัวคน */
export type HeadRow = {
  id: string
  customer_id?: string | null
  guest_seat?: number | null
  /** บิลกลุ่ม (มาด้วยกัน) — ขอบเขตของ "คนที่มาด้วยคนที่ N" */
  group_id?: string | null
  /** บิลชุด (คนเดิมหลายคอร์สจ่ายรวม) — ใช้เป็นขอบเขตเมื่อไม่มีกลุ่ม */
  bill_id?: string | null
}

/**
 * กุญแจ "หนึ่งหัวคน" ของแถวขายหนึ่งแถว
 *
 * เจ้าของบิลผูกตามตัวลูกค้า — คนเดิมมาสองรอบในวันเดียวยังเป็นหัวเดียว (ถูกแล้ว)
 * คนที่มาด้วยไม่มีตัวตนในระบบ จึงผูกกับ "ใบที่มาด้วยกัน + เลขที่นั่ง" แทน —
 * คนจ่ายคนเดิมพาเพื่อนคนละคนมาเช้า-เย็นจึงนับเป็นสองหัว ไม่ถูกยุบเป็นหัวเดียว
 */
export function headKey(row: HeadRow): string {
  const seat = normalizeSeat(row.guest_seat)
  // ลูกค้าที่ไม่ผูกระเบียน (walk-in ไม่ขอชื่อ/ข้อมูล import เก่า): เกาะใบจ่ายเงินก่อน
  // ไม่งั้นคนเดียวที่ทำสองคอร์สในบิลชุดใบเดียวกันจะกลายเป็นสองหัว
  if (seat === OWNER_SEAT)
    return `c:${row.customer_id ?? `row:${row.bill_id ?? row.id}`}`
  return `g:${row.group_id ?? row.bill_id ?? row.id}:${seat}`
}

/** หัวคนจริงของชุดแถวที่ส่งมา (ปกติคือหนึ่งวัน) */
export function countHeads(rows: HeadRow[]): number {
  return new Set(rows.map(headKey)).size
}

/**
 * เรียงที่นั่งให้คนในกลุ่ม — อ่านจากช่อง "ต่อเวลา" (sequential) ที่ฟอร์มกลุ่มมีอยู่แล้ว
 * ไม่ต่อเวลา = คนใหม่ (ที่นั่งถัดไป) · ต่อเวลา = ลูกค้าคนเดิมทำคอร์สต่อ (ที่นั่งเดิม)
 * พนักงานจึงไม่ต้องกรอกอะไรเพิ่มเลย
 */
export function seatsForGroup(people: { sequential?: boolean | null }[]): number[] {
  let seat = OWNER_SEAT - 1
  return people.map((person, i) => {
    if (i === 0 || !person.sequential) seat += 1
    return Math.min(seat, MAX_SEAT)
  })
}

/**
 * จำนวน "คน" ของกลุ่มหนึ่งกลุ่ม (ใช้บนป้ายการ์ดคิวและหัวจอเก็บเงินทั้งกลุ่ม)
 *
 * นับการ์ดตรงๆ ไม่ได้: กลุ่ม 2 คนที่คนละ 2 คอร์ส = 4 การ์ด แต่มากัน 2 คน
 * (ป้ายเดิมเขียน "กลุ่ม 4 คน" ซึ่งผิด — เจอตอนตรวจรอบ 11/12/2569)
 *
 * การ์ดที่ยังไม่มีที่นั่งเลยทั้งกลุ่ม (คิวก่อน 11/12/2569 · จองไลน์ที่ค้างอยู่ก่อนแก้)
 * ตอบด้วยจำนวนการ์ดเหมือนเดิม — เดาไม่ได้ว่าใบไหนคนเดียวกัน และการเดาต่ำกว่าจริง
 * (ตอบ 1 คนเพราะชื่อลูกค้าเดียวกัน) อ่านผิดกว่าเดิม
 */
export function groupHeadCount(rows: HeadRow[]): number {
  if (rows.length === 0) return 0
  const anySeatKnown = rows.some((row) => row.guest_seat != null)
  return anySeatKnown ? countHeads(rows) : rows.length
}

/**
 * ตัวเลือกที่นั่งในช่อง "ใครมานวด" — 1..6 พอสำหรับกลุ่มเกือบทั้งหมด
 * แต่ต้องครอบที่นั่งปัจจุบันเสมอ ไม่งั้นการ์ดที่ที่นั่ง 7+ (กลุ่มใหญ่/คีย์การ์ดเดี่ยวหลายใบ)
 * จะเปิดช่องมาแล้วไม่มีตัวเลือกไหนถูกเลือก แล้วบันทึกกลายเป็นเจ้าของบิลเงียบๆ
 */
export function seatOptions(current: unknown): number[] {
  const seat = normalizeSeat(current)
  const top = Math.max(6, seat)
  return Array.from({ length: top }, (_, i) => i + 1)
}
