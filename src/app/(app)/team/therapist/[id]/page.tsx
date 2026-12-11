import Link from "next/link"
import { notFound, redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { isMonthKey, monthKeyOf, shiftMonthKey } from "@/lib/staff-month"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { PagerLink } from "@/components/pager-link"

export const metadata = { title: "ค่ามือรายคน · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
function monthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number)
  return `${THAI_MONTHS[m - 1]} ${y + 543}`
}

/** วันที่คอมแพ็กเกจฝั่งหมอเริ่มมีสิทธิ์ (ก่อนนี้ทุกใบเข้ากองต้อนรับ) */
const THERAPIST_PACKAGE_START = "2026-12-01"

/**
 * ค่ามือรายคนรายเดือนของหมอนวด
 *
 * คู่กับ /team/{staffId} ที่เป็นหน้าของพนักงานประจำ — แยกหน้ากันเพราะคนละเรื่อง:
 * ฝั่งพนักงานมีเงินเดือน ฝั่งหมอไม่มี รายได้คือค่ามือรายวัน
 * หมอที่มีแถวใน staff_members (พี่บูม) ไม่ได้ใช้หน้านี้ — หน้าทีมงานลิงก์ไป
 * หน้าพนักงานของเขา เพื่อไม่ให้มีสองหน้าที่เล่าความจริงคนละครึ่ง
 *
 * ⚠️ ค่ามือทุกตัวอ่านจาก v_therapist_daily ซึ่งรวมประกัน 500/วัน และค่ารีเควส
 * ไว้แล้ว — ห้ามบวกจาก sales.commission เอง (ต่ำกว่าจริง พ.ย. 69 ถึง 6,470 ฿)
 */
