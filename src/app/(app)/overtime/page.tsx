import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { isMonthKey, monthKeyOf, shiftMonthKey } from "@/lib/staff-month"
import { otMonthSummary, otStatusLabel, type OtRow } from "@/lib/overtime"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { PagerLink } from "@/components/pager-link"
import { OvertimeDecideButtons } from "./overtime-decide-buttons"

export const metadata = { title: "อนุมัติ OT · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
function monthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number)
  return `${THAI_MONTHS[m - 1]} ${y + 543}`
}

/**
 * หน้าอนุมัติ OT — เจ้าของร้านเท่านั้น
 *
 * กล่องรออนุมัติ **ไม่กรองเดือน** โดยเจตนา: ใบที่ค้างข้ามเดือนต้องไม่หายจากสายตา
 * (บทเรียนเดียวกับป้ายคำขอจองไลน์ใน (app)/layout.tsx — ถ้ากรองวัน รายการที่ลืม
 * ตัดสินจะหายไปเงียบ ๆ ทั้งที่คนแจ้งยังรออยู่)
 *
 * ยอดเงินทุกตัวบนหน้านี้มาจาก view v_overtime ที่คิดจากฟังก์ชันกลางแล้ว
 * หน้านี้แค่บวกยอดที่ view ส่งมา ไม่คูณชั่วโมงกับเรตเอง
 */
export default async function OvertimePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const { month } = await searchParams
  const monthKey = isMonthKey(month ?? "") ? month! : monthKeyOf(todayInShopTz())
  const monthEnd = shiftMonthKey(monthKey, 1)

  const me = await getMyProfile()
  if (!me || me.role !== "admin") redirect("/")

  const supabase = await createClient()
  const [{ data: pendingRows, error: pendingErr }, { data: monthRows, error: monthErr }] =
    await Promise.all([
      supabase
        .from("v_overtime")
        .select("id, staff_id, staff_name, work_date, status, amount, requested_by, note")
        .eq("status", "pending")
        .order("work_date", { ascending: false }),
      supabase
        .from("v_overtime")
        .select("id, staff_id, staff_name, work_date, status, amount, decided_by")
        .gte("work_date", monthKey)
        .lt("work_date", monthEnd)
        .order("work_date"),
    ])

  const readError = pendingErr?.message ?? monthErr?.message ?? null
  const pending = (pendingRows ?? []).map((r) => ({ ...r, amount: Number(r.amount ?? 0) }))
  const inMonth = (monthRows ?? []).map((r) => ({ ...r, amount: Number(r.amount ?? 0) }))
  const approved = inMonth.filter((r) => r.status === "approved")
  const summary = otMonthSummary(approved as OtRow[])
  const monthTotal = summary.reduce((s, p) => s + p.total, 0)

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">อนุมัติ OT 🕒</h1>
          <p className="text-sm text-slate-600">
            พนักงานแจ้งจากหน้าเข้างาน · เจ้าของร้านกดยืนยันว่าทำจริง
          </p>
        </div>
        <Link href="/checkin" className="rounded-full border px-4 py-2 text-sm">
          ไปหน้าเข้างาน →
        </Link>
      </div>

      {readError && (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-6 text-center text-sm text-red-800">
            อ่านข้อมูลไม่สำเร็จ ({readError}) — ตัวเลขบนหน้านี้ยังเชื่อไม่ได้ ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      )}

      <Card className={pending.length > 0 ? "border-amber-300" : undefined}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            ⏳ รออนุมัติ ({pending.length} ใบ)
          </CardTitle>
          <p className="text-xs text-slate-500">
            แสดงทุกใบที่ค้าง ไม่ว่าเดือนไหน — ใบที่ลืมตัดสินจะไม่หายไปจากหน้านี้ ·
            กดพลาดแก้ได้ที่รายการรายวันด้านล่าง
          </p>
        </CardHeader>
        <CardContent className="px-0">
          {pending.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">ไม่มีใบรออนุมัติ</p>
          ) : (
            <ul className="divide-y">
              {pending.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {r.staff_name?.trim() || "(ไม่ทราบชื่อ)"}
                      <span className="ml-2 font-normal text-slate-500">
                        {formatThaiDate(r.work_date!)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatBaht(r.amount)} ฿
                      {r.requested_by ? ` · แจ้งโดย ${r.requested_by}` : ""}
                      {r.note ? ` · ${r.note}` : ""}
                    </p>
                  </div>
                  <OvertimeDecideButtons
                    id={r.id!}
                    who={r.staff_name?.trim() || "พนักงาน"}
                    status="pending"
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-center gap-2">
        <PagerLink href={`/overtime?month=${shiftMonthKey(monthKey, -1)}`} aria-label="เดือนก่อนหน้า">
          ←
        </PagerLink>
        <p className="min-w-44 text-center font-semibold">{monthLabel(monthKey)}</p>
        <PagerLink href={`/overtime?month=${shiftMonthKey(monthKey, 1)}`} aria-label="เดือนถัดไป">
          →
        </PagerLink>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="วัน OT ที่อนุมัติแล้ว" value={`${approved.length} วัน`} />
        <StatCard label="ยอด OT เดือนนี้" value={`${formatBaht(monthTotal)} ฿`} tone="good" />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">สรุปรายคน — {monthLabel(monthKey)}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {summary.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">
              เดือนนี้ยังไม่มี OT ที่อนุมัติแล้ว
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {summary.map((p) => (
                <li
                  key={p.staffId}
                  className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6"
                >
                  <Link
                    href={`/team/${p.staffId}?month=${monthKey}`}
                    className="font-medium hover:underline"
                  >
                    {p.name}
                  </Link>
                  <span className="text-slate-700">
                    {p.days} วัน · {formatBaht(p.total)} ฿
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">รายวันทั้งเดือน</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {inMonth.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">ไม่มีใบ OT ในเดือนนี้</p>
          ) : (
            <ul className="divide-y text-sm">
              {inMonth.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{formatThaiDate(r.work_date!)}</span>
                    <span className="ml-2 text-slate-600">
                      {r.staff_name?.trim() || "(ไม่ทราบชื่อ)"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-slate-700">
                      {otStatusLabel(r.status ?? "")} ·{" "}
                      {r.status === "approved" ? `${formatBaht(r.amount)} ฿` : "—"}
                    </span>
                    {/* กดพลาดต้องแก้ได้ในแอป — ใบที่ตัดสินแล้วยังเปลี่ยนคำตัดสินได้ */}
                    {r.status !== "pending" && (
                      <OvertimeDecideButtons
                        id={r.id!}
                        who={r.staff_name?.trim() || "พนักงาน"}
                        status={r.status ?? ""}
                      />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
