/**
 * ตรรกะคอมแพ็กเกจสมาชิกฝั่งหน้าจอ — จัดกลุ่มคนขาย เรียงตัวเลือกคนเชียร์ และเรียงส่วนแบ่งกอง
 *
 * ⚠️ ที่นี่ไม่มีอัตรา 3% ไม่มีการคูณเงิน และไม่มีการหารกอง — คิดใน SQL ทั้งหมด
 * (package_commission + v_package_pool_share · migration 20261201120000 และ 20261201200000)
 * ฝั่งนี้บวก/เรียงเฉพาะยอดที่ view คิดมาแล้ว
 *
 * ⚠️ ตั้งแต่ 1 ธ.ค. 2569 กติกาเปลี่ยน: ฝั่งต้อนรับคอมเข้า "กองรวม" หารตามวันที่มาทำงาน
 * ตัวเลข commission รายคนจาก v_package_commission_month จึงเป็น "ยอดที่คนนั้นเชียร์ขายได้"
 * (ผลงาน) ไม่ใช่เงินที่เขาได้รับ · เงินที่ได้รับคือ share จาก v_package_pool_share
 * ฝั่งหมอนวดยังเป็นรายคนเหมือนเดิม — ขายได้ใครได้คนนั้น
 *
 * ดู docs/superpowers/specs/2026-11-30-package-commission-design.md
 */

export type SellerKind = "reception" | "therapist"

/**
 * วันที่หมอนวดเริ่มมีสิทธิ์ได้คอมเชียร์แพ็กเกจ (เจ้าของร้านตัดสิน 30 พ.ย. 2569)
 *
 * ฝั่งหน้าบ้าน (พนักงาน) ไม่มีวันเริ่ม — สิทธิ์ของพนักงานไม่ใช่ของใหม่ ย้อนหลังได้ทุกเดือน
 * บังคับจริงที่ check member_topups_therapist_seller_start ในฐานข้อมูล
 * (ดู migration 20261201170000) ตรงนี้มีไว้ให้หน้าจอไม่เสนอตัวเลือกที่กดแล้วเด้ง
 */
export const THERAPIST_COMMISSION_START = "2026-12-01"

/** ใบที่เติมวันนี้ ให้คอมฝั่งหมอนวดได้ไหม — เทียบสตริง YYYY-MM-DD ตรง ๆ ไม่พึ่ง timezone เครื่อง */
export function therapistCommissionAllowed(topupDate: string | null | undefined): boolean {
  return (topupDate ?? "") >= THERAPIST_COMMISSION_START
}

/** แถวจาก view v_package_commission_month (numeric จาก Supabase มาเป็นสตริง) */
export type SellerRow = {
  seller_kind: string
  seller_id: string
  seller_name: string | null
  topups: number
  sold_amount: number
  commission: number
  /**
   * คอมของแถวนี้เข้ากองต้อนรับไหม — มาจาก view (package_topup_is_pooled)
   * ห้ามคิดเองฝั่งนี้ · ไม่มีค่า/undefined ให้ถือว่า "เข้ากอง" คือโชว์เป็นผลงาน
   * ไม่ใช่เงินที่ได้รับ (ผิดทางที่ปลอดภัยกว่า: ไม่มีทางอ้างว่าใครได้เงินที่ไม่ได้ได้)
   */
  goes_to_pool?: boolean | null
}

const KIND_LABEL: Record<string, string> = {
  reception: "หน้าบ้าน",
  therapist: "หลังบ้าน",
}

/** ป้ายฝั่งที่เจ้าของร้านใช้เรียก — ค่าแปลกหน้าคืนค่าดิบ ไม่ใช่ค่าว่าง */
export function sellerLabel(kind: string): string {
  return KIND_LABEL[kind] ?? (kind || "ไม่ทราบฝั่ง")
}

/**
 * แยกคนขายตาม "เงินก้อนนี้ไปไหน" ไม่ใช่ตามฝั่งคนขาย
 *
 * เคยแยกด้วย seller_kind ซึ่งเป็นบั๊ก (แก้ 2 ธ.ค. 2569): ใบที่พี่บูมขายได้ในวันที่
 * ลงเป็นหมอ มี seller_kind = 'therapist' แต่คอมเข้ากองต้อนรับ ถ้าแยกด้วยฝั่งคนขาย
 * เงินก้อนเดียวจะไปโชว์เป็น "เงินของหมอ" ด้วย ทั้งที่ถูกหารเข้ากองไปแล้ว = นับสองรอบ
 *
 * ฝั่งที่ไม่รู้จัก (ช่วงที่ DB ใหม่กว่า app) และแถวที่ยังไม่มีธง goes_to_pool
 * จะถูกจัดเป็น "ผลงาน/เข้ากอง" — ไม่หล่นหายจากหน้าจอ และไม่อ้างว่าเป็นเงินของใคร
 */
