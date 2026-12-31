import { NextResponse, type NextRequest } from "next/server"

import { cronRequestAuthorized, triggerSourceOf } from "@/lib/cron-auth"
import { todayInShopTz } from "@/lib/datetime"
import { pushLineMessage } from "@/lib/line"
import { msgPosReconcile, parseReconcileReport } from "@/lib/pos-reconcile"
import { createServiceClient } from "@/lib/supabase/service"
import { sendPushToStaff } from "@/lib/web-push-send"

const JOB = "pos-reconcile"

/** ส่งผลเทียบ SOOKKAYA กับ Thaihand ทางแชทส่วนตัวผ่าน OA ร้าน
 *
 *  ปลายทางมาจาก pos_reconcile_recipients ที่ is_active เท่านั้น — จงใจไม่รับผู้รับหรือ
 *  ข้อความจาก query string เพราะ token ตัวนี้คือบัญชีที่คุยกับลูกค้าทั้งร้าน
 *
 *  21:50 มีผลแล้วส่ง ยังไม่มีให้รอ · 22:10 (?final=1) ยังไม่มีผล = แจ้งว่ายังไม่ได้ตรวจ
 *  ?dry=1 คืนข้อความที่จะส่งโดยไม่ส่งจริง */
export async function GET(request: NextRequest) {
  const supabase = createServiceClient()
  if (!(await cronRequestAuthorized(supabase, request.headers.get("authorization")))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const params = request.nextUrl.searchParams
  const source = triggerSourceOf(params.get("source"))
  const today = todayInShopTz()

  const [reportRes, recipientsRes] = await Promise.all([
    supabase
      .from("pos_reconcile_reports")
      .select("status, service_count, issues, checked")
      .eq("report_date", today)
      .maybeSingle(),
    supabase.from("pos_reconcile_recipients").select("line_user_id").eq("is_active", true),
  ])
  const queryError = reportRes.error ?? recipientsRes.error
  if (queryError) {
    console.error("pos-reconcile query failed", queryError.message)
    return NextResponse.json({ ok: false, error: queryError.message })
  }

  const report = reportRes.data ? parseReconcileReport(reportRes.data) : null
  if (reportRes.data && !report) console.error("pos-reconcile: รูปแบบผลตรวจไม่ถูกต้อง", today)
  const message = msgPosReconcile(today, report)
  const recipients = recipientsRes.data ?? []

  if (params.get("dry") === "1") {
    return NextResponse.json({ ok: true, dry: true, recipients: recipients.length, message })
  }
  if (!report && params.get("final") !== "1") {
    return NextResponse.json({ ok: true, skipped: "no-report-yet" })
  }
  if (recipients.length === 0) {
    return NextResponse.json({ ok: true, skipped: "no-active-recipients" })
  }

  // จองสิทธิ์ก่อนส่ง — สองรอบเวลาต้องไม่ส่งซ้ำกัน
  const claim = await supabase
    .from("cron_sends")
    .upsert(
      { job: JOB, run_date: today, source },
      { onConflict: "job,run_date", ignoreDuplicates: true }
    )
    .select("run_date")
  if (claim.error) {
    console.error("pos-reconcile claim failed", claim.error.message)
    return NextResponse.json({ ok: false, error: claim.error.message })
  }
  if ((claim.data ?? []).length === 0) {
    return NextResponse.json({ ok: true, skipped: "already-sent" })
  }

  const results = await Promise.all(
    recipients.map((r) => pushLineMessage(r.line_user_id, message))
  )
  const sent = results.filter(Boolean).length
  const failed = results.length - sent

  // ไลน์ไม่ถึงบางคน (โควตาหมด/บล็อก OA) = เด้งผ่าน POS แทน
  let backup = 0
  if (failed > 0) {
    console.error(`pos-reconcile: ส่งไลน์ไม่สำเร็จ ${failed}/${results.length}`)
    const push = await sendPushToStaff({
      title: "🌙 ตรวจยอดก่อนปิดร้าน",
      body: message.split("\n").slice(2).filter(Boolean).join(" · ").slice(0, 180),
      url: "/today",
      tag: JOB,
    })
    backup = push.sent
  }

  // ไม่ถึงใครสักทาง = คืนสิทธิ์ให้รอบถัดไปลองใหม่
  if (sent === 0 && backup === 0) {
    const rollback = await supabase
      .from("cron_sends")
      .delete()
      .eq("job", JOB)
      .eq("run_date", today)
    if (rollback.error) console.error("pos-reconcile rollback failed", rollback.error.message)
  }
  return NextResponse.json({ ok: sent > 0 || backup > 0, sent, failed, backup, source })
}
