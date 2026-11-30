/**
 * ตรรกะคอมแพ็กเกจสมาชิกฝั่งหน้าจอ — จัดกลุ่มคนขายและเรียงตัวเลือกคนเชียร์
 *
 * ⚠️ ที่นี่ไม่มีอัตรา 3% และไม่มีการคูณเงินแม้แต่ที่เดียว — คอมคิดใน SQL
 * ที่ฟังก์ชัน package_commission ตัวเดียว (ดู migration 20261201120000)
 * ฝั่งนี้บวกเฉพาะยอดที่ view คิดมาแล้ว
 * ดู docs/superpowers/specs/2026-11-30-package-commission-design.md
 */

export type SellerKind = "reception" | "therapist"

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
}

/**
 * ตัวเลือก "ใครเชียร์ขาย" โดยดันคนที่เข้างานวันนั้นขึ้นก่อน
 *
 * ระบบไม่เดาคนเชียร์เอง (ดูสเปกข้อ 3.2) — ลำดับนี้คือการช่วยให้คนกดง่าย
 * ไม่ใช่การเลือกให้ · คนที่ไม่ได้เข้างานวันนั้นยังอยู่ในลิสต์ เพราะใบที่คีย์ย้อนหลัง
 * อาจเป็นคนที่ลืมติ๊กเข้างาน
 */
export function sellerOptions({
  staff,
  therapists,
  workedStaffIds,
  workedTherapistIds,
}: {
  staff: { id: string; name: string }[]
  therapists: { id: string; name: string }[]
  workedStaffIds: string[]
  workedTherapistIds: string[]
}): SellerOption[] {
  const all: SellerOption[] = [
    ...staff.map((s) => ({
      kind: "reception" as const,
      id: s.id,
      name: s.name,
      worked: workedStaffIds.includes(s.id),
    })),
    ...therapists.map((t) => ({
      kind: "therapist" as const,
      id: t.id,
      name: t.name,
      worked: workedTherapistIds.includes(t.id),
    })),
  ]
  return [...all.filter((o) => o.worked), ...all.filter((o) => !o.worked)]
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
  if ((kind === "reception" || kind === "therapist") && id) return { kind, id }
  return null
}