export function splitSellers(rows: SellerRow[]): {
  /** คอมเข้ากองต้อนรับ — ตัวเลขรายคนคือผลงาน ไม่ใช่เงินที่ได้รับ */
  pooled: SellerRow[]
  /** คอมเป็นของหมอคนนั้นจริง — ตัวเลขรายคนคือเงินที่ได้รับ */
  therapistPaid: SellerRow[]
  pooledTotal: number
  therapistPaidTotal: number
} {
  // Number() สำคัญ: Supabase ส่ง numeric มาเป็นสตริง บวกตรง ๆ จะได้การต่อสตริง
  const byCommission = (a: SellerRow, b: SellerRow) =>
    Number(b.commission ?? 0) - Number(a.commission ?? 0)
  const sum = (list: SellerRow[]) =>
    list.reduce((s, r) => s + Number(r.commission ?? 0), 0)

  const pooled = rows.filter((r) => r.goes_to_pool !== false).sort(byCommission)
  const therapistPaid = rows.filter((r) => r.goes_to_pool === false).sort(byCommission)
  return {
    pooled,
    therapistPaid,
    pooledTotal: sum(pooled),
    therapistPaidTotal: sum(therapistPaid),
  }
}

export type SellerOption = {
  kind: SellerKind
  id: string
  name: string
  /** วันนั้นคนนี้ลงเข้างานไหม — ใช้ดันขึ้นหัวลิสต์ให้กดง่าย */
  worked: boolean
  /** ลาออก/ปิดชื่อไปแล้ว — ยังเลือกได้ (ใบเก่าเป็นของเขาจริง) แต่ไปอยู่ท้ายลิสต์ */
  retired: boolean
}

/**
 * ตัวเลือก "ใครเชียร์ขาย" โดยดันคนที่เข้างานวันนั้นขึ้นก่อน
 *
 * ระบบไม่เดาคนเชียร์เอง (ดูสเปกข้อ 3.2) — ลำดับนี้คือการช่วยให้คนกดง่าย
 * ไม่ใช่การเลือกให้ · คนที่ไม่ได้เข้างานวันนั้นยังอยู่ในลิสต์ เพราะใบที่คีย์ย้อนหลัง
 * อาจเป็นคนที่ลืมติ๊กเข้างาน
 *
 * **คนที่ลาออก/ปิดชื่อไปแล้วต้องอยู่ในลิสต์ด้วย** สำหรับหน้าตรวจสอบย้อนหลัง —
 * ใบเติมเงินของเดือนก่อน ๆ คนที่เชียร์ขายจริงอาจไม่อยู่กับร้านแล้ว ถ้าตัดเขาออก
 * เจ้าของร้านจะเหลือแค่สองทาง: ปล่อยว่างตลอดไป หรือกดชื่อคนที่ยังอยู่ (= คอมผิดคน)
 * ฐานข้อมูลรองรับอยู่แล้ว (view ไม่กรอง is_active/status) ขาดแต่ฝั่งหน้าจอ
 */
export function sellerOptions({
  staff,
  therapists,
  workedStaffIds,
  workedTherapistIds,
  topupDate,
}: {
  staff: { id: string; name: string; retired?: boolean }[]
  therapists: { id: string; name: string; retired?: boolean }[]
  workedStaffIds: string[]
  workedTherapistIds: string[]
  /**
   * วันของใบนั้น — ใบก่อน 1 ธ.ค. 2569 ไม่เสนอหมอนวดเลย เพราะฐานข้อมูลจะปฏิเสธ
   * (ตัวเลือกที่กดแล้วเด้งคือตัวเลือกที่หลอกคนกด) · ไม่ส่งมา = เสนอทุกคนตามเดิม
   */
  topupDate?: string
}): SellerOption[] {
  const allowTherapist = topupDate === undefined || therapistCommissionAllowed(topupDate)
  const all: SellerOption[] = [
    ...staff.map((s) => ({
      kind: "reception" as const,
      id: s.id,
      name: s.name,
      worked: workedStaffIds.includes(s.id),
      retired: Boolean(s.retired),
    })),
    ...(allowTherapist ? therapists : []).map((t) => ({
      kind: "therapist" as const,
      id: t.id,
      name: t.name,
      worked: workedTherapistIds.includes(t.id),
      retired: Boolean(t.retired),
    })),
  ]
  // เข้างานวันนั้น → คนที่ยังอยู่ → คนที่ออกไปแล้ว (คนที่เข้างานวันนั้นมาก่อนเสมอ
  // แม้ตอนนี้จะออกไปแล้ว เพราะวันนั้นเขาอยู่หน้าร้านจริง)
  return [
    ...all.filter((o) => o.worked),
    ...all.filter((o) => !o.worked && !o.retired),
    ...all.filter((o) => !o.worked && o.retired),
  ]
}

