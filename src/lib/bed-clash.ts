import { MAX_SEAT, OWNER_SEAT, normalizeSeat } from "./guest-seat"
import { bedSegments, bedStartMin, minToTime, overlaps } from "./queue"

/** คอลัมน์ที่ต้อง select มาให้ firstClash — ให้ทุกทางเข้าดึงชุดเดียวกัน */
export const CLASH_COLUMNS =
  "id, customer_name, service_name, duration_min, start_time, started_at, bed_id, bed_id_2"

/** ใบที่ยกเลิก/ถูกปฏิเสธไม่ครองเตียง — ตัวกรองต้องเหมือนกันทุกทางเข้า
 *  (บอร์ดคิวก็กรองชุดนี้ตอนโหลด ฝั่งจอกับฝั่ง server จึงเห็นตรงกัน) */
export const CLASH_STATUS_FILTER = "(cancelled,rejected)"

/** แถวคิวเท่าที่ต้องใช้ตัดสินว่าเตียง/หมอชนกันไหม และประกอบข้อความบอกพนักงาน */
export type ClashRow = {
  id: string
  customer_name: string | null
  service_name: string
  duration_min: number
  start_time: string
  started_at: string | null
  /** เตียงของการ์ด — จำเป็นเฉพาะตอนเช็คเตียง (firstBedClash) ตอนเช็คหมอไม่ได้ใช้ */
  bed_id?: string | null
  /** เตียงช่วงครึ่งหลังของการ์ดที่ย้ายห้องกลางคัน */
  bed_id_2?: string | null
}

/**
 * ใบแรกที่ครองทรัพยากรเดียวกัน (เตียง/หมอ) คร่อมช่วงเวลานี้ — ไม่พบคืน null
 *
 * กติกาเดียวที่ทุกทางเข้าต้องใช้ร่วมกัน: หน้าคิว (createQueueEntry/updateQueueEntry/
 * moveQueueEntry/movePaidCard) และหน้าเก็บเงิน (createSale) เคยมีแค่ฝั่งคิวที่ตรวจ
 * ทำให้เตียงที่พนักงานเลือกตอนกดเก็บเงินจองซ้อนได้เงียบๆ (เจอจริง 9/8/2569 เก้าอี้ 3)
 *
 * เวลาอิงการใช้จริง: ใบที่เริ่มนวดแล้วยึดเวลาเริ่มจริง (มาสายเตียงติดนานขึ้น)
 * ใบที่ยังไม่เริ่มยึดเวลาจอง · ชนขอบพอดี (จบ 11:00 เริ่ม 11:00) ไม่นับชน
 */
export function firstClash(
  rows: ClashRow[],
  startMin: number,
  durationMin: number,
  excludeIds: string[]
): ClashRow | null {
  return (
    rows.find(
      (e) =>
        !excludeIds.includes(e.id) &&
        overlaps(bedStartMin(e), e.duration_min, startMin, durationMin)
    ) ?? null
  )
}

/**
 * ใบแรกที่ครอง **ห้องนี้** คร่อมช่วงเวลานี้ — ไม่พบคืน null
 *
 * ต่างจาก firstClash ตรงที่รับ bedId เข้ามาเอง เพราะการ์ดหนึ่งใบครองได้สองห้องคนละช่วง
 * ผู้เรียกจึงกรองแถวด้วย .eq("bed_id", x) มาก่อนไม่ได้อีกแล้ว — การ์ดที่ใช้ห้องนี้เป็น
 * ห้องที่สองจะหลุดตัวกรองไปทั้งที่ครองห้องอยู่จริง
 *
 * firstClash เดิมยังใช้กับ "หมอ" ต่อไป หมอไม่มีเรื่องแบ่งครึ่งห้อง จึงไม่ต้องแก้
 */
export function firstBedClash(
  rows: ClashRow[],
  bedId: string,
  startMin: number,
  durationMin: number,
  excludeIds: string[]
): ClashRow | null {
  return (
    rows.find(
      (e) =>
        !excludeIds.includes(e.id) &&
        bedSegments({
          bed_id: e.bed_id ?? null,
          bed_id_2: e.bed_id_2,
          start_time: e.start_time,
          duration_min: e.duration_min,
          started_at: e.started_at,
        }).some(
          (seg) =>
            seg.bedId === bedId &&
            overlaps(seg.startMin, seg.durationMin, startMin, durationMin)
        )
    ) ?? null
  )
}

/** ช่วงเวลา+เจ้าของคิวที่ชน — ใช้ประกอบข้อความให้พนักงานรู้ว่าติดใคร */
export function clashLabel(clash: ClashRow): string {
  const s = bedStartMin(clash)
  const who = clash.customer_name ? `คุณ${clash.customer_name}` : clash.service_name
  return `${minToTime(s)}–${minToTime(s + clash.duration_min)} (คิว${who})`
}

