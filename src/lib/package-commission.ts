/**
 * ตรรกะคอมแพ็กเกจสมาชิกฝั่งหน้าจอ — จัดกลุ่มคนขายและเรียงตัวเลือกคนเชียร์
 *
 * ⚠️ ที่นี่ไม่มีอัตรา 3% และไม่มีการคูณเงินแม้แต่ที่เดียว — คอมคิดใน SQL
 * ที่ฟังก์ชัน package_commission ตัวเดียว (ดู migration 20261201120000)
 * ฝั่งนี้บวกเฉพาะยอดที่ view คิดมาแล้ว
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
 * แยกคนขายเป็นหน้าบ้าน/หลังบ้าน เรียงคอมมากก่อน พร้อมยอดรวมของแต่ละฝั่ง
 *
 * ฝั่งที่ไม่รู้จัก (ช่วงที่ DB ใหม่กว่า app) จะไม่เข้ากลุ่มไหนเลย — ตั้งใจให้เงียบ
 * แต่ไม่พัง · ยอดที่หายจากหน้าจอแบบนี้จะถูกด่านกระทบยอด
 * package_month_totals_mismatch จับได้ เพราะผลรวมรายคนจะไม่เท่ายอดของเดือน
 */
export function splitSellers(rows: SellerRow[]): {
  reception: SellerRow[]
  therapist: SellerRow[]
  receptionTotal: number
  therapistTotal: number
} {
  // Number() สำคัญ: Supabase ส่ง numeric มาเป็นสตริง บวกตรง ๆ จะได้การต่อสตริง
  const byCommission = (a: SellerRow, b: SellerRow) =>
    Number(b.commission ?? 0) - Number(a.commission ?? 0)
  const sum = (list: SellerRow[]) =>
    list.reduce((s, r) => s + Number(r.commission ?? 0), 0)

  const reception = rows.filter((r) => r.seller_kind === "reception").sort(byCommission)
  const therapist = rows.filter((r) => r.seller_kind === "therapist").sort(byCommission)
  return {
    reception,
    therapist,
    receptionTotal: sum(reception),
    therapistTotal: sum(therapist),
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