/**
 * แปลงค่าจาก <select> เป็นคนเชียร์ — "reception:<id>" / "therapist:<id>" / "" = ไม่ระบุ
 *
 * อยู่ใน lib ไม่ใช่ในไฟล์ "use client" เพราะทั้งหน้าตรวจสอบ (client) และ
 * server action ของฟอร์มเติมเงินต้องใช้ตัวเดียวกัน — และ server component
 * ห้าม import ค่า runtime จากไฟล์ "use client" (Next จะสลับเป็น proxy แล้วพังเงียบ ๆ)
 *
 * ค่าที่พาร์สไม่ได้ = ไม่ระบุ ไม่ใช่ error · ฟอร์มที่ส่งค่าเพี้ยนมาต้องไม่ทำให้
 * การเติมเงินของลูกค้าล้ม เพราะคอมเป็นเรื่องรองจากการรับเงิน
 */
export function parseSellerValue(
  value: string | null | undefined
): { kind: SellerKind; id: string } | null {
  const [kind, id] = (value ?? "").split(":")
  if (kind !== "reception" && kind !== "therapist") return null
  // ต้องเป็น uuid จริง ไม่ใช่แค่ "มีอะไรสักอย่าง" — ถ้าปล่อยค่าเพี้ยนผ่านไปถึง insert
  // ฐานข้อมูลจะปฏิเสธทั้งใบ แปลว่าการเติมเงินของลูกค้าล้มเพราะช่องคอมที่ไม่บังคับ
  if (!UUID_RE.test(id ?? "")) return null
  return { kind, id }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * แปลง error ของฐานข้อมูลเป็นภาษาคนหน้าเคาน์เตอร์ (แบบเดียวกับ fileOvertimeError)
 *
 * ด่าน check ทั้งสองตัวคืน 23514 เหมือนกัน จึงต้องแยกด้วยชื่อ constraint ในข้อความ
 * ไม่ใช่ด้วยรหัสเพียว ๆ — ไม่งั้นคนกดจะได้คำแนะนำผิดเรื่อง
 */
export function setSellerError(code: string | undefined, message: string): string {
  if (code === "23514" && message.includes("therapist_seller_start")) {
    return "ใบก่อน 1 ธ.ค. 2569 ให้คอมหมอนวดไม่ได้ — หมอนวดเริ่มมีสิทธิ์เดือน ธ.ค."
  }
  if (code === "23514" && message.includes("one_seller")) {
    return "ใบเดียวมีคนเชียร์ได้คนเดียว"
  }
  return message || "บันทึกคนเชียร์ขายไม่สำเร็จ"
}

/** แถวจาก view v_package_pool_share (numeric จาก Supabase มาเป็นสตริง) */
export type PoolShareRow = {
  staff_id: string
  name: string | null
  days: number
  share: number
}

/**
 * เรียงส่วนแบ่งกอง: มาทำงานมากก่อน เท่ากันเรียงตามชื่อ
 *
 * เรียง "วันมากก่อน" ไม่ใช่ "เงินมากก่อน" โดยเจตนา เพราะเงินมาจากวัน — ถ้าเรียงตามเงิน
 * แล้ววันหนึ่งเศษปัดทำให้คนที่มาน้อยกว่าได้เงินมากกว่า 1 บาท ลำดับบนจอจะสลับ
 * โดยที่ไม่มีใครเข้าใจว่าทำไม · ไม่แก้ array เดิม (หน้าจออ่าน props ตัวเดียวกันซ้ำได้)
 */
export function sortPoolShares(rows: PoolShareRow[]): PoolShareRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.days ?? 0) - Number(a.days ?? 0) ||
      (a.name ?? "").localeCompare(b.name ?? "", "th")
  )
}

/** ผลรวมส่วนแบ่งที่แจกไปแล้ว — Number() เสมอ เพราะ numeric ของ Supabase มาเป็นสตริง */
export function poolShareTotal(rows: PoolShareRow[]): number {
  return rows.reduce((s, r) => s + Number(r.share ?? 0), 0)
}

/** วันทำงานรวมของคนที่ร่วมแบ่ง = ตัวหารของเดือนนั้น */
export function poolShareDays(rows: PoolShareRow[]): number {
  return rows.reduce((s, r) => s + Number(r.days ?? 0), 0)
}