/** การ์ดคิวเท่าที่ต้องใช้ตรวจว่าที่นั่งเดียวกันซ้อนเวลากันไหม */
export type SeatClashRow = {
  id: string
  therapist_id: string | null
  start_time: string
  duration_min: number
  started_at?: string | null
  guest_seat?: number | null
  customer_name?: string | null
  service_name?: string
}

/** คอลัมน์ที่ต้อง select ให้ sameSeatOverlap — ให้ทุกทางเข้าดึงชุดเดียวกัน */
export const SEAT_CLASH_COLUMNS =
  "id, customer_name, service_name, duration_min, start_time, started_at, therapist_id, guest_seat"

/**
 * ใบแรกที่ "ลูกค้าคนเดียวกัน ที่นั่งเดียวกัน เวลาทับกัน แต่หมอคนละคน" — ไม่พบคืน null
 *
 * กฎนี้ผิดไม่ได้: คนเดียวนวดสองเตียงพร้อมกันไม่ได้จริงๆ เจอแบบนี้คือลงผิดเสมอ —
 * ไม่ใช่คนเดิม (ต้องเป็นคนที่มาด้วย ที่นั่งถัดไป) หรือคีย์เวลาผิด
 *
 * หมอคนเดียวกันไม่เข้าข่าย — นั่นคือรายการต่อคอร์ส/บิลซ้ำ ซึ่งด่านเตียงกับหน้าจอดูอยู่แล้ว
 */
export function firstSeatClash(
  rows: SeatClashRow[],
  candidate: {
    therapistId: string | null
    startMin: number
    durationMin: number
    seat: number
  },
  excludeIds: string[] = []
): SeatClashRow | null {
  if (!candidate.therapistId) return null
  const seat = normalizeSeat(candidate.seat)
  return (
    rows.find(
      (row) =>
        !excludeIds.includes(row.id) &&
        !!row.therapist_id &&
        row.therapist_id !== candidate.therapistId &&
        normalizeSeat(row.guest_seat) === seat &&
        overlaps(
          bedStartMin({
            start_time: row.start_time,
            started_at: row.started_at ?? null,
          }),
          row.duration_min,
          candidate.startMin,
          candidate.durationMin
        )
    ) ?? null
  )
}

/** ข้อความบอกพนักงานว่าติดอะไรและต้องทำอะไรต่อ — ต้องบอกทางออกเสมอ ไม่ใช่แค่ปฏิเสธ */
export function seatClashMessage(clash: SeatClashRow): string {
  const start = bedStartMin({
    start_time: clash.start_time,
    started_at: clash.started_at ?? null,
  })
  const when = `${minToTime(start)}–${minToTime(start + clash.duration_min)}`
  return (
    `ลูกค้าคนนี้มีคิวกับหมอคนอื่นซ้อนเวลาอยู่แล้ว (${when} ${clash.service_name ?? ""}`.trim() +
    ") — คนเดียวนวดสองเตียงพร้อมกันไม่ได้ · " +
    // ข้อความต้องชี้ชื่อช่องจริงบนจอ ("ใครมานวด") ไม่งั้นพนักงานหาไม่เจอว่าต้องกดที่ไหน
    'ถ้าเป็นคนที่มาด้วยกัน ให้เลือกช่อง "ใครมานวด" เป็น "คนที่ 2" ก่อนบันทึก · ' +
    "ถ้าคีย์เวลาผิด ให้แก้เวลาให้ไม่ทับกัน"
  )
}

/**
 * ที่นั่งที่ "ควรเลือก" ให้การ์ดใบนี้ — ที่นั่งเล็กสุดที่ไม่ขัดกับการ์ดใบอื่นของลูกค้าคนเดียวกัน
 *
 * ใช้กับการ์ดที่ไม่มีที่นั่งติดมา (จองไลน์/การ์ดก่อน 11/12/2569/คีย์การ์ดเดี่ยวทีละใบ):
 * ถ้าปล่อยเป็น "เจ้าของบิล" ทุกใบ ด่าน firstSeatClash จะบล็อกใบที่สองทันทีทั้งที่เป็นคนละคนจริง
 * จอเก็บเงินจึงเลือกที่นั่งว่างให้ล่วงหน้า พนักงานไม่ต้องเดา (แก้ทับได้เสมอ)
 */
export function suggestSeat(
  rows: SeatClashRow[],
  candidate: { therapistId: string | null; startMin: number; durationMin: number },
  excludeIds: string[] = []
): number {
  if (!candidate.therapistId) return OWNER_SEAT
  for (let seat = OWNER_SEAT; seat <= MAX_SEAT; seat++) {
    if (!firstSeatClash(rows, { ...candidate, seat }, excludeIds)) return seat
  }
  return OWNER_SEAT
}
