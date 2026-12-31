import { formatThaiDate } from "./datetime"

/** ด้านที่งานตรวจประจำคืนต้องตรวจให้ครบทุกคืน
 *
 *  เจ้าของร้านสั่งเพิ่ม payment/credit/balance เมื่อ 31 ธ.ค. 2569 หลังพบว่าบิล 3 ใบ
 *  (เพ็ชชรัตน์ 15 เม.ย. · ออม 11 ต.ค. · อาบทิพย์ 13 ต.ค.) ลงช่องทางชำระเงินคนละอย่าง
 *  กับไทยแฮนด์อยู่หลายเดือนโดยไม่มีใครรู้ — 24 คืนแรกของระบบตรวจช่องทางชำระเงินจริง
 *  แค่ 2 คืน และไม่เคยตรวจยอดเครดิตคงเหลือรายคนเลยสักคืน
 *
 *  เพิ่มด้านใหม่ที่นี่ที่เดียว แล้วข้อความไลน์จะทวงเองว่าคืนไหนยังไม่ได้ตรวจด้านนั้น */
export const RECONCILE_ASPECTS = [
  { key: "bills", label: "รายการให้บริการ (มี/ขาด/ยอด)" },
  { key: "payment", label: "ช่องทางชำระเงินของแต่ละบิล" },
  { key: "credit", label: "ยอดเครดิตที่ตัดในแต่ละบิล" },
  { key: "balance", label: "ยอดเครดิตคงเหลือรายคน" },
] as const

export type ReconcileAspect = (typeof RECONCILE_ASPECTS)[number]["key"]

const ASPECT_KEYS = new Set<string>(RECONCILE_ASPECTS.map((a) => a.key))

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
  /** ด้านที่คืนนั้นตรวจจริง — ด้านที่ไม่อยู่ในนี้คือ "ยังไม่ได้ตรวจ" ไม่ใช่ "ตรงกัน" */
  checked: ReconcileAspect[]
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
  checked?: unknown
}): ReconcileReport | null {
  if (row.status === "failed")
    return { status: "failed", serviceCount: null, issues: [], checked: [] }
  if (row.status !== "match" && row.status !== "mismatch") return null
  if (row.service_count === null || !Array.isArray(row.issues)) return null

  // ไม่มีช่องนี้ = แถวจากก่อน 31 ธ.ค. 69 ซึ่งไม่ได้บันทึกว่าตรวจอะไร → ถือว่ายังไม่ได้ตรวจ
  // ห้ามเติมให้เป็น "ครบ" เด็ดขาด เพราะจะกลายเป็นการรับรองสิ่งที่ไม่มีใครตรวจ
  let checked: ReconcileAspect[] = []
  if (row.checked !== undefined && row.checked !== null) {
    if (!Array.isArray(row.checked)) return null
    for (const a of row.checked) {
      if (typeof a !== "string" || !ASPECT_KEYS.has(a)) return null
      if (!checked.includes(a as ReconcileAspect)) checked.push(a as ReconcileAspect)
    }
    checked = RECONCILE_ASPECTS.filter((x) => checked.includes(x.key)).map((x) => x.key)
  }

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
  return { status: row.status, serviceCount: row.service_count, issues, checked }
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
  // ด้านที่คืนนี้ไม่ได้ตรวจ ต้องบอกออกไปเสมอ ไม่ว่าผลจะตรงหรือไม่ตรง
  // ไม่งั้น "✅ ตรงกัน" จะถูกอ่านว่าตรวจครบแล้ว ทั้งที่อาจตรวจแค่ด้านเดียว
  const missing = RECONCILE_ASPECTS.filter((a) => !report.checked.includes(a.key))
  const missingLines =
    missing.length === 0
      ? []
      : ["", `🔍 คืนนี้ยังไม่ได้ตรวจ ${missing.length} ด้าน:`, ...missing.map((a) => `• ${a.label}`)]

  if (report.status === "match") {
    return [
      head,
      "",
      missing.length === 0
        ? `✅ สองระบบตรงกันทั้ง ${report.serviceCount} รายการ ขอบคุณค่ะ`
        : `✅ ${report.serviceCount} รายการ ไม่พบจุดต่างในด้านที่ตรวจ`,
      ...missingLines,
    ].join("\n")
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
  lines.push(...missingLines)
  lines.push("", "กรุณาดูสลิปหรือใบคิว แล้วแก้ระบบที่ลงผิดก่อนปิดร้านนะคะ")
  return lines.join("\n")
}
