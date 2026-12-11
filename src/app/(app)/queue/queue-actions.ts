"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { isBookingChannel, isCustomerSource } from "@/lib/customer-source"
import { formatThaiDate, nowTimeInShopTz, todayInShopTz } from "@/lib/datetime"
import { therapistUnavailableReason, unavailableTherapistIds } from "@/lib/attendance"
import { seatsForGroup } from "@/lib/guest-seat"
import {
  BOARD_END_MIN,
  BOARD_START_MIN,
  bedSegments,
  bedStartMin,
  canMoveCardWindow,
  groupBedClash,
  minToTime,
  overlaps,
  timeToMin,
} from "@/lib/queue"
import {
  CLASH_COLUMNS,
  CLASH_STATUS_FILTER,
  clashLabel,
  firstBedClash,
  firstClash,
} from "@/lib/bed-clash"
import { computeSaleAmounts } from "@/lib/sale-math"
import { GOWABI_METHOD, REQUEST_FEE } from "@/lib/constants"
import { pushLineMessage } from "@/lib/line"
import { pushAssistantMessage } from "@/lib/line-assistant"
import {
  msgShopConfirmed,
  msgShopRejected,
  msgShopStaffCancelled,
} from "@/lib/line-assistant-messages"
import { msgConfirmed, msgRejected, type BookingInfo } from "@/lib/line-messages"

type Result = { ok: true; warning?: string } | { ok: false; error: string }

// paid ตั้งได้ทาง createSale เท่านั้น — หน้าคิวห้ามยิงสถานะนี้ตรงๆ
const STATUSES = ["waiting", "in_service", "cancelled"] as const

/**
 * นโยบายเดียวกับหน้าบันทึกขาย: พิมพ์ชื่อ+เบอร์ใหม่ในฟอร์มคิว → จับคู่ลูกค้าด้วยเบอร์
 * เจอ = ผูกคนเดิม (ประวัติ/แต้มต่อเนื่อง) · ไม่เจอ = สร้างลูกค้าใหม่ให้เลย
 * ไม่ต้องไปสร้างในหน้าข้อมูลลูกค้าก่อนแล้วค่อยกลับมาเพิ่มคิว
 * ไม่มีเบอร์ = ผูกไม่ได้ (เบอร์คือกุญแจกันสร้างคนซ้ำ) — คิวยังสร้างได้ตามปกติ
 */
async function linkOrCreateCustomer(
  supabase: Awaited<ReturnType<typeof createClient>>,
  customerId: string | null,
  name: string | null,
  phone: string | null
): Promise<string | null> {
  if (customerId || !phone) return customerId
  const { data: byPhone } = await supabase
    .from("customers")
    .select("id")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle()
  if (byPhone) return byPhone.id
  if (!name) return null
  const { data: created } = await supabase
    .from("customers")
    .insert({ name, phone })
    .select("id")
    .maybeSingle()
  return created?.id ?? null
}

/** เพิ่มคิวลงวันของบอร์ดที่แสดงอยู่ (จองล่วงหน้าได้) · service_name เอาจาก DB ไม่เชื่อ client */
/**
 * เตียง/ห้อง/เก้าอี้มีจำกัด — คิวสองใบใช้เตียงเดียวกันคร่อมเวลากันไม่ได้
 * เวลาอิงการใช้จริง: ใบที่เริ่มนวดแล้วยึดเวลาเริ่มจริง (มาสายเตียงติดนานขึ้น)
 * ใบที่ยังไม่เริ่มยึดเวลาจอง — คืน null ถ้าว่าง หรือข้อความบอกว่าใครใช้ช่วงไหนอยู่
 */
/** หาคิวใบแรกที่ใช้ **หมอ** คนเดียวกันคร่อมช่วงเวลานี้ในวันเดียวกัน */
async function findTherapistClash(
  supabase: Awaited<ReturnType<typeof createClient>>,
  therapistId: string,
  queueDate: string,
  startMin: number,
  durationMin: number,
  excludeIds: string[]
) {
  const { data } = await supabase
    .from("queue_entries")
    .select(CLASH_COLUMNS)
    .eq("queue_date", queueDate)
    .eq("therapist_id", therapistId)
    .not("status", "in", CLASH_STATUS_FILTER)
  return firstClash(data ?? [], startMin, durationMin, excludeIds)
}

/**
 * หาคิวใบแรกที่ครอง **ห้องนี้** คร่อมช่วงเวลานี้ในวันเดียวกัน
 *
 * กรองด้วย .or เพราะการ์ดที่ใช้ห้องนี้เป็นห้องที่สอง (ย้ายห้องกลางคัน) จะหลุด
 * ตัวกรอง .eq("bed_id", ...) แบบเดิมไปทั้งที่ครองห้องอยู่จริง
 *
 * คืน error message แยกจาก "ไม่ชน" เสมอ — เดิม query พลาด (network/RLS) แล้ว data
 * เป็น undefined จะถูกอ่านว่า "ไม่มีใครชน" เงียบๆ (ตรวจไม่สำเร็จ = ไม่ว่าง ไม่ใช่ว่าง)
 */
async function findBedClash(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bedId: string,
  queueDate: string,
  startMin: number,
  durationMin: number,
  excludeIds: string[]
): Promise<{ clash: ReturnType<typeof firstBedClash>; error: string | null }> {
  const { data, error } = await supabase
    .from("queue_entries")
    .select(CLASH_COLUMNS)
    .eq("queue_date", queueDate)
    .or(`bed_id.eq.${bedId},bed_id_2.eq.${bedId}`)
    .not("status", "in", CLASH_STATUS_FILTER)
  if (error) return { clash: null, error: error.message }
  return { clash: firstBedClash(data ?? [], bedId, startMin, durationMin, excludeIds), error: null }
}

/** เตียงที่พนักงานเลือก (ทั้งสองห้องถ้ามี) ชนกับคิวใบอื่นไหม — ตรวจทีละช่วงตาม
 *  bedSegments เดียวกับที่บอร์ดใช้ตัดสินว่าห้องว่างไหม (ไม่หารครึ่งเวลาเองอีกที่) */
async function bedConflictError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bedId: string | null,
  bedId2: string | null,
  queueDate: string,
  startMin: number,
  durationMin: number,
  excludeIds: string[] = []
): Promise<string | null> {
  if (!bedId) return null
  const segments = bedSegments({
    bed_id: bedId,
    bed_id_2: bedId2,
    start_time: minToTime(startMin),
    duration_min: durationMin,
    started_at: null,
  })
  for (const seg of segments) {
    const { clash, error } = await findBedClash(
      supabase,
      seg.bedId,
      queueDate,
      seg.startMin,
      seg.durationMin,
      excludeIds
    )
    // เช็คไม่สำเร็จ — ห้ามปล่อยผ่านเงียบๆ (fail closed เหมือนเตียงไม่ว่าง)
    if (error) return `เช็คเตียงว่างไม่สำเร็จ — ลองใหม่อีกครั้ง (${error})`
    if (clash) {
      return `เตียงนี้ไม่ว่าง — ถูกใช้ ${clashLabel(clash)} · เลือกเตียงอื่นหรือเปลี่ยนเวลา`
    }
  }
  return null
}

/**
 * หมอนวดก็มีจำกัดเหมือนเตียง — หมอหนึ่งคนรับได้ทีละคิว
 * นับจากเวลานวดจริง: คิวที่เริ่มแล้วยึดเวลาเริ่มจริง (มาสายหมอติดนานขึ้น)
 */
