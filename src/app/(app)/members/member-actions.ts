"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { addMonths, todayInShopTz } from "@/lib/datetime"
import { MEMBER_TIERS, REAL_MONEY_METHODS } from "@/lib/constants"
import { pointExpiryDate, pointsForBaht } from "@/lib/points"
import { parseSellerValue } from "@/lib/package-commission"
import { getMyProfile } from "@/lib/auth"

export type TopupResult = { ok: true } | { ok: false; error: string }

export async function createTopup(formData: FormData): Promise<TopupResult> {
  const supabase = await createClient()

  const customerId = String(formData.get("customer_id") ?? "").trim()
  const tierName = String(formData.get("tier") ?? "")
  const paymentMethod = String(formData.get("payment_method") ?? "")

  if (!customerId) return { ok: false, error: "กรุณาเลือกลูกค้า" }

  const tier = MEMBER_TIERS.find((t) => t.tier === tierName)
  if (!tier) return { ok: false, error: "กรุณาเลือกแพ็กเกจสมาชิก" }

  if (!(REAL_MONEY_METHODS as readonly string[]).includes(paymentMethod)) {
    return { ok: false, error: "กรุณาเลือกช่องทางชำระเงิน" }
  }

  const topupDate = todayInShopTz()

  // ใครเชียร์ขายใบนี้ (ไม่บังคับ) — ค่าที่พาร์สไม่ได้ถือว่า "ยังไม่ระบุ" ไม่ใช่ error
  // เพราะคอมเป็นเรื่องรองจากการรับเงิน การเติมเงินของลูกค้าต้องสำเร็จเสมอ
  // เติมย้อนหลังได้ทีหลังที่หน้า /packages
  const seller = parseSellerValue(String(formData.get("sold_by") ?? ""))

  const { data: topup, error } = await supabase
    .from("member_topups")
    .insert({
      topup_date: topupDate,
      customer_id: customerId,
      tier: tier.tier,
      payment_method: paymentMethod,
      cash_received: tier.cash,
      credit_added: tier.credit,
      bonus_added: tier.bonus,
      expiry_date: addMonths(topupDate, tier.months),
      notes: String(formData.get("notes") ?? "").trim() || null,
      sold_by_staff_id: seller?.kind === "reception" ? seller.id : null,
      sold_by_therapist_id: seller?.kind === "therapist" ? seller.id : null,
    })
    .select("id")
    .single()

  if (error) return { ok: false, error: `บันทึกไม่สำเร็จ: ${error.message}` }

  // แต้มสะสมจากเงินสดรับจริงตอนเติม (ตอนใช้เครดิตจ่ายจะไม่ได้แต้มซ้ำ)
  // ลบใบเติม → แต้มหายเองผ่าน FK cascade · แต้มเป็นของแถม พลาดไม่กระทบใบเติม
  const topupPoints = pointsForBaht(tier.cash)
  if (topup && topupPoints > 0) {
    await supabase.from("point_transactions").insert({
      customer_id: customerId,
      delta: topupPoints,
      reason: "แต้มจากเติมเงินสมาชิก",
      topup_id: topup.id,
      expires_at: pointExpiryDate(topupDate),
    })
  }

  // ลูกค้าที่เติมเงินแล้วถือเป็นสมาชิก
  await supabase
    .from("customers")
    .update({ customer_type: "สมาชิก" })
    .eq("id", customerId)

  revalidatePath("/members")
  revalidatePath("/packages") // ยอดคอมแพ็กเกจของเดือนนี้ขยับตาม
  revalidatePath(`/customers/${customerId}`)
  return { ok: true }
}

/**
 * ลบใบเติมเงิน (คีย์ผิด/ลูกค้าเปลี่ยนใจ เช่นเปลี่ยน 5,000 → 10,000: ลบใบเดิมแล้วเติมใหม่)
 * กันสองเรื่อง: เดือนที่ปิดงบแล้วห้ามแตะ · เครดิตที่ลูกค้าใช้ไปแล้วดึงคืนไม่ได้
 */
