"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { todayInShopTz } from "@/lib/datetime"
import { canFileOvertime, fileOvertimeError } from "@/lib/overtime"
import { overtimePushPayload } from "@/lib/push-message"
import { sendPushToAdmins } from "@/lib/web-push-send"

type Result = { ok: true } | { ok: false; error: string }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function refresh() {
  revalidatePath("/checkin")
  revalidatePath("/overtime")
}

/**
 * พนักงานแจ้ง OT ของวันนั้น (กรอกจากเครื่องหน้าร้าน ระบุชื่อคนที่ทำ)
 *
 * ไม่รับชั่วโมง/เรตจากหน้าจอเลย — trigger ในฐานข้อมูลเติมจาก settings ให้
 * (สูตรเงินอยู่ที่เดียว ดู migration 20261201100000) ถ้ารับมาจากหน้าจอ
 * ใครแก้ request ก็กำหนดค่าแรงตัวเองได้
 *
 * ด่านที่นี่เป็นชั้นบอกเหตุผลเป็นภาษาคน · ตัวกันจริงคือ trigger + constraint + RLS
 */
export async function fileOvertime(workDate: string, staffId: string): Promise<Result> {
  if (!DATE_RE.test(workDate)) return { ok: false, error: "วันที่ไม่ถูกต้อง" }
  if (!staffId) return { ok: false, error: "ไม่รู้ว่าเป็น OT ของใคร" }

  const me = await getMyProfile()
  if (!me || !["admin", "manager"].includes(me.role)) {
    return { ok: false, error: "ไม่มีสิทธิ์แจ้ง OT" }
  }

  const supabase = await createClient()
  const [{ data: att }, { data: existing }] = await Promise.all([
    supabase
      .from("attendance")
      .select("id")
      .eq("work_date", workDate)
      .eq("staff_id", staffId)
      .maybeSingle(),
    supabase
      .from("overtime_requests")
      .select("id")
      .eq("work_date", workDate)
      .eq("staff_id", staffId)
      .maybeSingle(),
  ])

  const why = canFileOvertime({
    checkedInAsStaff: Boolean(att),
    existing: Boolean(existing),
    workDate,
    today: todayInShopTz(),
  })
  if (why) return { ok: false, error: why }

  const { data: created, error } = await supabase
    .from("overtime_requests")
    .insert({
      staff_id: staffId,
      work_date: workDate,
      requested_by: me.full_name ?? me.email ?? null,
    })
    .select("id")
    .maybeSingle()
  // ชน constraint ให้ข้อความอังกฤษดิบ ต้องแปลก่อนส่งขึ้นหน้าจอ
  if (error) return { ok: false, error: fileOvertimeError(error.code, error.message) }
  // insert ผ่านแต่ไม่ได้แถวคืน = RLS ปิดเงียบ ต้องไม่บอกว่าสำเร็จ
  if (!created) return { ok: false, error: "แจ้ง OT ไม่สำเร็จ — สิทธิ์ไม่พอ" }

  // ยอดเงินอ่านจาก view ที่คิดมาแล้ว ไม่คูณเองที่นี่
  const { data: row } = await supabase
    .from("v_overtime")
    .select("staff_name, amount")
    .eq("id", created.id)
    .maybeSingle()

  // คนเดียวที่อนุมัติได้คือเจ้าของร้าน จึงเตือนเฉพาะเครื่องของเขา
  // ส่งไม่ได้ก็ไม่ทำให้การแจ้ง OT ล้ม (sendPushToAdmins ไม่ throw อยู่แล้ว)
  await sendPushToAdmins(
    overtimePushPayload({
      staffName: row?.staff_name ?? "",
      workDate,
      amount: Number(row?.amount ?? 0),
      requestId: created.id,
    })
  )

  refresh()
  return { ok: true }
}

/**
 * ยกเลิกใบที่กรอกผิด — ได้เฉพาะใบที่ยังไม่ถูกตัดสิน
 *
 * RLS ยอมให้ admin ลบได้ทุกใบ (รวมใบที่อนุมัติแล้ว) ซึ่งจะเป็นการดึงเงินออกจาก
 * เดือนที่อาจรายงานไปแล้วโดยไม่เหลือร่องรอย — ต่างจากการ "ไม่อนุมัติ" ที่แถวยังอยู่
 * ด่าน status ตรงนี้จึงไม่ใช่ของซ้ำซ้อน มันคือสิ่งที่ RLS ไม่ได้กัน
 */
export async function cancelOvertime(id: string): Promise<Result> {
  if (!id) return { ok: false, error: "ไม่รู้ว่าใบไหน" }
  const me = await getMyProfile()
  if (!me || !["admin", "manager"].includes(me.role)) {
    return { ok: false, error: "ไม่มีสิทธิ์ยกเลิก OT" }
  }

  const supabase = await createClient()
  const { data: row } = await supabase
    .from("overtime_requests")
    .select("id, status")
    .eq("id", id)
    .maybeSingle()
  if (!row) return { ok: false, error: "ไม่พบใบนี้" }
  if (row.status !== "pending") {
    return {
      ok: false,
      error: "ใบนี้ถูกตัดสินไปแล้ว ยกเลิกไม่ได้ — ถ้าต้องแก้ ให้เปลี่ยนคำตัดสินในหน้าอนุมัติ OT",
    }
  }

  const { data: deleted, error } = await supabase
    .from("overtime_requests")
    .delete()
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
  if (error) return { ok: false, error: error.message }
  if (!deleted || deleted.length === 0) {
    return { ok: false, error: "ยกเลิกไม่สำเร็จ — ใบนี้ถูกตัดสินไปแล้วหรือสิทธิ์ไม่พอ" }
  }

  refresh()
  return { ok: true }
}