async function therapistConflictError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  therapistId: string | null,
  queueDate: string,
  startMin: number,
  durationMin: number,
  excludeIds: string[] = []
): Promise<string | null> {
  if (!therapistId) return null
  const clash = await findTherapistClash(
    supabase,
    therapistId,
    queueDate,
    startMin,
    durationMin,
    excludeIds
  )
  return clash
    ? `หมอคนนี้ติดคิว ${clashLabel(clash)} · เลือกหมอคนอื่นหรือเปลี่ยนเวลา`
    : null
}

/** การเข้างานของวันหนึ่ง — โหลดครั้งเดียวต่อวันแล้วเช็คได้หลายคน (กลุ่ม/หลายคิว) */
type DayAbsence =
  | { ok: true; hasCheckin: boolean; checkedInIds: string[]; onLeaveIds: string[] }
  | { ok: false }

async function loadDayAbsence(
  supabase: Awaited<ReturnType<typeof createClient>>,
  queueDate: string
): Promise<DayAbsence> {
  const [{ data: att, error: attErr }, { data: plans, error: planErr }] = await Promise.all([
    supabase
      .from("attendance")
      .select("therapist_id")
      .eq("work_date", queueDate)
      .not("therapist_id", "is", null),
    supabase.from("shift_plans").select("therapist_id").eq("work_date", queueDate),
  ])
  // อ่านตารางไม่สำเร็จ → fail closed (แบบเดียวกับ bedConflictError) ห้ามเดาว่าว่าง
  if (attErr || planErr) return { ok: false }
  const checkedInIds = (att ?? [])
    .map((a) => a.therapist_id)
    .filter((id): id is string => Boolean(id))
  return {
    ok: true,
    hasCheckin: checkedInIds.length > 0,
    checkedInIds,
    onLeaveIds: (plans ?? [])
      .map((x) => x.therapist_id)
      .filter((id): id is string => Boolean(id)),
  }
}

/** หมอคนนี้รับคิววันนั้นได้ไหม — กติกากลาง lib/attendance ตัวเดียวกับ LINE/บอร์ด/ฟอร์ม */
function absenceErrorFor(
  day: DayAbsence,
  therapistId: string | null,
  queueDate: string
): string | null {
  if (!therapistId) return null
  if (!day.ok) return "ตรวจสอบการเข้างานของหมอไม่สำเร็จ — ลองใหม่อีกครั้ง"
  const unavailable = unavailableTherapistIds({
    activeIds: [therapistId],
    checkedInIds: day.checkedInIds,
    onLeaveIds: day.onLeaveIds,
  })
  return unavailable.length > 0 ? therapistUnavailableReason(day.hasCheckin, queueDate) : null
}

/** ด่านนี้กัน "เพิ่มคิวให้หมอที่ไม่มา" จากทุกทาง — ฟอร์มปิดปุ่มให้แล้ว แต่หน้าจอค้าง/ยิงตรงต้องโดนกันที่นี่ */
async function therapistAbsenceError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  therapistId: string | null,
  queueDate: string
): Promise<string | null> {
  if (!therapistId) return null
  return absenceErrorFor(await loadDayAbsence(supabase, queueDate), therapistId, queueDate)
}

function startTimeError(startTime: string): string | null {
  const m = timeToMin(startTime)
  if (m < BOARD_START_MIN || m >= BOARD_END_MIN)
    return `เวลาเริ่ม ${startTime} อยู่นอกช่วงบอร์ดคิว (${minToTime(BOARD_START_MIN)}–${minToTime(BOARD_END_MIN)})`
  return null
}

/**
 * วันของการ์ดคิวคือ "วันที่ของบิล" ที่ createSale จะใช้ (saleDate อ่าน queue_date ของการ์ด)
 * และวันนั้นคือตัวที่ด่านเครดิต checkCreditSpend เอาไปเทียบวันหมดอายุ — /queue?date= รับวันอะไรก็ได้
 * แล้วส่งต่อมาที่นี่ตรง ๆ ถ้าไม่มีขอบ การ์ดที่ลงวันย้อนหลังไกล ๆ จะปลดล็อกเครดิตแช่แข็งได้ทั้งก้อน
 *
 * ใช้ขอบเดียวกับ updateSale/deleteSale/deleteTopup: ย้อนหลังได้แค่ในเดือนปัจจุบัน
 * เดือนก่อนปิดงบไปแล้ว ห้ามมีบิลใบใหม่งอกขึ้นมาทีหลัง
 *
 * ล่วงหน้าไม่กัน (ต่างจาก updateSale ที่บังคับเดือนปัจจุบันทั้งสองทาง) — จองล่วงหน้าข้ามเดือนเป็น
 * งานจริงของร้าน (ในฐานข้อมูลมีการ์ดที่จองล่วงหน้าถึง 4 วัน และมี 1 ใบข้ามเดือนแล้ว) และวันที่
 * ในอนาคตยิ่ง "หมดอายุมากขึ้น" ไม่ใช่ทางปลดล็อกเครดิต จึงไม่อยู่ในภัยที่ขอบนี้กัน
 */
function queueDateError(queueDate: string): string | null {
  if (queueDate.slice(0, 7) < todayInShopTz().slice(0, 7)) {
    return `วันคิว ${queueDate} อยู่ในเดือนที่ปิดงบไปแล้ว — เพิ่มคิวย้อนหลังได้เฉพาะเดือนปัจจุบัน`
  }
  return null
}

