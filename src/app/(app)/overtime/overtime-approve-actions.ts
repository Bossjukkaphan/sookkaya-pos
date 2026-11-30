"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { todayInShopTz } from "@/lib/datetime"
import { canEditExpenseOn } from "@/lib/accounting-window"

type Result = { ok: true } | { ok: false; error: string }

/**
 * เจ้าของร้านตัดสินใบ OT — อนุมัติหรือไม่อนุมัติ
 *
 * ด่านสิทธิ์มีสองชั้น: ตรงนี้ (ข้อความอ่านรู้เรื่อง) และ RLS policy overtime_update_admin
 * (ตัวกันจริงที่ทำงานกับทุกทางที่เขียนลงตาราง)
 *
 * `.eq("status", "pending")` คือตัวกันการกดพร้อมกันสองเครื่อง — คนที่สองจะอัปเดต 0 แถว
 * แล้วได้ข้อความว่าใบนี้ถูกตัดสินไปแล้ว ไม่ใช่เขียนทับคำตัดสินของคนแรกเงียบ ๆ
 *
 * การ "อนุมัติ" เท่านั้นที่ติดหน้าต่างปิดงบ เพราะมันเพิ่มเงินเข้าเดือนนั้นจริง
 * การ "ไม่อนุมัติ" ปล่อยทำได้ตลอด — ใบ pending ไม่เคยถูกนับเป็นเงินอยู่แล้ว
 */
export async function decideOvertime(id: string, approve: boolean): Promise<Result> {
  if (!id) return { ok: false, error: "ไม่รู้ว่าใบไหน" }

  const me = await getMyProfile()
  if (!me || me.role !== "admin") {
    return { ok: false, error: "เฉพาะเจ้าของร้านเท่านั้น" }
  }

  const supabase = await createClient()
  const { data: row } = await supabase
    .from("overtime_requests")
    .select("id, work_date, status")
    .eq("id", id)
    .maybeSingle()
  if (!row) return { ok: false, error: "ไม่พบใบนี้" }
  if (row.status !== "pending") return { ok: false, error: "ใบนี้ถูกตัดสินไปแล้ว" }

  if (approve && !canEditExpenseOn(row.work_date, todayInShopTz())) {
    return {
      ok: false,
      error: "อนุมัติไม่ได้ — เดือนของวันนั้นปิดงบไปแล้ว ยอดเดือนที่ส่งออกไปต้องไม่ขยับ",
    }
  }

  const { data: updated, error } = await supabase
    .from("overtime_requests")
    .update({
      status: approve ? "approved" : "rejected",
      decided_by: me.full_name ?? me.email ?? null,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!updated || updated.length === 0) {
    return { ok: false, error: "ใบนี้ถูกตัดสินไปแล้ว หรือสิทธิ์ไม่พอ" }
  }

  revalidatePath("/overtime")
  revalidatePath("/checkin")
  revalidatePath("/commission") // ยอดคาดหวังเงินเดือนของเดือนนั้นขยับตาม
  revalidatePath("/team")
  return { ok: true }
}