export default async function TherapistMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ month?: string }>
}) {
  const { id } = await params
  const { month } = await searchParams
  const monthKey = isMonthKey(month ?? "") ? month! : monthKeyOf(todayInShopTz())
  const monthEnd = shiftMonthKey(monthKey, 1)

  const me = await getMyProfile()
  // ด่านเดียวกับหน้าแม่ /team
  if (!me || !["admin", "manager"].includes(me.role)) redirect("/")

  const supabase = await createClient()
  const { data: person } = await supabase
    .from("therapists")
    .select("id, name, status")
    .eq("id", id)
    .maybeSingle()
  if (!person) notFound()

  const [
    { data: dailyRows, error: dailyErr },
    { data: attendanceRows, error: attErr },
    { data: pkgRows, error: pkgErr },
    { data: staffRow },
  ] = await Promise.all([
    supabase
      .from("v_therapist_daily")
      .select("work_date, sessions, total_commission, request_fee, guarantee_amount, total_income")
      .eq("therapist_id", id)
      .gte("work_date", monthKey)
      .lt("work_date", monthEnd)
      .order("work_date"),
    supabase
      .from("attendance")
      .select("work_date")
      .eq("therapist_id", id)
      .gte("work_date", monthKey)
      .lt("work_date", monthEnd),
    supabase
      .from("v_package_commission_month")
      .select("commission, topups, goes_to_pool")
      .eq("seller_kind", "therapist")
      .eq("seller_id", id)
      .eq("month", monthKey),
    // ถ้าหมอคนนี้มีแถวพนักงานด้วย ให้ทางไปหน้าที่มีเงินเดือนครบ
    supabase.from("staff_members").select("id").eq("therapist_id", id).maybeSingle(),
  ])

  // อ่านไม่สำเร็จกับ "ไม่มีบิล" ต้องไม่กลายเป็นข้อความเดียวกัน
  const readError = dailyErr?.message ?? attErr?.message ?? null

  const daily = (dailyRows ?? []).map((d) => ({
    date: d.work_date!,
    sessions: Number(d.sessions ?? 0),
    commission: Number(d.total_commission ?? 0),
    requestFee: Number(d.request_fee ?? 0),
    guarantee: Number(d.guarantee_amount ?? 0),
    income: Number(d.total_income ?? 0),
  }))
  const checkedInDates = new Set((attendanceRows ?? []).map((a) => a.work_date))
  const daysWorked = checkedInDates.size
  const totalIncome = daily.reduce((s, d) => s + d.income, 0)
  const totalSessions = daily.reduce((s, d) => s + d.sessions, 0)
  const totalRequestFee = daily.reduce((s, d) => s + d.requestFee, 0)
  const guaranteeDays = daily.filter((d) => d.guarantee > 0).length
  // คอมฝั่งหมอ = ใบที่หมอขายแล้วไม่เข้ากองต้อนรับ (goes_to_pool ไม่จริง)
  const pkgOwn = (pkgRows ?? []).filter((r) => r.goes_to_pool !== true)
  const pkgCommission = pkgOwn.reduce((s, r) => s + Number(r.commission ?? 0), 0)
  const pkgTopups = pkgOwn.reduce((s, r) => s + Number(r.topups ?? 0), 0)
  const perDay = daysWorked > 0 ? Math.round(totalIncome / daysWorked) : 0
  const beforePackageStart = monthKey < THERAPIST_PACKAGE_START

  // วันที่มีความเคลื่อนไหว = วันที่ติ๊กเข้างาน ∪ วันที่มีบิล (บิลย้อนหลังที่ไม่มีการติ๊ก
  // ต้องไม่หายไปจากรายการ ไม่งั้นยอดรวมด้านบนจะไม่ตรงกับผลบวกของรายวัน)
  const incomeOf = new Map(daily.map((d) => [d.date, d]))
  const dates = [...new Set([...checkedInDates, ...daily.map((d) => d.date)])].sort()

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{person.name} 💆</h1>
          <p className="text-sm text-slate-600">
            หมอนวด{person.status !== "active" && " (ไม่ได้ทำงานอยู่แล้ว)"} · ค่ามือทีละเดือนเต็ม
          </p>
        </div>
        <Link href="/team" className="rounded-full border px-4 py-2 text-sm">
          ← กลับหน้าทีมงาน
        </Link>
      </div>

      <div className="flex items-center justify-center gap-2">
        <PagerLink
          href={`/team/therapist/${id}?month=${shiftMonthKey(monthKey, -1)}`}
          aria-label="เดือนก่อนหน้า"
        >
          ←
        </PagerLink>
        <p className="min-w-44 text-center font-semibold">{monthLabel(monthKey)}</p>
        <PagerLink
          href={`/team/therapist/${id}?month=${shiftMonthKey(monthKey, 1)}`}
          aria-label="เดือนถัดไป"
        >
          →
        </PagerLink>
      </div>

      {staffRow && (
        <Card className="border-sky-300 bg-sky-50">
          <CardContent className="py-3 text-sm text-sky-900">
            คนนี้มีแถวพนักงานด้วย — หน้าที่มีเงินเดือนและ OT ครบอยู่ที่{" "}
            <Link href={`/team/${staffRow.id}?month=${monthKey}`} className="font-semibold underline">
              หน้ารายได้รายคนฝั่งพนักงาน
            </Link>
          </CardContent>
        </Card>
      )}

      {readError ? (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-8 text-center text-sm text-red-800">
            อ่านข้อมูลไม่สำเร็จ ({readError}) — ยังสรุปค่ามือเดือนนี้ไม่ได้ ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      ) : dates.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-slate-500">
            ไม่มีข้อมูลเดือนนี้ — {person.name} ไม่ได้เข้างานและไม่มีบิลในเดือน{" "}
            {monthLabel(monthKey)}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="วันเข้างาน" value={`${daysWorked} วัน`} tone="good" />
            <StatCard
              label="รายการทั้งเดือน"
              value={`${totalSessions.toLocaleString()} รายการ`}
              hint="หนึ่งรายการ = หนึ่งบริการที่นวด (ไม่ใช่จำนวนใบจ่ายเงิน)"
            />
            <StatCard
              label="ใช้ประกัน 500"
              value={`${guaranteeDays} วัน`}
              hint={guaranteeDays > 0 ? "วันที่คอมในบิลไม่ถึง 500" : undefined}
            />
            <StatCard
              label="ค่ารีเควส"
              value={`${formatBaht(totalRequestFee)} ฿`}
              hint="ลูกค้าขอชื่อ"
            />
            <StatCard
              label="คอมแพ็กเกจของตัวเอง"
              value={beforePackageStart ? "—" : `${formatBaht(pkgCommission)} ฿`}
              hint={
                beforePackageStart
                  ? "เดือนนี้ก่อน 1 ธ.ค. 69 ทุกใบเข้ากองต้อนรับ"
                  : `${pkgTopups} ใบ · จ่ายมือ ไม่อยู่ในงวดค่ามือ`
              }
            />
            <StatCard
              label="ค่ามือรวมเดือนนี้"
              value={`${formatBaht(totalIncome)} ฿`}
              tone="good"
              hint={`เฉลี่ย ${formatBaht(perDay)} ฿/วัน`}
            />
          </div>

          {pkgErr && (
            <Card className="border-amber-300 bg-amber-50">
              <CardContent className="py-3 text-sm text-amber-900">
                อ่านคอมแพ็กเกจไม่สำเร็จ ({pkgErr.message}) — ช่องคอมแพ็กเกจจึงเป็น 0
                ทั้งที่อาจไม่ใช่ · ดูตัวเลขจริงได้ที่หน้าคอมแพ็กเกจ
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">รายวัน</CardTitle>
              <p className="text-xs text-slate-500">
                ค่ามือ = เงินที่จ่ายจริง รวมประกัน 500/วัน และค่ารีเควสแล้ว จึงมากกว่า
                ค่ามือรวมในบิล · กดวันที่เพื่อดูบิลของวันนั้น
              </p>
            </CardHeader>
            <CardContent className="px-0">
              <ul className="divide-y text-sm">
                {dates.map((date) => {
                  const d = incomeOf.get(date)
                  const noCheckin = !checkedInDates.has(date)
                  return (
                    <li
                      key={date}
                      className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6"
                    >
                      <Link href={`/history?date=${date}`} className="min-w-0 hover:underline">
                        <span className="font-medium">{formatThaiDate(date)}</span>
                        {noCheckin && (
                          <span className="ml-2 text-xs text-amber-700">ไม่ได้ติ๊กเข้างาน</span>
                        )}
                        {d && d.guarantee > 0 && (
                          <span className="ml-2 text-xs text-slate-500">
                            ประกัน +{formatBaht(d.guarantee)}
                          </span>
                        )}
                      </Link>
                      <span className="shrink-0 text-slate-700">
                        {d ? `${d.sessions} บิล · ${formatBaht(d.income)} ฿` : "ไม่มีบิล"}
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
