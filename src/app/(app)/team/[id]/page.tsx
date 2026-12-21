import Link from "next/link"
import { notFound, redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import {
  buildRoleCalendar,
  firstMonthDays,
  isMonthKey,
  monthKeyOf,
  shiftMonthKey,
  type DayRole,
} from "@/lib/staff-month"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { PagerLink } from "@/components/pager-link"

export const metadata = { title: "รายได้รายคน · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
function monthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number)
  return `${THAI_MONTHS[m - 1]} ${y + 543}`
}

const ROLE_STYLE: Record<DayRole, { box: string; label: string }> = {
  therapist: { box: "bg-emerald-100 text-emerald-800 border-emerald-300", label: "หมอ" },
  reception: { box: "bg-sky-100 text-sky-800 border-sky-300", label: "รีเซป" },
  off: { box: "bg-slate-50 text-slate-300 border-slate-200", label: "" },
}

/**
 * รายได้รายคนรายเดือน
 *
 * เลือกได้ทีละ "เดือนเต็ม" เท่านั้น ต่างจากหน้า /team ที่เลือกช่วงวันได้ — ตั้งใจให้ต่าง
 * เพราะเงินเดือนเป็นก้อนรายเดือน ถ้าเลือกครึ่งเดือนตัวเลขเงินเดือนจะไม่มีความหมาย
 *
 * เปิดถึงผู้จัดการ (admin + manager) — 1 ธ.ค. 2569 เจ้าของร้านเปิดให้ทีมต้อนรับ
 * เห็นผลตอบแทนซึ่งกันและกัน เพราะสองคนที่เหลือรู้เงินเดือนกันอยู่แล้ว และต้องทำ
 * เงินเดือนให้ทุกคนของร้านเอง (เคยล็อกเฉพาะ admin อยู่ครึ่งวัน แล้วถูกสั่งเปิดคืน)
 * การ "ตั้ง" เงินเดือนยังเป็นของเจ้าของร้านคนเดียว — ดู policy staff_pay_update
 *
 * อ่าน v_staff_month ตัวเดียว · RLS ของ staff_pay (select: admin + manager)
 * เป็นด่านจริง ถ้าวันหนึ่งปิดสิทธิ์กลับ หน้านี้จะไม่มีตัวเลขเงินให้โชว์เอง
 */
