"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { todayInShopTz } from "@/lib/datetime"
import { canEditExpenseOn } from "@/lib/accounting-window"

type Result = { ok: true } | { ok: false; error: string }

/**
 * เจ้าของร้านตัดสินใบ OT — อนุมัติหรือไม่อนุมัติ และ "เปลี่ยนคำตัดสิน" ได้
 *
 * ที่ต้องเปลี่ยนคำตัดสินได้: ปุ่มอนุมัติกับไม่อนุมัติอยู่ติดกันบนมือถือ กดพลาดหนึ่งที
 * แล้วถ้าใบกลายเป็น rejected ตายตัว จะไม่มีทางแก้ในแอปเลย — พนักงานแจ้งใหม่ก็ไม่ได้
 * (ชน unique คนละวันละใบ) ผู้จัดการลบก็ไม่ได้ (RLS ให้ลบได้แค่ใบ pending)
 * 100 ฿ ของวันนั้นจะหายไปจนกว่าจะมีคนเปิด SQL editor
 *
 * ด่านสิทธิ์มีสองชั้น: ตรงนี้ (ข้อความอ่านรู้เรื่อง) และ RLS policy overtime_update_admin
 * (ตัวกันจริงที่ทำงานกับทุกทางที่เขียนลงตาราง)
 *
 * `.neq("status", target)` คือตัวกันการกดพร้อมกันสองเครื่อง — คนที่สองจะอัปเดต 0 แถว
 * แล้วได้ข้อความว่าใบนี้ถูกตัดสินไปแล้ว ไม่ใช่เขียนทับคำตัดสินของคนแรกเงียบ ๆ
 *
 * หน้าต่างปิดงบใช้เมื่อ "เงินขยับ" — ทั้งการอนุมัติ (เพิ่มเงินเข้าเดือนนั้น)
 * และการถอนคำอนุมัติ (ดึงเงินออกจากเดือนที่อาจรายงานไปแล้ว)
 * ส่วนการไม่อนุมัติใบ pending ปล่อยทำได้ตลอด — ใบ pending ไม่เคยถูกนับเป็นเงิน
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

  const target = approve ? "approved" : "rejected"
  if (row.status === target) return { ok: false, error: "ใบนี้ถูกตัดสินไปแล้ว" }

  const moneyMoves = target === "approved" || row.status === "approved"
  if (moneyMoves && !canEditExpenseOn(row.work_date, todayInShopTz())) {
    return {
      ok: false,
      error: "แก้ไม่ได้ — เดือนของวันนั้นปิดงบไปแล้ว ยอดเดือนที่ส่งออกไปต้องไม่ขยับ",
    }
  }

  const { data: updated, error } = await supabase
    .from("overtime_requests")
    .update({
      status: target,
      decided_by: me.full_name ?? me.email ?? null,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("status", target)
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!updated || updated.length === 0) {
    return { ok: false, error: "ใบนี้ถูกตัดสินไปแล้ว หรือสิทธิ์ไม่พอ" }
  }

  revalidatePath("/overtime")
  revalidatePath("/checkin")
  revalidatePath("/commission") // ยอดคาดหวังเงินเดือนของเดือนนั้นขยับตาม
  revalidatePath("/team")
  revalidatePath("/team/[id]", "page") // ยอด OT โชว์ในหน้ารายได้รายคนด้วย
  return { ok: true }
}
