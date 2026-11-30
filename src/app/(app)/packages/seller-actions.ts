"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { setSellerError } from "@/lib/package-commission"

type Result = { ok: true } | { ok: false; error: string }

/**
 * ระบุ/แก้ "ใครเชียร์ขาย" ของใบเติมเงิน — ย้อนหลังได้ไม่จำกัดเดือน
 *
 * ไม่ล็อกเดือนโดยเจตนา ตรงกับที่เจ้าของร้านตัดสินไว้แล้วสำหรับใบเติมเงิน
 * (14 ส.ค. 2569 — เติมเงินมีน้อยและมักเจอที่ผิดตอนกระทบยอดข้ามเดือน ถ้าล็อกจะแก้ไม่ได้เลย)
 * และเพราะของเก่าทั้ง 154 ใบยังไม่มีใครระบุไว้ ถ้าล็อกเดือนก็เติมย้อนหลังไม่ได้เลย
 *
 * เขียนสองคอลัมน์ในคำสั่งเดียวเสมอ (ฝั่งที่เลือก + ล้างอีกฝั่ง) ไม่งั้นใบที่เคยตั้ง
 * อีกฝั่งไว้จะชน check member_topups_one_seller
 */
export async function setTopupSeller(
  topupId: string,
  seller: { kind: "reception" | "therapist"; id: string } | null
): Promise<Result> {
  if (!topupId) return { ok: false, error: "ไม่รู้ว่าใบไหน" }

  const me = await getMyProfile()
  if (!me || !["admin", "manager"].includes(me.role)) {
    return { ok: false, error: "ไม่มีสิทธิ์แก้คนเชียร์ขาย" }
  }
  if (seller && !seller.id) return { ok: false, error: "ไม่รู้ว่าเป็นคอมของใคร" }

  const supabase = await createClient()
  const { data: topup } = await supabase
    .from("member_topups")
    .select("id, customer_id")
    .eq("id", topupId)
    .maybeSingle()
  if (!topup) return { ok: false, error: "ไม่พบใบเติมเงินนี้" }

  const { data: updated, error } = await supabase
    .from("member_topups")
    .update({
      sold_by_staff_id: seller?.kind === "reception" ? seller.id : null,
      sold_by_therapist_id: seller?.kind === "therapist" ? seller.id : null,
      edited_by: me.full_name ?? me.email ?? null,
      edited_at: new Date().toISOString(),
    })
    .eq("id", topupId)
    .select("id")
  if (error) return { ok: false, error: setSellerError(error.code, error.message) }
  // อัปเดต 0 แถวแต่ไม่มี error = RLS ปิดเงียบ หรือใบถูกลบไปก่อน
  // ห้ามบอกว่าสำเร็จ ไม่งั้นหน้าจอโกหกว่าคอมถูกผูกแล้ว
  if (!updated || updated.length === 0) {
    return { ok: false, error: "แก้ไม่สำเร็จ — สิทธิ์ไม่พอหรือใบนี้ถูกลบไปแล้ว" }
  }

  revalidatePath("/packages")
  revalidatePath("/members")
  revalidatePath("/team")
  revalidatePath("/team/[id]", "page") // หน้ารายได้รายคนโชว์คอมแพ็กเกจของคนนั้น
  revalidatePath(`/customers/${topup.customer_id}`)
  return { ok: true }
}