export default async function StaffMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ month?: string }>
}) {
  const { id } = await params
  const { month } = await searchParams
  const monthKey = isMonthKey(month ?? "") ? month! : monthKeyOf(todayInShopTz())

  const supabase = await createClient()
  const me = await getMyProfile()
  // ด่านเดียวกับหน้าแม่ /team — บัญชี role "staff" ในอนาคตต้องเข้าไม่ได้
  if (!me || !["admin", "manager"].includes(me.role)) redirect("/")

  const { data: person } = await supabase
    .from("staff_members")
    .select("id, name, role, therapist_id")
    .eq("id", id)
    .maybeSingle()
  if (!person) notFound()

  const monthEnd = shiftMonthKey(monthKey, 1)

  const [
    { data: summaryRows, error: summaryErr },
    { data: attendanceRows, error: attErr },
    { data: dailyRows, error: dailyErr },
  ] = await Promise.all([
    supabase.from("v_staff_month").select("*").eq("staff_id", id).eq("month", monthKey),
    supabase
      .from("attendance")
      .select("work_date, therapist_id, staff_id")
      .gte("work_date", monthKey)
      .lt("work_date", monthEnd),
    person.therapist_id
      ? supabase
          .from("v_therapist_daily")
          .select("work_date, sessions, total_income, status")
          .eq("therapist_id", person.therapist_id)
          .gte("work_date", monthKey)
          .lt("work_date", monthEnd)
          .order("work_date")
      : Promise.resolve({
          data: [] as { work_date: string; sessions: number; total_income: number; status: string }[],
          error: null,
        }),
  ])

  // อ่านไม่สำเร็จกับ "ไม่มีข้อมูล" ต้องไม่กลายเป็นข้อความเดียวกัน — ไม่งั้นหน้าจะบอกว่า
  // คนนี้ไม่ได้มาทำงานทั้งเดือน ทั้งที่ความจริงคือคิวรีล้ม
  const readError = summaryErr?.message ?? attErr?.message ?? null
  const summary = summaryRows?.[0]
  const mine = (attendanceRows ?? []).filter(
    (a) => a.staff_id === id || (person.therapist_id && a.therapist_id === person.therapist_id)
  )
  const calendar = buildRoleCalendar(
    monthKey,
    mine.filter((a) => a.therapist_id).map((a) => a.work_date),
    mine.filter((a) => a.staff_id).map((a) => a.work_date)
  )
  const incomeOf = new Map(
    (dailyRows ?? []).map((d) => [d.work_date, { sessions: Number(d.sessions ?? 0), income: Number(d.total_income ?? 0) }])
  )

  const therapistDays = Number(summary?.therapist_days ?? 0)
  const receptionDays = Number(summary?.reception_days ?? 0)
  const commission = Number(summary?.commission ?? 0)
  const guaranteeDays = Number(summary?.guarantee_days ?? 0)
  const otDays = Number(summary?.ot_days ?? 0)
  const packageTopups = Number(summary?.package_topups ?? 0)
  // v_staff_month inner join staff_pay — ถ้า RLS ไม่ให้อ่าน จะไม่มีแถวเลย
  // (กันสองชั้น: ด่าน role ข้างบน + RLS) จึงต้องรับมือกรณีไม่มีแถวได้เสมอ
  const pay = summary && "base_salary" in summary ? summary : null
  const baseSalary = Number(pay?.base_salary ?? 0)
  // เงินเดือน "ของเดือนนี้" — เท่ากับเงินเดือนเต็ม ยกเว้นเดือนแรกที่เริ่มงานกลางเดือน
  // ตัวเลขคิดใน v_staff_month.month_base_salary ที่เดียว ฝั่งนี้แค่เอามาแสดง
  const monthBaseSalary = Number(pay?.month_base_salary ?? baseSalary)
  const startedOn = pay && "started_on" in pay ? (pay.started_on as string | null) : null
  const firstMonth = firstMonthDays(monthKey, startedOn)
  const otAmount = Number(pay?.ot_amount ?? 0)
  const packageCommission = Number(pay?.package_commission ?? 0)
  // คนที่ปิดธง "แบ่งคอม" (พาร์ทไทม์/แม่บ้าน/พ่อบ้าน) ได้ส่วนแบ่ง 0 เสมอ — ต้องบอกว่า
  // "ไม่ร่วมแบ่ง" ไม่ใช่โชว์ 0 ฿ ข้างจำนวนวันเข้างาน ซึ่งอ่านเหมือนระบบคิดเงินพลาด
  const sharesPool =
    summary && "shares_package_pool" in summary ? summary.shares_package_pool !== false : true

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{person.name} 💰</h1>
          <p className="text-sm text-slate-600">
            {person.role ?? "พนักงาน"} · สรุปรายได้ทีละเดือนเต็ม
          </p>
        </div>
        <Link href="/team" className="rounded-full border px-4 py-2 text-sm">
          ← กลับหน้าทีมงาน
        </Link>
      </div>

      <div className="flex items-center justify-center gap-2">
        <PagerLink href={`/team/${id}?month=${shiftMonthKey(monthKey, -1)}`} aria-label="เดือนก่อนหน้า">
          ←
        </PagerLink>
        <p className="min-w-44 text-center font-semibold">{monthLabel(monthKey)}</p>
        <PagerLink href={`/team/${id}?month=${shiftMonthKey(monthKey, 1)}`} aria-label="เดือนถัดไป">
          →
        </PagerLink>
      </div>

      {readError ? (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-8 text-center text-sm text-red-800">
            อ่านข้อมูลไม่สำเร็จ ({readError}) — ยังสรุปรายได้เดือนนี้ไม่ได้ ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      ) : !summary ? (
        <Card>
          <CardContent className="py-8 text-center text-slate-500">
            ไม่มีข้อมูลเดือนนี้ — {person.name} ไม่ได้ลงเข้างานเลยในเดือน {monthLabel(monthKey)}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* 6 การ์ด — 3 คอลัมน์ลงตัวกว่าการเรียงเป็นแถวเดียว */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="วันหมอ" value={`${therapistDays} วัน`} tone="good" />
            <StatCard label="วันรีเซป" value={`${receptionDays} วัน`} />
            <StatCard
              label="วัน OT"
              value={`${otDays} วัน`}
              hint={otDays > 0 ? "อนุมัติแล้วเท่านั้น" : undefined}
            />
            <StatCard label="เชียร์แพ็กเกจ" value={`${packageTopups} ใบ`} />
            <StatCard
              label="ค่ามือรวม"
              value={`${formatBaht(commission)} ฿`}
              hint={guaranteeDays > 0 ? `ใช้ประกัน 500 ไป ${guaranteeDays} วัน` : undefined}
            />
            <StatCard
              label="รวมรับจริงเดือนนี้"
              value={`${formatBaht(Number(pay?.total_income ?? 0))} ฿`}
              tone="good"
            />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">📅 บทบาทรายวัน</CardTitle>
              <p className="text-xs text-slate-500">
                เขียว = ลงเป็นหมอ · ฟ้า = ลงเป็นพนักงานต้อนรับ · เทา = ไม่ได้มา ·
                ลงได้วันละหนึ่งบทบาทเท่านั้น
              </p>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {calendar.map((d) => (
                  <div
                    key={d.date}
                    className={`rounded border px-1 py-1.5 text-center ${ROLE_STYLE[d.role].box}`}
                  >
                    <div className="text-xs font-semibold">{Number(d.date.slice(8))}</div>
                    <div className="text-[10px] leading-tight">{ROLE_STYLE[d.role].label}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">💵 เงินเดือน</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {baseSalary === 0 ? (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800">
                  ยังไม่ได้ตั้งเงินเดือนของคนนี้ ตัวเลขเงินเดือนจึงเป็น 0 —
                  ตั้งได้ที่การ์ด &quot;เงินเดือนตั้งต้นพนักงานประจำ&quot; ในหน้าทีมงาน
                </p>
              ) : (
                <p className="text-slate-600">
                  เงินเดือนตั้งต้น {formatBaht(baseSalary)} ฿ · หารวันละ{" "}
                  {formatBaht(Number(pay?.daily_rate ?? 0))} ฿ (เงินเดือน ÷ 30 ทุกเดือน)
                </p>
              )}
              {firstMonth && (
                <p className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sky-900">
                  เดือนแรกที่เริ่มงาน — เริ่ม {formatThaiDate(startedOn!)} นับ {firstMonth.days} วัน
                  จาก {firstMonth.daysInMonth} วัน จึงได้ {formatBaht(monthBaseSalary)} ฿
                  ไม่ใช่เต็มเดือน {formatBaht(baseSalary)} ฿
                </p>
              )}
              <ul className="space-y-1">
                <li className="flex justify-between">
                  <span>{firstMonth ? "เงินเดือนของเดือนนี้" : "เงินเดือนตั้งต้น"}</span>
                  <span>{formatBaht(monthBaseSalary)} ฿</span>
                </li>
                <li className="flex justify-between text-red-700">
                  <span>
                    หักวันที่ไปเป็นหมอ ({formatBaht(Number(pay?.daily_rate ?? 0))} × {therapistDays} วัน)
                  </span>
                  <span>−{formatBaht(Number(pay?.salary_deduction ?? 0))} ฿</span>
                </li>
                {Number(pay?.unpaid_leave_days ?? 0) > 0 && (
                  /* ลาระหว่างทดลองงานไม่ได้ค่าจ้างวันนั้น — วันหยุดประจำสัปดาห์ยังได้ ไม่นับตรงนี้ */
                  <li className="flex justify-between text-red-700">
                    <span>
                      หักวันลาระหว่างทดลองงาน ({formatBaht(Number(pay?.daily_rate ?? 0))} ×{" "}
                      {Number(pay?.unpaid_leave_days ?? 0)} วัน)
                    </span>
                    <span>−{formatBaht(Number(pay?.unpaid_leave_deduction ?? 0))} ฿</span>
                  </li>
                )}
                <li className="flex justify-between border-t pt-1 font-semibold">
                  <span>เงินเดือนหลังหัก</span>
                  <span>{formatBaht(Number(pay?.net_salary ?? 0))} ฿</span>
                </li>
                <li className="flex justify-between">
                  <span>ค่ามือหมอ</span>
                  <span>{formatBaht(commission)} ฿</span>
                </li>
                <li className="flex justify-between">
                  <span>OT ที่อนุมัติแล้ว ({otDays} วัน)</span>
                  <span>{formatBaht(otAmount)} ฿</span>
                </li>
                {/* กองรวม ไม่ใช่ 3% ของยอดที่ตัวเองขาย — ป้ายต้องบอกให้ชัด ไม่งั้น
                    คนอ่านจะหารกลับเป็นยอดขายของตัวเองแล้วไม่ตรงกับอะไรเลย */}
                <li className="flex justify-between">
                  <span>
                    ส่วนแบ่งคอมกองต้อนรับ{" "}
                    {sharesPool ? `(เข้างาน ${receptionDays} วัน)` : "(ไม่ร่วมแบ่งกอง)"}
                  </span>
                  <span>{formatBaht(packageCommission)} ฿</span>
                </li>
                <li className="flex justify-between border-t pt-1 text-base font-bold">
                  <span>รวมรับจริงเดือนนี้</span>
                  <span>{formatBaht(Number(pay?.total_income ?? 0))} ฿</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">รายวัน</CardTitle>
              {dailyErr && (
                <p className="text-xs text-red-700">
                  อ่านค่ามือรายวันไม่สำเร็จ ({dailyErr.message}) — ช่องรายวันจะขึ้นว่า
                  &quot;ไม่มีบิล&quot; ทั้งที่อาจมีบิล (ยอดรวมด้านบนยังถูกต้อง)
                </p>
              )}
            </CardHeader>
            <CardContent className="px-0">
              <ul className="divide-y text-sm">
                {calendar
                  .filter((d) => d.role !== "off")
                  .map((d) => {
                    const income = incomeOf.get(d.date)
                    return (
                      <li key={d.date} className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6">
                        <Link href={`/history?date=${d.date}`} className="min-w-0 hover:underline">
                          <span className="font-medium">{formatThaiDate(d.date)}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            {d.role === "therapist" ? "หมอ" : "พนักงานต้อนรับ"}
                          </span>
                        </Link>
                        <span className="shrink-0 text-slate-700">
                          {income
                            ? `${income.sessions} บิล · ${formatBaht(income.income)} ฿`
                            : d.role === "therapist"
                              ? "ไม่มีบิล"
                              : "—"}
                        </span>
                      </li>
                    )
                  })}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
