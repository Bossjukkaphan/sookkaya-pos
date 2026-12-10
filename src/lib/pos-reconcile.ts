import { formatThaiDate } from "./datetime"

/** จุดที่สองระบบไม่ตรงกัน — ไม่มีช่องเบอร์โทรโดยตั้งใจ */
export type ReconcileIssue = {
  date: string
  time: string
  customer: string
  amount: number | null
  topic: string
  sookkaya: string
  thaihand: string
}

export type ReconcileReport = {
  status: "match" | "mismatch" | "failed"
  serviceCount: number | null
  issues: ReconcileIssue[]
}

/** เกินนี้ข้อความยาวจนไม่มีใครอ่าน — ที่เหลือบอกเป็นจำนวน */
const MAX_ISSUES = 10

const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "")

/** แปลงแถวจากฐานข้อมูล — รูปแบบผิดแม้จุดเดียว = null (ผู้เรียกต้องถือว่ายังไม่ได้ตรวจ)
 *  ห้ามเดาให้เป็น "ตรงกัน" เด็ดขาด */
export function parseReconcileReport(row: {
  status: string
  service_count: number | null
  issues: unknown
}): ReconcileReport | null {
  if (row.status === "failed") return { status: "failed", serviceCount: null, issues: [] }
  if (row.status !== "match" && row.status !== "mismatch") return null
  if (row.service_count === null || !Array.isArray(row.issues)) return null

  const issues: ReconcileIssue[] = []
  for (const raw of row.issues) {
    if (typeof raw !== "object" || raw === null) return null
    const r = raw as Record<string, unknown>
    const issue: ReconcileIssue = {
      date: text(r.date),
      time: text(r.time),
      customer: text(r.customer),
      amount: typeof r.amount === "number" && Number.isFinite(r.amount) ? r.amount : null,
      topic: text(r.topic),
      sookkaya: text(r.sookkaya),
      thaihand: text(r.thaihand),
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issue.date) || !issue.topic) return null
    if (!issue.sookkaya || !issue.thaihand) return null
    issues.push(issue)
  }
  if ((row.status === "match") !== (issues.length === 0)) return null
  return { status: row.status, serviceCount: row.service_count, issues }
}

/** ข้อความไลน์ถึงพนักงาน — ข้อความล้วน ไม่มียอดขายรวม ค่ามือ หรือเบอร์ลูกค้า
 *  report = null คือถึงรอบสุดท้ายแล้วยังไม่มีผลตรวจที่ใช้ได้ */
export function msgPosReconcile(date: string, report: ReconcileReport | null): string {
  const head = `🌙 ตรวจยอดก่อนปิดร้าน ${formatThaiDate(date)}`
  if (!report || report.status === "failed") {
    return [
      head,
      "",
      "⚠️ คืนนี้ระบบยังเทียบ SOOKKAYA กับ Thaihand ไม่สำเร็จ",
      "รบกวนเทียบยอดสองระบบเองก่อนปิดร้านนะคะ",
    ].join("\n")
  }
  if (report.status === "match") {
    return [head, "", `✅ สองระบบตรงกันทั้ง ${report.serviceCount} รายการ ขอบคุณค่ะ`].join("\n")
  }

  // วันนี้มาก่อนเสมอ: พนักงานต้องรู้ผลของวันนี้แม้จุดที่ต้องแก้จะเป็นของวันก่อนทั้งหมด
  const todays = report.issues.filter((i) => i.date === date)
  const older = report.issues.filter((i) => i.date !== date)
  const lines = [head, ""]
  if (todays.length === 0) {
    lines.push(`✅ วันนี้สองระบบตรงกันทั้ง ${report.serviceCount} รายการ ไม่มีจุดต้องแก้`)
  } else {
    lines.push(`⚠️ วันนี้ ${report.serviceCount} รายการ · รบกวนแก้ ${todays.length} จุด`)
  }

  let shown = 0
  const pushIssue = (i: ReconcileIssue) => {
    shown += 1
    const when = [i.date === date ? "" : formatThaiDate(i.date), i.time].filter(Boolean).join(" ")
    const amount = i.amount === null ? "" : `${i.amount.toLocaleString("en-US")} บาท`
    lines.push(
      "",
      `${shown}. ${[when, i.customer, amount].filter(Boolean).join(" · ") || i.topic}`,
      `เรื่อง: ${i.topic}`,
      `SOOKKAYA: ${i.sookkaya}`,
      `Thaihand: ${i.thaihand}`
    )
  }
  todays.slice(0, MAX_ISSUES).forEach(pushIssue)
  const room = MAX_ISSUES - shown
  if (older.length > 0) {
    lines.push("", `📌 ค้างจากวันก่อน ${older.length} จุด`)
    older.slice(0, room).forEach(pushIssue)
  }
  const more = report.issues.length - shown
  if (more > 0) lines.push("", `และอีก ${more} จุด`)
  lines.push("", "กรุณาดูสลิปหรือใบคิว แล้วแก้ระบบที่ลงผิดก่อนปิดร้านนะคะ")
  return lines.join("\n")
}