export async function deleteTopup(
  id: string,
  confirmShorten = false
): Promise<TopupResult> {
  const supabase = await createClient()

  const { data: topup } = await supabase
    .from("member_topups")
    .select("id, topup_date, customer_id, credit_added, cash_received")
    .eq("id", id)
    .maybeSingle()
  if (!topup) return { ok: false, error: "ไม่พบใบเติมเงินนี้" }

  if (topup.topup_date.slice(0, 7) !== todayInShopTz().slice(0, 7)) {
    return { ok: false, error: "ลบได้เฉพาะใบเติมเงินของเดือนปัจจุบัน (เดือนก่อนปิดงบแล้ว)" }
  }

  // ถ้าเครดิตคงเหลือปัจจุบันน้อยกว่าเครดิตของใบนี้ = ส่วนหนึ่งถูกใช้จ่ายไปแล้ว
  // ลบทั้งใบจะทำยอดคงเหลือติดลบ — ให้ไปลบบิลที่ใช้เครดิตก่อน (หรือปล่อยไว้)
  const { data: balance } = await supabase
    .from("member_balances")
    .select("credit_balance")
    .eq("customer_id", topup.customer_id)
    .maybeSingle()
  const remaining = Number(balance?.credit_balance ?? 0)
  if (remaining < Number(topup.credit_added)) {
    return {
      ok: false,
      error: `ลบไม่ได้ — เครดิตจากใบนี้ถูกใช้ไปแล้วบางส่วน (คงเหลือ ${remaining} จาก ${topup.credit_added} บาท) ต้องลบบิลที่จ่ายด้วยเครดิตของลูกค้าคนนี้ก่อน`,
    }
  }

  // ลบใบที่ถือวันหมดอายุไกลสุดอยู่ = วันหมดอายุของทั้งกระปุกจะถอยหลัง
  // ลูกค้าอาจกลายเป็นหมดอายุทันที ต้องบอกให้รู้ตัวก่อน ไม่ใช่ให้ไปเจอเอาตอนลูกค้ามาถึงร้าน
  const { data: expiries } = await supabase
    .from("member_topups")
    .select("id, expiry_date")
    .eq("customer_id", topup.customer_id)
  const rows = expiries ?? []
  const furthestOf = (list: typeof rows) =>
    list.reduce<string | null>(
      (max, r) => (max === null || String(r.expiry_date) > max ? String(r.expiry_date) : max),
      null
    )
  const expiryNow = furthestOf(rows)
  const expiryAfter = furthestOf(rows.filter((r) => r.id !== id))
  if (expiryNow !== null && expiryAfter !== expiryNow && !confirmShorten) {
    return {
      ok: false,
      error: `ลบใบนี้จะทำให้วันหมดอายุเครดิตถอยจาก ${expiryNow} เป็น ${expiryAfter ?? "ไม่มีเครดิตเหลือเลย"} — ถ้าแน่ใจให้กดยืนยันอีกครั้ง`,
    }
  }

  const { error } = await supabase.from("member_topups").delete().eq("id", id)
  if (error) return { ok: false, error: error.message }

  revalidatePath("/members")
  revalidatePath("/today")
  revalidatePath("/reports")
  revalidatePath("/packages") // ลบใบ = คอมของใบนั้นหายตาม ยอดเดือนต้องขยับทันที
  revalidatePath(`/customers/${topup.customer_id}`)
  return { ok: true }
}

/**
 * แก้ช่องทางชำระเงินของใบเติมเงิน — เขียนคอลัมน์เดียว ไม่แตะยอดเงินหรือวันหมดอายุ
 *
 * ปลอดภัยเพราะไม่มีสูตรไหนในระบบอ่าน payment_method ไปคำนวณเครดิต
 * ยอดคงเหลือของลูกค้าจึงนิ่งสนิทหลังแก้
 *
 * **ไม่ล็อกเดือน** ต่างจาก deleteTopup เพราะช่องทางไม่ทำให้ยอดรวมขยับสักบาท
 * มีแต่ทำให้เดือนที่ปิดไปแล้วถูกต้องขึ้น (เคสจริง: ใบของ "โบว36" 10 ส.ค. 2026 คีย์เป็น
 * QR Code ทั้งที่ลูกค้ารูดบัตร กว่าจะรู้ตัวคือตอนเอาไปเทียบกับ ThaiHand)
 * ที่ตามรอยได้คือ edited_by / edited_at
 *
 * ถ้าจำนวนเงินผิด ห้ามแก้ที่นี่ — ให้ลบใบเดิมแล้วเติมใหม่ผ่าน deleteTopup
 * ซึ่งมีกันชนเรื่องเดือนปิดงบ เครดิตที่ถูกใช้ไปแล้ว และวันหมดอายุที่จะถอยหลัง
 */
export async function updateTopupPaymentMethod(
  id: string,
  method: string
): Promise<TopupResult> {
  if (!(REAL_MONEY_METHODS as readonly string[]).includes(method)) {
    return { ok: false, error: `ช่องทางต้องเป็น ${REAL_MONEY_METHODS.join(" / ")}` }
  }

  const supabase = await createClient()

  const { data: topup } = await supabase
    .from("member_topups")
    .select("id, customer_id")
    .eq("id", id)
    .maybeSingle()
  if (!topup) return { ok: false, error: "ไม่พบใบเติมเงินนี้" }

  const staff = await getMyProfile()
  const { data: updated, error } = await supabase
    .from("member_topups")
    .update({
      payment_method: method,
      edited_by: staff?.full_name ?? null,
      edited_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  // อัปเดต 0 แถวแต่ไม่มี error = สิทธิ์ไม่พอ (RLS ปิดเงียบ) หรือใบถูกลบไปก่อน
  // ถ้าไม่ดักตรงนี้ หน้าจอจะขึ้นว่าสำเร็จทั้งที่ไม่มีอะไรเปลี่ยน ซึ่งเป็นความผิดพลาดแบบเดียว
  // กับที่ระบบนี้ตั้งใจกำจัด
  if (!updated) {
    return { ok: false, error: "แก้ไม่สำเร็จ — สิทธิ์ไม่พอหรือใบเติมเงินนี้ถูกลบไปแล้ว" }
  }

  revalidatePath("/members")
  revalidatePath("/today")
  revalidatePath("/reports")
  revalidatePath(`/customers/${topup.customer_id}`)
  return { ok: true }
}
