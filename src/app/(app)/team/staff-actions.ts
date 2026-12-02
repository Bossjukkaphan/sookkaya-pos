"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"

/**
 * แก้เงินเดือนตั้งต้น + สถานะยังทำงานของพนักงานประจำ
 *
 * เงินเดือนอยู่ในตาราง staff_pay ที่ RLS เปิดให้เฉพาะ admin (ดู migration
 * 20261130100000) ส่วน is_active อยู่ใน staff_members ซึ่งเปิดกว้างเพราะหน้าเช็คอินต้องใช้
 * ยอดคาดหวังตอนยืนยันการจ่ายอ่านผ่าน staff_salary_expected() (ดู payout-amounts.ts)
 * ปิด is_active = ลาออก → หลุดจากยอดคาดหวังเดือนถัดไปเอง งวดเก่าไม่กระทบเพราะยอดถูกแช่แข็งแล้ว
 *
 * เฉพาะเจ้าของร้าน: บัญชี manager คือบัญชีที่พนักงานหน้าร้านใช้ร่วมกัน จึงต้องแก้เงินเดือนไม่ได้
 * RLS ของ staff_pay กันไว้อีกชั้นอยู่แล้ว ด่านตรงนี้มีไว้ให้ข้อความ error อ่านรู้เรื่อง
 */
export async function updateStaffMember(
  id: string,
  input: { baseSalary: number; isActive: boolean; sharesPackagePool: boolean }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getMyProfile()
  if (!me || me.role !== "admin") {
    return { ok: false, error: "เฉพาะเจ้าของร้านเท่านั้น" }
  }
  if (!Number.isFinite(input.baseSalary) || input.baseSalary < 0) {
    return { ok: false, error: "เงินเดือนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" }
  }

  const supabase = await createClient()

  // เขียนสองตาราง ไม่ได้อยู่ทรานแซกชันเดียว จึงเรียงให้ก้อนที่เสียหายน้อยกว่าไปก่อน
  // และถ้าก้อนที่สองล้ม ต้องบอกตรง ๆ ว่าอะไรถูกบันทึกไปแล้ว ห้ามบอกแค่ "ไม่สำเร็จ"
  // ไม่งั้นผู้ใช้จะเข้าใจว่าไม่มีอะไรเปลี่ยน ทั้งที่สถานะเปลี่ยนไปแล้วครึ่งเดียว
  const { error: payErr } = await supabase.from("staff_pay").upsert(
    {
      staff_id: id,
      base_salary: input.baseSalary,
      updated_at: new Date().toISOString(),
      updated_by: me.full_name ?? me.email ?? null,
    },
    { onConflict: "staff_id" }
  )
  if (payErr) return { ok: false, error: `บันทึกเงินเดือนไม่สำเร็จ ยังไม่มีอะไรเปลี่ยน (${payErr.message})` }

  const { data: updated, error } = await supabase
    .from("staff_members")
    .update({ is_active: input.isActive, shares_package_pool: input.sharesPackagePool })
    .eq("id", id)
    .select("id")
  if (error)
    return {
      ok: false,
      error: `เงินเดือนบันทึกแล้ว แต่เปลี่ยนสถานะ "ยังทำงาน" ไม่สำเร็จ (${error.message})`,
    }
  if (!updated || updated.length === 0)
    return { ok: false, error: 'เงินเดือนบันทึกแล้ว แต่ไม่พบพนักงานคนนี้ให้เปลี่ยนสถานะ' }

  revalidatePath("/team")
  revalidatePath("/commission") // ยอดคาดหวังงวดเงินเดือนเปลี่ยนตาม
  revalidatePath("/packages") // ตัวหารของกองคอมเปลี่ยนเมื่อ "แบ่งคอม" เปลี่ยน
  revalidatePath("/team/[id]", "page") // ส่วนแบ่งของทุกคนในกองขยับตามตัวหาร
  return { ok: true }
}