export async function createQueueEntry(form: FormData): Promise<Result> {
  const supabase = await createClient()
  const serviceId = String(form.get("service_id") ?? "")
  const startTime = String(form.get("start_time") ?? "")
  const durationMin = Number(form.get("duration_min") ?? 0)
  const therapistId = String(form.get("therapist_id") ?? "") || null
  const customerId = String(form.get("customer_id") ?? "") || null
  const customerName = String(form.get("customer_name") ?? "").trim() || null
  // เบอร์มาได้สองช่อง: ลูกค้าเก่าจาก picker (customer_phone) หรือพิมพ์ใหม่ (customer_phone_new)
  const customerPhone =
    String(form.get("customer_phone") ?? "").trim() ||
    String(form.get("customer_phone_new") ?? "").trim() ||
    null
  const isRequest = form.get("is_request") === "on"
  const privateRoom = form.get("private_room") === "on"
  const queueDateInput = String(form.get("queue_date") ?? "")
  const queueDate = /^\d{4}-\d{2}-\d{2}$/.test(queueDateInput)
    ? queueDateInput
    : todayInShopTz()
  const source = String(form.get("source") ?? "walk_in")
  const bedId = String(form.get("bed_id") ?? "") || null
  // ห้องที่สองมีความหมายเฉพาะเมนูที่ splits_room เท่านั้น — gate จริงอยู่ล่างสุดหลังรู้จักเมนู
  // (client ก็กันไว้ชั้นหนึ่งแล้ว แต่ห้ามพึ่ง client อย่างเดียว เผลอส่ง bed_id_2 ค้างมาจาก
  // เมนูก่อนหน้าที่เคยแยกห้อง แล้วเปลี่ยนเมนูมาเป็นเมนูที่ไม่แยกห้องต้องไม่ถูกบันทึกทิ้งไว้)
  let bedId2 = String(form.get("bed_id_2") ?? "") || null
  const notes = String(form.get("notes") ?? "").trim() || null
  // ช่องทางย่อยมีความหมายเฉพาะประเภท "จองล่วงหน้า" — ค่าอื่น/เพี้ยนเก็บเป็น null
  const channelInput = String(form.get("booking_channel") ?? "")
  const bookingChannel =
    source === "booking" && isBookingChannel(channelInput) ? channelInput : null

  if (!serviceId) return { ok: false, error: "เลือกเมนูก่อน" }
  if (!/^\d{2}:\d{2}$/.test(startTime))
    return { ok: false, error: "เวลาเริ่มไม่ถูกต้อง" }
  {
    const timeErr = startTimeError(startTime)
    if (timeErr) return { ok: false, error: timeErr }
  }
  {
    const dateErr = queueDateError(queueDate)
    if (dateErr) return { ok: false, error: dateErr }
  }
  if (durationMin < 15 || durationMin > 240)
    return { ok: false, error: "ระยะเวลาไม่ถูกต้อง" }
  if (!isCustomerSource(source))
    return { ok: false, error: "ที่มาลูกค้าไม่ถูกต้อง" }

  const { data: service } = await supabase
    .from("services")
    .select("name, splits_room")
    .eq("id", serviceId)
    .single()
  if (!service) return { ok: false, error: "ไม่พบเมนูนี้" }
  // เมนูนี้ไม่ย้ายห้องกลางคัน — ห้องที่สองต้องไม่ถูกบันทึกแม้ client จะส่งมา (เช่น สลับเมนูจาก
  // เมนูที่แยกห้องมาเป็นเมนูนี้แล้วไม่ได้ล้างช่องห้องที่สองในฟอร์ม)
  if (!service.splits_room) bedId2 = null

  // กันบันทึกซ้ำ (กดรัว/เน็ตหน่วงแล้ว retry) ด้วยรหัสประจำการเปิดฟอร์ม:
  // รหัสเดิมเคยถูกบันทึกแล้ว = คำขอเดิม → ตอบสำเร็จเงียบๆ ไม่สร้างแถวใหม่
  // (เดิมเดาจากเมนู+เวลา+ชื่อ ซึ่งกลืนคิว walk-in ไม่ระบุหมอ 2 ใบที่คีย์ติดกันจริง)
  const clientKey = String(form.get("client_key") ?? "").trim() || null
  if (clientKey) {
    const { data: dup } = await supabase
      .from("queue_entries")
      .select("id")
      .eq("client_key", clientKey)
      .limit(1)
    if (dup && dup.length > 0) return { ok: true }
  }

  const bedError = await bedConflictError(
    supabase,
    bedId,
    bedId2,
    queueDate,
    timeToMin(startTime),
    durationMin
  )
  if (bedError) return { ok: false, error: bedError }
  const therapistError = await therapistConflictError(
    supabase,
    therapistId,
    queueDate,
    timeToMin(startTime),
    durationMin
  )
  if (therapistError) return { ok: false, error: therapistError }
  {
    const absence = await therapistAbsenceError(supabase, therapistId, queueDate)
    if (absence) return { ok: false, error: absence }
  }

  const linkedCustomerId = await linkOrCreateCustomer(
    supabase,
    customerId,
    customerName,
    customerPhone
  )

  const { error } = await supabase.from("queue_entries").insert({
    queue_date: queueDate,
    therapist_id: therapistId,
    service_id: serviceId,
    service_name: service.name,
    duration_min: durationMin,
    customer_id: linkedCustomerId,
    customer_name: customerName,
    customer_phone: customerPhone,
    is_request: isRequest,
    private_room: privateRoom,
    client_key: clientKey,
    start_time: startTime,
    source,
    bed_id: bedId,
    bed_id_2: bedId2,
    booking_channel: bookingChannel,
    notes,
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath("/queue")
  return { ok: true }
}

/** คนหนึ่งในกลุ่ม — หมอ/เมนู/เตียง/รีเควสแยกรายคน ส่วนเวลา·ลูกค้าติดต่อ·ที่มา ใช้ร่วมกัน */
export type GroupPerson = {
  therapistId: string | null
  serviceId: string
  bedId: string | null
  /** ห้องที่สอง (เมนูย้ายห้องกลางคัน) — ไม่มี = อยู่ห้องเดียวตลอด */
  bedId2?: string | null
  isRequest?: boolean
  /** ห้องสปาส่วนตัว +100฿ (ลูกค้าจ่าย คิดตอนเก็บเงิน) */
  privateRoom?: boolean
  /** รายการต่อเวลาของลูกค้าคนเดิม (บิลชุด) — เริ่มต่อจากรายการก่อนหน้าจบ ไม่ใช่พร้อมกัน */
  sequential?: boolean
}

/**
 * จองเป็นกลุ่ม (ครอบครัว/เพื่อนมาด้วยกัน) — สร้างการ์ดคิวหลายใบผูก group_id เดียว
 * แต่ละใบยังลาก/แก้/ยกเลิกแยกอิสระได้เหมือนคิวปกติทุกอย่าง
 */
export async function createQueueGroup(
  shared: FormData,
  people: GroupPerson[]
): Promise<Result> {
  if (people.length < 2)
    return { ok: false, error: "กลุ่มต้องมีอย่างน้อย 2 คน" }
  if (people.some((p) => !p.serviceId))
    return { ok: false, error: "เลือกเมนูให้ครบทุกคนก่อน" }

  const supabase = await createClient()
  // กันกดรัวทั้งกลุ่ม — รหัสเดิมถูกบันทึกแล้ว = คำขอเดิม (กลุ่มไม่เคยมีตัวกันมาก่อน)
  const groupClientKey = String(shared.get("client_key") ?? "").trim() || null
  if (groupClientKey) {
    const { data: dup } = await supabase
      .from("queue_entries")
      .select("id")
      .eq("client_key", groupClientKey)
      .limit(1)
    if (dup && dup.length > 0) return { ok: true }
  }
  const startTime = String(shared.get("start_time") ?? "")
  const queueDateInput = String(shared.get("queue_date") ?? "")
  const queueDate = /^\d{4}-\d{2}-\d{2}$/.test(queueDateInput)
    ? queueDateInput
    : todayInShopTz()
  const customerId = String(shared.get("customer_id") ?? "") || null
  const customerName = String(shared.get("customer_name") ?? "").trim() || null
  const customerPhone =
    String(shared.get("customer_phone") ?? "").trim() ||
    String(shared.get("customer_phone_new") ?? "").trim() ||
    null
  const source = String(shared.get("source") ?? "walk_in")
  const notes = String(shared.get("notes") ?? "").trim() || null
  const channelInput = String(shared.get("booking_channel") ?? "")
  const bookingChannel =
    source === "booking" && isBookingChannel(channelInput) ? channelInput : null

  if (!/^\d{2}:\d{2}$/.test(startTime))
    return { ok: false, error: "เวลาเริ่มไม่ถูกต้อง" }
  {
    const timeErr = startTimeError(startTime)
    if (timeErr) return { ok: false, error: timeErr }
  }
  {
    const dateErr = queueDateError(queueDate)
    if (dateErr) return { ok: false, error: dateErr }
  }
  if (!isCustomerSource(source))
    return { ok: false, error: "ที่มาลูกค้าไม่ถูกต้อง" }

  // ชื่อ/ระยะเวลาเมนูเอาจาก DB ไม่เชื่อ client — ดึงทีเดียวทุกเมนูที่ใช้ในกลุ่ม
  const serviceIds = [...new Set(people.map((p) => p.serviceId))]
  const { data: services } = await supabase
    .from("services")
    .select("id, name, duration_min, splits_room")
    .in("id", serviceIds)
  const serviceById = new Map((services ?? []).map((s) => [s.id, s]))
  if (serviceById.size !== serviceIds.length)
    return { ok: false, error: "มีเมนูที่ไม่พบในระบบ" }

  const linkedCustomerId = await linkOrCreateCustomer(
    supabase,
    customerId,
    customerName,
    customerPhone
  )

  const groupId = crypto.randomUUID()
  // ที่นั่ง (สเปก 11/12/2569): อ่านจากช่อง "ต่อเวลา" ที่ฟอร์มมีอยู่แล้ว — ไม่ต่อเวลา = คนใหม่
  // (ที่นั่งถัดไป) · ต่อเวลา = ลูกค้าคนเดิมทำคอร์สต่อ (ที่นั่งเดิม) พนักงานไม่ต้องกรอกอะไรเพิ่ม
  // นี่คือจุดที่ "บ้านเดียวจองสี่คนในนามคนโทรจอง" กลายเป็นหัวคนสี่คนในรายงาน
  const seats = seatsForGroup(people)
  // รายการ "ต่อเวลา" (ลูกค้าคนเดิมทำหลายคอร์สต่อกัน) เริ่มต่อจากรายการก่อนหน้าจบ
  // รายการปกติ (คนละคนมาพร้อมกัน) เริ่มเวลาเดียวกันทั้งกลุ่มแบบเดิม
  let chainEnd = timeToMin(startTime)
  const rows = people.map((p, personIndex) => {
    const service = serviceById.get(p.serviceId)!
    const duration = service.duration_min ?? 60
    const startMin = p.sequential ? chainEnd : timeToMin(startTime)
    chainEnd = startMin + duration
    return {
      queue_date: queueDate,
      therapist_id: p.therapistId || null,
      service_id: p.serviceId,
      service_name: service.name,
      duration_min: duration,
      customer_id: linkedCustomerId,
      customer_name: customerName,
      customer_phone: customerPhone,
      guest_seat: seats[personIndex],
      is_request: p.isRequest ?? false,
      private_room: p.privateRoom ?? false,
      client_key: groupClientKey,
      start_time: minToTime(startMin),
      source,
      bed_id: p.bedId || null,
      // เมนูนี้ไม่ย้ายห้องกลางคัน — ห้องที่สองต้องไม่ถูกบันทึกแม้ client จะส่งมา (เหมือน
      // createQueueEntry/updateQueueEntry — สูตรเดียวกัน: ห้องที่สองมีความหมายเฉพาะ splits_room)
      bed_id_2: service.splits_room ? p.bedId2 || null : null,
      booking_channel: bookingChannel,
      notes,
      group_id: groupId,
    }
  })

  // เตียงและหมอมีจำกัด — เช็คชนกับคิวที่มีอยู่ และชนกันเองในกลุ่มเดียวกัน
  // (สองคนเลือกเตียง/หมอเดียวกันเวลาทับกัน — รายการต่อเวลาไม่ชนเพราะเวลาเรียงต่อกัน)
  // การเข้างานโหลดครั้งเดียวทั้งกลุ่ม — ทุกแถวคือวันเดียวกัน ไม่ยิงซ้ำรายคน
  const dayAbsence = await loadDayAbsence(supabase, queueDate)
  for (const [i, row] of rows.entries()) {
    // รายการต่อเวลาเริ่มต่อจากใบก่อนหน้า — เวลาอาจไหลเลยเวลาปิดร้าน
    const rowTimeErr = startTimeError(row.start_time)
    if (rowTimeErr) return { ok: false, error: `คนที่ ${i + 1}: ${rowTimeErr}` }
    // หมอที่ไม่เข้างาน/ลงแผนลาวันนั้น รับคิวไม่ได้ — เช็ครายคนของกลุ่ม
    const rowAbsence = absenceErrorFor(dayAbsence, row.therapist_id, queueDate)
    if (rowAbsence) return { ok: false, error: `คนที่ ${i + 1}: ${rowAbsence}` }
    const startMin = timeToMin(row.start_time)
    if (row.bed_id) {
      const bedError = await bedConflictError(
        supabase,
        row.bed_id,
        row.bed_id_2,
        queueDate,
        startMin,
        row.duration_min
      )
      if (bedError) return { ok: false, error: `คนที่ ${i + 1}: ${bedError}` }
      // แถวก่อนหน้ายังไม่มีในฐานข้อมูล (จะ insert พร้อมกันทีเดียวท้ายฟังก์ชัน) — bedConflictError
      // ข้างบนจึงมองไม่เห็น ต้องเช็คกันเองในหน่วยความจำผ่าน groupBedClash (ใช้ bedSegments เหมือนทุกจุด)
      if (groupBedClash(rows, i))
        return {
          ok: false,
          error: `คนที่ ${i + 1}: เลือกเตียงซ้ำกับคนอื่นในกลุ่มช่วงเวลาเดียวกัน — เตียงหนึ่งใช้ได้ทีละคน`,
        }
    }
    if (row.therapist_id) {
      const therapistError = await therapistConflictError(
        supabase,
        row.therapist_id,
        queueDate,
        startMin,
        row.duration_min
      )
      if (therapistError) return { ok: false, error: `คนที่ ${i + 1}: ${therapistError}` }
      const inGroupTherapistClash = rows
        .slice(0, i)
        .some(
          (r) =>
            r.therapist_id === row.therapist_id &&
            overlaps(timeToMin(r.start_time), r.duration_min, startMin, row.duration_min)
        )
      if (inGroupTherapistClash)
        return {
          ok: false,
          error: `คนที่ ${i + 1}: เลือกหมอซ้ำกับคนอื่นในกลุ่มช่วงเวลาเดียวกัน — หมอหนึ่งคนรับได้ทีละคิว`,
        }
    }
  }

  const { error } = await supabase.from("queue_entries").insert(rows)
  if (error) return { ok: false, error: error.message }
  revalidatePath("/queue")
  return { ok: true }
}

/** บันทึกปฏิเสธลูกค้า (คิวเต็ม/หมอไม่ว่าง) — ข้อมูลตัดสินใจจ้างหมอเพิ่ม */
export async function recordTurnAway(
  queueDate: string,
  note: string
): Promise<Result> {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(queueDate) ? queueDate : todayInShopTz()
  const supabase = await createClient()
  // ต้องกรอง id เอง — admin เห็นทุกโปรไฟล์ ถ้า .single() เฉยๆ จะเจอหลายแถวแล้ว error
  const profile = await getMyProfile()
  const { error } = await supabase.from("turn_aways").insert({
    queue_date: date,
    note: note.trim() || null,
    created_by: profile?.full_name ?? null,
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath("/queue")
  return { ok: true }
}

/** แก้ไขคิวจากฟอร์ม (ทุก field ยกเว้นวัน/สถานะ) · คิวที่จ่ายแล้วแก้ไม่ได้ */
export async function updateQueueEntry(id: string, form: FormData): Promise<Result> {
  const supabase = await createClient()
  const serviceId = String(form.get("service_id") ?? "")
  const startTime = String(form.get("start_time") ?? "")
  const durationMin = Number(form.get("duration_min") ?? 0)
  const therapistId = String(form.get("therapist_id") ?? "") || null
  const customerId = String(form.get("customer_id") ?? "") || null
  const customerName = String(form.get("customer_name") ?? "").trim() || null
  const customerPhone =
    String(form.get("customer_phone") ?? "").trim() ||
    String(form.get("customer_phone_new") ?? "").trim() ||
    null
  const isRequest = form.get("is_request") === "on"
  const privateRoom = form.get("private_room") === "on"
  const bedId = String(form.get("bed_id") ?? "") || null
  // ห้องที่สองมีความหมายเฉพาะเมนูที่ splits_room เท่านั้น — gate จริงหลังรู้จักเมนูด้านล่าง
  // (client กันไว้ชั้นหนึ่งแล้ว แต่การ์ดเก่าที่โหลดฟอร์มมาแก้อาจยังถือ bed_id_2 ค้างจากตอน
  // เมนูเดิมยังแยกห้อง แล้วพนักงานเปลี่ยนเมนูโดยไม่ได้แตะช่องห้องที่สองเลยก็มี — server ต้องกันเอง)
  let bedId2 = String(form.get("bed_id_2") ?? "") || null
  const notes = String(form.get("notes") ?? "").trim() || null
  const source = String(form.get("source") ?? "walk_in")
  const channelInput = String(form.get("booking_channel") ?? "")
  const bookingChannel =
    source === "booking" && isBookingChannel(channelInput) ? channelInput : null

  if (!serviceId) return { ok: false, error: "เลือกเมนูก่อน" }
  if (!/^\d{2}:\d{2}$/.test(startTime))
    return { ok: false, error: "เวลาเริ่มไม่ถูกต้อง" }
  {
    const timeErr = startTimeError(startTime)
    if (timeErr) return { ok: false, error: timeErr }
  }
  if (durationMin < 15 || durationMin > 240)
    return { ok: false, error: "ระยะเวลาไม่ถูกต้อง" }
  if (!isCustomerSource(source))
    return { ok: false, error: "ที่มาลูกค้าไม่ถูกต้อง" }

  const { data: service } = await supabase
    .from("services")
    .select("name, splits_room")
    .eq("id", serviceId)
    .single()
  if (!service) return { ok: false, error: "ไม่พบเมนูนี้" }
  if (!service.splits_room) bedId2 = null

  // เตียงมีจำกัด — แก้เวลา/เปลี่ยนเตียงต้องไม่ชนคิวใบอื่น (ไม่นับใบตัวเอง)
  const { data: current } = await supabase
    .from("queue_entries")
    .select("queue_date, therapist_id")
    .eq("id", id)
    .maybeSingle()
  if (!current) return { ok: false, error: "ไม่พบคิวนี้" }
  const bedError = await bedConflictError(
    supabase,
    bedId,
    bedId2,
    current.queue_date,
    timeToMin(startTime),
    durationMin,
    [id]
  )
  if (bedError) return { ok: false, error: bedError }
  const therapistError = await therapistConflictError(
    supabase,
    therapistId,
    current.queue_date,
    timeToMin(startTime),
    durationMin,
    [id]
  )
  if (therapistError) return { ok: false, error: therapistError }
  // เช็คการเข้างานเฉพาะตอน "เปลี่ยน" หมอ — การ์ดเดิมของหมอที่ลา (เช่นคิวไลน์ที่รับไว้แล้ว)
  // ต้องยังแก้เวลา/เตียง/หมายเหตุได้ ไม่งั้นพนักงานติดกับ ทำอะไรกับการ์ดไม่ได้เลย
  if (therapistId !== current.therapist_id) {
    const absence = await therapistAbsenceError(supabase, therapistId, current.queue_date)
    if (absence) return { ok: false, error: absence }
  }

  const { error } = await supabase
    .from("queue_entries")
    .update({
      therapist_id: therapistId,
      service_id: serviceId,
      service_name: service.name,
      duration_min: durationMin,
      customer_id: customerId,
      customer_name: customerName,
      customer_phone: customerPhone,
      is_request: isRequest,
      private_room: privateRoom,
      start_time: startTime,
      source,
      bed_id: bedId,
      bed_id_2: bedId2,
      booking_channel: bookingChannel,
      notes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("status", "paid")
  if (error) return { ok: false, error: error.message }
  revalidatePath("/queue")
  return { ok: true }
}

/** ลากการ์ด: ย้ายหมอ/เลื่อนเวลา · การ์ดที่จ่ายแล้วห้ามย้าย */
export async function moveQueueEntry(
  id: string,
  therapistId: string | null,
  startTime: string
): Promise<Result> {
  if (!/^\d{2}:\d{2}$/.test(startTime))
    return { ok: false, error: "เวลาไม่ถูกต้อง" }
  {
    const timeErr = startTimeError(startTime)
    if (timeErr) return { ok: false, error: timeErr }
  }
  const supabase = await createClient()

  // ลากเลื่อนเวลา/ย้ายช่องหมอ — เตียงเดิมและหมอปลายทางต้องไม่ชนคิวใบอื่น
  const { data: moving } = await supabase
    .from("queue_entries")
    .select("bed_id, bed_id_2, queue_date, duration_min, therapist_id")
    .eq("id", id)
    .maybeSingle()
  if (moving) {
    const bedError = await bedConflictError(
      supabase,
      moving.bed_id,
      moving.bed_id_2,
      moving.queue_date,
      timeToMin(startTime),
      moving.duration_min,
      [id]
    )
    if (bedError) return { ok: false, error: bedError }
    const therapistError = await therapistConflictError(
      supabase,
      therapistId,
      moving.queue_date,
      timeToMin(startTime),
      moving.duration_min,
      [id]
    )
    if (therapistError) return { ok: false, error: therapistError }
    // ลากในช่องหมอเดิม = แค่เลื่อนเวลา ไม่ใช่มอบคิวให้หมอใหม่ — ไม่ต้องเช็คการเข้างาน
    if (therapistId !== moving.therapist_id) {
      const absence = await therapistAbsenceError(supabase, therapistId, moving.queue_date)
      if (absence) return { ok: false, error: absence }
    }
  }

  const { error } = await supabase
    .from("queue_entries")
    .update({
      therapist_id: therapistId,
      start_time: startTime,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("status", "paid")
  if (error) return { ok: false, error: error.message }
  revalidatePath("/queue")
  return { ok: true }
}

/** เปลี่ยนสถานะ รอ ⇄ กำลังนวด · ยกเลิก
 * กัน pending ด้วย (ไม่ใช่แค่ paid) — คิวที่ยังไม่อนุมัติต้องผ่าน approveBooking เท่านั้น
 * ไม่งั้นลาก/เปลี่ยนสถานะตรงๆ จะข้ามขั้นตอนส่งไลน์ยืนยันลูกค้าไปได้
 * (หน้าจอปัจจุบันไม่มีปุ่มไหนเรียกด้วยสถานะ pending อยู่แล้ว — กันไว้อีกชั้นเผื่ออนาคต) */
export async function setQueueStatus(id: string, status: string): Promise<Result> {
  if (!STATUSES.includes(status as (typeof STATUSES)[number]))
    return { ok: false, error: "สถานะไม่ถูกต้อง" }
  const supabase = await createClient()

  // อ่านก่อนอัปเดต — ถ้าเป็นการยกเลิกคิวที่จองผ่านไลน์ ต้องแจ้งกลุ่มทีมร้าน
  // (อ่านหลังอัปเดตจะไม่รู้แล้วว่าสถานะเดิมคืออะไร)
  const { data: before } = status === "cancelled"
    ? await supabase
        .from("queue_entries")
        .select("booking_channel, customer_name, queue_date, start_time, service_name, status")
        .eq("id", id)
        .maybeSingle()
    : { data: null }

  const { error } = await supabase
    .from("queue_entries")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .not("status", "in", "(paid,pending)")
  if (error) return { ok: false, error: error.message }

  // ยกเลิกคิวที่ลูกค้าจองผ่านไลน์ → กลุ่มต้องเห็นว่าใครยกเลิก (คิวประเภทอื่นไม่รก group)
  if (
    status === "cancelled" &&
    before &&
    before.booking_channel === "line" &&
    !["paid", "pending", "cancelled", "rejected"].includes(before.status)
  ) {
    const staff = await getMyProfile()
    await notifyQueueGroup(
      msgShopStaffCancelled({ ...shopInfoOf([before]), staffName: staff?.full_name })
    )
  }

  if (status === "in_service") {
    // เวลาเริ่มนวดจริง — บันทึกครั้งแรกเท่านั้น กดย้อนไปมาไม่ทับค่าเดิม
    await supabase
      .from("queue_entries")
      .update({ started_at: new Date().toISOString() })
      .eq("id", id)
      .is("started_at", null)
  }

  revalidatePath("/queue")
  return { ok: true }
}

/** HH:MM (เวลาไทย) ของวันคิว → timestamptz — ใช้เก็บเวลาเริ่มนวดจริง */
function shopTimeToIso(queueDate: string, timeHHMM: string): string {
  return `${queueDate}T${timeHHMM}:00+07:00`
}

/**
 * กดเริ่มนวด — พนักงานยืนยัน/แก้เวลาเริ่มจริงก่อนบันทึก (เผื่อกดปุ่มช้ากว่าตอนเริ่มจริง)
 * เวลาเริ่มจริงอาจไม่ตรงเวลาจอง: ลูกค้ามาเร็วเริ่มก่อน หรือมาสายเริ่มทีหลัง
 */
export async function startMassage(id: string, timeHHMM: string): Promise<Result> {
  if (!/^\d{2}:\d{2}$/.test(timeHHMM))
    return { ok: false, error: "รูปแบบเวลาไม่ถูกต้อง" }
  const supabase = await createClient()
  const { data: entry } = await supabase
    .from("queue_entries")
    .select("queue_date")
    .eq("id", id)
    .maybeSingle()
  if (!entry) return { ok: false, error: "ไม่พบคิวนี้" }
  const { data: updated, error } = await supabase
    .from("queue_entries")
    .update({
      status: "in_service",
      started_at: shopTimeToIso(entry.queue_date, timeHHMM),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .not("status", "in", "(paid,pending,cancelled,rejected)")
    .select("id")
  if (error) return { ok: false, error: error.message }
  // 0 แถว = สถานะเปลี่ยนไปแล้วระหว่างเปิดกล่อง (อีกเครื่องจ่ายเงิน/ยกเลิก) — ห้ามบอกว่าสำเร็จ
  if (!updated || updated.length === 0)
    return { ok: false, error: "คิวนี้ถูกจัดการไปแล้ว — รีเฟรชบอร์ดแล้วลองใหม่" }
  revalidatePath("/queue")
  return { ok: true }
}

/**
 * แก้/ใส่เวลาเริ่มนวดจริงย้อนหลัง — ไม่แตะสถานะ ใช้ได้แม้จ่ายเงินไปแล้ว
 * (เคสจ่ายก่อนนวดแล้วลืมกดเริ่ม หรือกดเริ่มด้วยเวลาที่ผิด)
 */
export async function setActualStartTime(id: string, timeHHMM: string): Promise<Result> {
  if (!/^\d{2}:\d{2}$/.test(timeHHMM))
    return { ok: false, error: "รูปแบบเวลาไม่ถูกต้อง" }
  const supabase = await createClient()
  const { data: entry } = await supabase
    .from("queue_entries")
    .select("queue_date")
    .eq("id", id)
    .maybeSingle()
  if (!entry) return { ok: false, error: "ไม่พบคิวนี้" }
  const { data: updated, error } = await supabase
    .from("queue_entries")
    .update({
      started_at: shopTimeToIso(entry.queue_date, timeHHMM),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .not("status", "in", "(pending,cancelled,rejected)")
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!updated || updated.length === 0)
    return { ok: false, error: "คิวนี้ถูกยกเลิก/ยังไม่ถูกรับ — ใส่เวลาเริ่มไม่ได้" }
  revalidatePath("/queue")
  return { ok: true }
}

/** โหลดคำขอ pending ทั้งชุด (ทั้งกลุ่มถ้ามี) — ใช้ร่วม approve/reject */
async function loadPendingSet(id: string) {
  const supabase = await createClient()
  const { data: one } = await supabase
    .from("queue_entries")
    .select(
      "id, group_id, queue_date, start_time, duration_min, therapist_id, bed_id, bed_id_2, service_name, customer_name, line_user_id, status, notes"
    )
    .eq("id", id)
    .maybeSingle()
  if (!one || one.status !== "pending") return null
  if (!one.group_id) return { entries: [one] }
  const { data: all } = await supabase
    .from("queue_entries")
    .select(
      "id, group_id, queue_date, start_time, duration_min, therapist_id, bed_id, bed_id_2, service_name, customer_name, line_user_id, status, notes"
    )
    .eq("group_id", one.group_id)
    .eq("status", "pending")
  return { entries: all && all.length > 0 ? all : [one] }
}

/** แจ้งกลุ่มทีมร้านผ่าน OA ผู้ช่วย — env ยังไม่ตั้ง/ส่งพลาด → ข้ามเงียบๆ ไม่กระทบงานหลัก */
const notifyQueueGroup = (text: string) =>
  pushAssistantMessage(process.env.LINE_ASSISTANT_QUEUE_GROUP_ID ?? "", text)

/** ข้อมูลคิวสำหรับข้อความแจ้งกลุ่ม — ชื่อลูกค้า วันเวลา และเมนูทุกคนในชุด */
const shopInfoOf = (
  entries: {
    queue_date: string
    start_time: string
    service_name: string
    customer_name?: string | null
  }[]
) => ({
  name: entries[0].customer_name?.trim() || "ลูกค้า LINE",
  dateLabel: formatThaiDate(entries[0].queue_date),
  time: entries[0].start_time.slice(0, 5),
  services: entries.map((e) => e.service_name),
})

const bookingInfoOf = (
  entries: { queue_date: string; start_time: string; service_name: string }[]
): BookingInfo => ({
  dateLabel: formatThaiDate(entries[0].queue_date),
  time: entries[0].start_time.slice(0, 5),
  services: entries.map((e) => e.service_name),
})

/** รับคำขอจากไลน์ — ทั้งกลุ่มพร้อมกัน + push ยืนยัน (ส่งไม่ผ่านไม่ทำให้รับคิวล้มเหลว — ต่อท้ายหมายเหตุแทนการเขียนทับ)
 * .select("id") ท้าย update เอาไว้เช็ค TOCTOU — ระหว่าง loadPendingSet เห็น pending กับตอน update จริง
 * อาจมีคนอื่นกด approve/reject ไปก่อนแล้ว (เช่นสองแท็บ/สองเครื่อง) ถ้า 0 แถวโดนอัปเดตคือโดนแซงไปแล้ว
 * ต้องหยุดตรงนี้ ห้าม push ไลน์ซ้ำหรือ push ข้อความขัดแย้งกับที่ระบบเพิ่งส่งไป */
export async function approveBooking(id: string): Promise<Result> {
  const set = await loadPendingSet(id)
  if (!set) return { ok: false, error: "คำขอนี้ถูกจัดการไปแล้ว" }
  const supabase = await createClient()
  const ids = set.entries.map((e) => e.id)
  const { data: updated, error } = await supabase
    .from("queue_entries")
    .update({ status: "waiting", updated_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "pending")
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!updated || updated.length === 0)
    return { ok: false, error: "คำขอนี้ถูกจัดการไปแล้ว" }
  const to = set.entries[0].line_user_id
  let warning: string | undefined
  if (to) {
    const sent = await pushLineMessage(to, msgConfirmed(bookingInfoOf(set.entries)))
    if (!sent) {
      warning = "รับจองแล้ว แต่ส่งไลน์ไม่ผ่าน — โทรแจ้งลูกค้าด้วยนะ"
      // ต่อท้ายหมายเหตุเดิม — ห้ามเขียนทับ เผื่อลูกค้าฝากข้อความพิเศษไว้ตอนจอง
      for (const e of set.entries) {
        await supabase
          .from("queue_entries")
          .update({
            notes: [e.notes, "⚠️ ส่งไลน์ไม่ผ่าน — โทรแจ้งลูกค้า"]
              .filter(Boolean)
              .join(" · "),
          })
          .eq("id", e.id)
      }
    }
  }
  // รับแล้วแต่หมอ/เตียงของคิวนี้ชนกับคิวอื่น → เตือนให้จัดใหม่ (ไม่บล็อกการรับ —
  // ลูกค้าได้คำยืนยันไปแล้ว พนักงานค่อยสลับหมอ/เตียง/เวลาบนบอร์ดได้)
  const ids2 = set.entries.map((e) => e.id)
  const clashKinds = new Set<string>()
  for (const e of set.entries) {
    const startMin = timeToMin(e.start_time.slice(0, 5))
    if (
      await therapistConflictError(
        supabase,
        e.therapist_id,
        e.queue_date,
        startMin,
        e.duration_min,
        ids2
      )
    )
      clashKinds.add("หมอ")
    if (
      await bedConflictError(
        supabase,
        e.bed_id,
        e.bed_id_2,
        e.queue_date,
        startMin,
        e.duration_min,
        ids2
      )
    )
      clashKinds.add("เตียง")
  }
  if (clashKinds.size > 0) {
    const kinds = [...clashKinds].join("/")
    warning = [warning, `⚠️ ${kinds}ของคิวนี้ชนกับคิวอื่น — เปิดการ์ดจัด${kinds}หรือเวลาใหม่ด้วย`]
      .filter(Boolean)
      .join(" · ")
  }
  // หมอที่ลูกค้ารีเควสไว้ ลา/ไม่เข้างานวันนั้น (เพิ่งติ๊กหลังลูกค้าจอง) — เตือนไม่บล็อก
  // ข้อความแยกจากเหตุ "ชนคิว" เพราะวิธีแก้คนละทาง (จัดหมอใหม่ ไม่ใช่เลื่อนเวลา)
  {
    const day = set.entries.length
      ? await loadDayAbsence(supabase, set.entries[0].queue_date)
      : null
    const hasAbsent =
      day !== null &&
      set.entries.some((e) => absenceErrorFor(day, e.therapist_id, e.queue_date) !== null)
    if (hasAbsent) {
      warning = [warning, "⚠️ หมอที่ลูกค้ารีเควสไม่ได้เข้างาน/ลงแผนลาวันนั้น — เปิดการ์ดจัดหมอใหม่ด้วย"]
        .filter(Boolean)
        .join(" · ")
    }
  }

  // แจ้งกลุ่มทีมร้าน: คิวนี้ถูกรับแล้ว โดยใคร — ทุกคนเห็นสถานะเดียวกันไม่ต้องถามกันเอง
  const approver = await getMyProfile()
  await notifyQueueGroup(
    msgShopConfirmed({ ...shopInfoOf(set.entries), staffName: approver?.full_name })
  )
  revalidatePath("/queue")
  return { ok: true, warning }
}

/** ปฏิเสธ — เหตุผลแนบไปกับข้อความไลน์ · การ์ดหายจากบอร์ด */
export async function rejectBooking(id: string, reason: string): Promise<Result> {
  const set = await loadPendingSet(id)
  if (!set) return { ok: false, error: "คำขอนี้ถูกจัดการไปแล้ว" }
  const cleanReason = reason.trim() || "คิวช่วงเวลานั้นเต็ม"
  const supabase = await createClient()
  const { data: updated, error } = await supabase
    .from("queue_entries")
    .update({
      status: "rejected",
      reject_reason: cleanReason,
      updated_at: new Date().toISOString(),
    })
    .in(
      "id",
      set.entries.map((e) => e.id)
    )
    .eq("status", "pending")
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!updated || updated.length === 0)
    return { ok: false, error: "คำขอนี้ถูกจัดการไปแล้ว" }
  const to = set.entries[0].line_user_id
  let warning: string | undefined
  if (to) {
    const sent = await pushLineMessage(to, msgRejected(bookingInfoOf(set.entries), cleanReason))
    if (!sent) warning = "ปฏิเสธแล้ว แต่ส่งไลน์ไม่ผ่าน — โทรแจ้งลูกค้าด้วยนะ"
  }
  // แจ้งกลุ่มทีมร้าน: ปฏิเสธเพราะอะไร โดยใคร — เผื่อลูกค้าโทรมาถาม ทีมตอบได้ทันที
  const rejecter = await getMyProfile()
  await notifyQueueGroup(
    msgShopRejected({
      ...shopInfoOf(set.entries),
      reason: cleanReason,
      staffName: rejecter?.full_name,
    })
  )
  // นับเข้ารายงาน "ปฏิเสธลูกค้า" (/reports) อัตโนมัติ — ก่อนหน้านี้ยอดรายได้ที่หลุดมือ
  // นับเฉพาะที่พนักงานกดปุ่มแดงบนบอร์ดเอง คิวไลน์ที่ถูกปฏิเสธจึงหายจากตัวเลขเงียบๆ
  // หนึ่งคำขอ = หนึ่งครั้ง (คำขอกลุ่มหลายคนก็คือลูกค้าหนึ่งกลุ่มที่รับไม่ได้) · พลาดไม่กระทบการปฏิเสธ
  const info = shopInfoOf(set.entries)
  await supabase.from("turn_aways").insert({
    queue_date: set.entries[0].queue_date,
    note: `คิวไลน์ ${info.name} ${info.time} น. (${set.entries.length} ที่) — ${cleanReason}`,
    created_by: rejecter?.full_name ?? null,
  })
  revalidatePath("/queue")
  return { ok: true, warning }
}


/**
 * ย้ายเตียง/เปลี่ยนหมอของการ์ดที่ชำระแล้ว โดยไม่ยกเลิกบิล (เคสจริง 1/8/2569: ลูกค้าต่อเวลา
 * แล้วห้องเดิมติดจองลูกค้าอื่น — ThaiHand ทำได้ ระบบเราต้องทำได้)
 *
 * กติกาเจ้าของร้าน: ย้ายได้ภายใน 15 นาทีแรกของการนวดจริงเท่านั้น (canMoveCardWindow)
 * · ค่ามือ+ค่ารีเควสตามหมอใหม่ · รีเควสให้พนักงานติ๊กตามจริงทุกครั้ง
 * ทิศทางข้อมูล: แก้บิลก่อนแล้วมิเรอร์ลงการ์ด — บิลคือความจริง ด่าน paid_queue_mismatch เฝ้าอยู่
 */
export async function movePaidCard(
  id: string,
  input: {
    bedId: string | null
    /** ห้องช่วงครึ่งหลัง — มีเฉพาะการ์ดที่แยกห้อง (ฟอร์มย้ายบิลจ่ายแล้วโชว์ช่องนี้เมื่อมี) */
    bedId2: string | null
    therapistId: string
    isRequest: boolean
  }
): Promise<Result> {
  if (!input.therapistId) return { ok: false, error: "เลือกหมอนวดก่อน" }
  const supabase = await createClient()
  const { data: entry } = await supabase
    .from("queue_entries")
    .select("id, queue_date, start_time, duration_min, started_at, status, sale_id")
    .eq("id", id)
    .maybeSingle()
  if (!entry?.sale_id)
    return { ok: false, error: "การ์ดนี้ยังไม่ผูกบิล — แก้ผ่านฟอร์มแก้คิวปกติได้เลย" }

  // หน้าต่าง 15 นาทีเช็คกับ "เวลาปัจจุบัน" ได้เฉพาะคิวของวันนี้ — วันอื่นเทียบนาทีข้ามวันไม่ได้
  if (entry.queue_date !== todayInShopTz())
    return { ok: false, error: "ย้ายได้เฉพาะคิวของวันนี้" }
  const [nh, nm] = nowTimeInShopTz().split(":").map(Number)
  const win = canMoveCardWindow(entry, nh * 60 + nm)
  if (!win.allowed) return { ok: false, error: win.reason ?? "เลยเวลาที่ย้ายได้แล้ว" }

  // เตียง/หมอปลายทางต้องว่าง "ช่วงที่เหลือ" ของการนวดนี้เท่านั้น — ส่วนที่นวดผ่านไปแล้ว
  // ไม่ต้องว่าง (เคสจริงคือย้ายหนีห้องที่กำลังจะมีคิวเข้า: ปลายทางเพิ่งว่างหลังคิวก่อนจบ)
  const startMin = bedStartMin(entry)
  const nowM = nh * 60 + nm
  const checkStart = Math.max(startMin, nowM)
  const remainMin = startMin + entry.duration_min - checkStart

  // ห้องช่วงครึ่งหลัง (ถ้ามี) เช็คว่างแยกช่วงจาก bedSegments เดียวกับทุกจุด — ไม่หารครึ่งเวลาเอง
  // bed_id ที่ป้อนให้ bedSegments ตรงนี้ใช้แค่บังคับให้ตัดสองช่วงได้เมื่อ bedId2 มีค่า
  // (ห้องจริงที่เช็คว่างคือ input.bedId/input.bedId2 ผ่าน bedConflictError ด้านล่าง)
  const segments = bedSegments({
    bed_id: input.bedId ?? "_",
    bed_id_2: input.bedId2,
    start_time: entry.start_time,
    duration_min: entry.duration_min,
    started_at: entry.started_at,
  })
  const seg1 = segments[0] ?? { startMin, durationMin: entry.duration_min }
  const seg2 = segments[1] ?? null

  const check1Start = Math.max(seg1.startMin, nowM)
  const remain1 = seg1.startMin + seg1.durationMin - check1Start
  const bedErr = await bedConflictError(
    supabase, input.bedId, null, entry.queue_date, check1Start, remain1, [entry.id])
  if (bedErr) return { ok: false, error: bedErr }

  if (seg2) {
    const check2Start = Math.max(seg2.startMin, nowM)
    const remain2 = seg2.startMin + seg2.durationMin - check2Start
    const bedErr2 = await bedConflictError(
      supabase, input.bedId2, null, entry.queue_date, check2Start, remain2, [entry.id])
    if (bedErr2) return { ok: false, error: bedErr2 }
  }

  const thErr = await therapistConflictError(
    supabase, input.therapistId, entry.queue_date, checkStart, remainMin, [entry.id])
  if (thErr) return { ok: false, error: thErr }

  const { data: sale } = await supabase
    .from("sales")
    .select(
      "id, price_normal, discount, payment_method, net_amount, credit_used, bonus_used, room_fee, commission, is_request"
    )
    .eq("id", entry.sale_id)
    .single()
  if (!sale) return { ok: false, error: "ไม่พบบิลของการ์ดนี้" }

  // เงินที่ขยับได้มีแค่ค่ารีเควส — แต่ตัวเลขทุกตัวต้องออกจากสูตรกลางเท่านั้น (กฎบัญชีข้อ 3)
  // สร้าง input จากบิลจริงแล้วให้สูตรยืนยันก่อนว่า net/เครดิต/โบนัสเดิมตรงเป๊ะ ไม่ตรง = ห้ามแตะ
  const roomFee = Number(sale.room_fee ?? 0)
  const creditUsed = Number(sale.credit_used ?? 0)
  const bonusUsed = Number(sale.bonus_used ?? 0)
  const amounts = computeSaleAmounts({
    priceNormal: Number(sale.price_normal),
    discount: Number(sale.discount ?? 0),
    paymentMethod: sale.payment_method,
    gowabiNet:
      sale.payment_method === GOWABI_METHOD ? Number(sale.net_amount) - roomFee : null,
    isRequest: input.isRequest,
    requestFee: REQUEST_FEE,
    roomFee,
    serviceCommission: Number(sale.commission ?? 0),
    // ratio คืนรูปจากบิลเดิม: bonus = credit × (1−ratio) — ให้สูตรผลิตเลขเดิมเป๊ะ
    memberRatio: creditUsed > 0 ? 1 - bonusUsed / creditUsed : null,
    creditRequested: creditUsed,
  })
  if (
    Math.abs(amounts.netAmount - Number(sale.net_amount)) > 0.005 ||
    Math.abs(amounts.creditUsed - creditUsed) > 0.005 ||
    Math.abs(amounts.bonusUsed - bonusUsed) > 0.005
  )
    return { ok: false, error: "ตัวเลขบิลไม่ตรงสูตรกลาง — แจ้งผู้ดูแลก่อนย้าย" }

  // ตาราง sales มีแค่ bed_id ช่องเดียว (ห้องช่วงครึ่งหลังไม่ใช่ข้อมูลของบิล) —
  // bed_id_2 เก็บที่ queue_entries อย่างเดียว เหมือนทุกทางเข้าอื่น (createQueueEntry ฯลฯ)
  const { error: saleErr } = await supabase
    .from("sales")
    .update({
      therapist_id: input.therapistId,
      bed_id: input.bedId,
      is_request: input.isRequest,
      request_fee: amounts.requestFee,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sale.id)
  if (saleErr) return { ok: false, error: saleErr.message }

  // มิเรอร์ลงการ์ด — ฟิลด์เดียวกับที่บิลเป็นเจ้าของ (ด่าน paid_queue_mismatch ต้องเป็นศูนย์เสมอ)
  const { error: qErr } = await supabase
    .from("queue_entries")
    .update({
      therapist_id: input.therapistId,
      bed_id: input.bedId,
      bed_id_2: input.bedId2,
      is_request: input.isRequest,
      updated_at: new Date().toISOString(),
    })
    .eq("id", entry.id)
  if (qErr)
    return {
      ok: false,
      error: "บิลย้ายแล้วแต่การ์ดยังไม่ขยับ — รีเฟรชแล้วลองใหม่ (" + qErr.message + ")",
    }

  revalidatePath("/queue")
  revalidatePath("/today")
  return { ok: true }
}
