import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { pickStars, summarizeWorkdays, type AttendanceInput, type SaleInput } from "@/lib/hr"
import { monthKeyOf } from "@/lib/staff-month"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { TeamTable } from "./team-table"
import { PagerLink } from "@/components/pager-link"
import { StaffSalaryCard } from "./staff-salary-card"

export const metadata = { title: "ทีมงาน · สุขกายา POS" }

const ESTIMATED_MARK = "ประมาณจากบิลย้อนหลัง"

/** ต้นเดือน/สิ้นเดือนของวันที่ให้มา (สตริงล้วน ไม่พึ่ง timezone เครื่อง) */
function monthRange(iso: string) {
  const [y, m] = iso.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, "0")
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${last}` }
}

function shiftMonth(iso: string, delta: number) {
  const [y, m] = iso.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`
}

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
function monthLabel(iso: string) {
  const [y, m] = iso.split("-").map(Number)
  return `${THAI_MONTHS[m - 1]} ${y + 543}`
}

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  // หน้านี้มีข้อมูลรายได้รายบุคคล — พนักงานทั่วไปไม่ควรเห็น
  const profile = await getMyProfile()
  if (!profile || !["admin", "manager"].includes(profile.role)) redirect("/")

  const params = await searchParams
  const today = todayInShopTz()
  const isDate = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s))
  const defaultRange = monthRange(today)
  const from = isDate(params.from) ? params.from! : defaultRange.from
  const to = isDate(params.to) ? params.to! : defaultRange.to
  const isMonthView = from.endsWith("-01") && to === monthRange(from).to

  const supabase = await createClient()
  const [
    { data: therapists },
    { data: staff },
    { data: attendanceRows },
    { data: salesRows, count: salesCount },
    { data: planRows },
    { data: dailyRows, error: dailyErr },
  ] = await Promise.all([
      supabase.from("therapists").select("id, name, status").order("name"),
      supabase
        .from("staff_members")
        .select("id, name, role, is_active, shares_package_pool, therapist_id")
        .order("sort")
        .order("name"),
      supabase
        .from("attendance")
        .select("work_date, therapist_id, staff_id, checked_in_at, checked_out_at, created_by")
        .gte("work_date", from)
        .lte("work_date", to),
      // นับจำนวนจริงมาด้วย (count: exact) เพราะ PostgREST มีเพดานแถวต่อคำขอ
      // ช่วงยาว ๆ (เช่นดูสองเดือนรวด ~1,200 บิล) อาจถูกตัดเงียบ ๆ แล้วช่อง
      // บิล/ยอดขาย/รีเควส จะต่ำกว่าจริงโดยไม่มีอะไรเตือน
      supabase
        .from("sales")
        .select("sale_date, therapist_id, commission, net_amount, is_request, customer_id", {
          count: "exact",
        })
        .gte("sale_date", from)
        .lte("sale_date", to),
      supabase
        .from("shift_plans")
        .select("work_date, therapist_id, staff_id")
        .gte("work_date", from)
        .lte("work_date", to),
      // ค่ามือที่จ่ายจริง — ประกัน 500/วัน และค่ารีเควสคิดอยู่ใน view นี้ที่เดียว
      // (หน้า /today /commission /reports /overview อ่านตัวเดียวกัน)
      supabase
        .from("v_therapist_daily")
        .select("therapist_id, total_income")
        .gte("work_date", from)
        .lte("work_date", to),
    ])

  const attendance: AttendanceInput[] = (attendanceRows ?? []).map((a) => ({
    personId: (a.therapist_id ?? a.staff_id)!,
    workDate: a.work_date,
    checkedInAt: a.checked_in_at,
    checkedOutAt: a.checked_out_at,
    estimated: a.created_by === ESTIMATED_MARK,
  }))
  const sales: SaleInput[] = (salesRows ?? [])
    .filter((s) => s.therapist_id)
    .map((s) => ({
      therapistId: s.therapist_id!,
      saleDate: s.sale_date,
      commission: Number(s.commission ?? 0),
      netAmount: Number(s.net_amount ?? 0),
      isRequest: s.is_request ?? false,
      customerId: s.customer_id,
    }))
  // ค่ามือรายคน = ผลรวม total_income ของ view (ไม่ใช่ sum(sales.commission) ซึ่งขาด
  // ประกัน 500/วัน กับค่ารีเควส — พ.ย. 69 ต่างกัน 6,470 ฿ และสลับลำดับหมอ)
  const paidCommission: Record<string, number> = {}
  for (const d of dailyRows ?? []) {
    if (!d.therapist_id) continue
    paidCommission[d.therapist_id] =
      (paidCommission[d.therapist_id] ?? 0) + Number(d.total_income ?? 0)
  }

  // วันที่ร้านเปิด = วันที่มีบิล (ใช้เป็นฐานคำนวณ "ขาดงาน")
  const openDays = [...new Set((salesRows ?? []).map((s) => s.sale_date))].sort()

  // วันหยุดตามแผน (หน้า /shifts) — ไม่นับเป็นขาดงาน
  const plannedOffDays: Record<string, string[]> = {}
  for (const p of planRows ?? []) {
    const key = (p.therapist_id ?? p.staff_id)!
    ;(plannedOffDays[key] ??= []).push(p.work_date)
  }

  const therapistRows = summarizeWorkdays({
    people: (therapists ?? []).map((t) => ({ id: t.id, name: t.name })),
    attendance,
    sales,
    openDays,
    plannedOffDays,
    paidCommission,
  })
    // ตัดคนที่ไม่มีความเคลื่อนไหวในช่วงนี้ออก (เช่น หมอที่ลาออกไปนานแล้ว)
    .filter((r) => r.daysWorked > 0 || r.sessions > 0)
    .sort((a, b) => b.commission - a.commission)

  const activeOf = new Map((staff ?? []).map((s) => [s.id, s.is_active]))
  const staffRows = summarizeWorkdays({
    people: (staff ?? []).map((s) => ({ id: s.id, name: s.name })),
    attendance,
    sales: [],
    openDays,
    plannedOffDays,
  })
    // คนที่ลาออกไปแล้วและไม่มีความเคลื่อนไหวในช่วงนี้ ไม่ต้องโชว์ — ไม่งั้นหัวการ์ด
    // นับ "9 คน" ทั้งที่ร้านมีพนักงาน 3 คน (ฝั่งหมอกรองแบบนี้อยู่แล้ว)
    // การ์ดเงินเดือนข้างล่างยังโชว์ทุกคน เพราะต้องกดเปิด "ยังทำงาน" คืนได้
    .filter((r) => activeOf.get(r.personId) !== false || r.daysWorked > 0)
    .sort((a, b) => b.daysWorked - a.daysWorked)

  const stars = pickStars(therapistRows)
  const roleOf = new Map((staff ?? []).map((s) => [s.id, s.role]))

  // รวมรับจริงรายคนของเดือนนั้น — เงินเดือน+ค่ามือ+OT+ส่วนแบ่งคอม คิดใน
  // v_staff_month ที่เดียว ฝั่งนี้แค่เอามาแสดง
  //
  // อ่านเฉพาะตอนที่ช่วงที่ดูเป็น "เดือนเต็ม" เพราะเงินเดือนเป็นก้อนรายเดือน
  // ถ้าเอายอดเดือนเต็มไปโชว์บนช่วงครึ่งเดือน ตัวเลขจะโกหก (เหมือนหน้า /team/{คน}
  // ที่เลือกได้ทีละเดือนเต็มเท่านั้น ตั้งใจให้ต่างจากหน้านี้)
  const monthIncomeOf = new Map<string, number>()
  let incomeReadFailed: string | null = null
  if (isMonthView) {
    const { data: monthRows, error: monthErr } = await supabase
      .from("v_staff_month")
      .select("staff_id, total_income")
      .eq("month", monthKeyOf(from))
    // RLS ของ staff_pay เป็นด่านจริง (select = admin + manager) ถ้าวันหนึ่งปิดคืน
    // แถวจะหายไปเอง — ต้องขึ้นคำอธิบาย ไม่ใช่โชว์ 0 ฿
    if (monthErr) incomeReadFailed = monthErr.message
    else
      for (const r of monthRows ?? []) {
        if (r.staff_id) monthIncomeOf.set(r.staff_id, Number(r.total_income ?? 0))
      }
  }
  const showIncome = isMonthView && !incomeReadFailed

  // ลิงก์หน้ารายได้รายคน — ส่งเป็นอ็อบเจกต์ค่าล้วนให้ตารางฝั่ง client
  // (ห้ามส่งฟังก์ชันข้ามเส้น RSC — เคยทำหน้านี้พังทั้งหน้าอยู่ 3 วัน)
  const monthKey = monthKeyOf(from)
  const staffLinks: Record<string, string> = {}
  for (const r of staffRows) staffLinks[r.personId] = `/team/${r.personId}?month=${monthKey}`

  // หมอที่มีแถวใน staff_members (พี่บูม) ต้องไปหน้าพนักงานของตัวเอง ไม่ใช่หน้าหมอ
  // ไม่งั้นจะมีสองหน้าที่เล่าความจริงคนละครึ่ง
  const staffIdOfTherapist = new Map(
    (staff ?? [])
      .filter((x) => x.therapist_id)
      .map((x) => [x.therapist_id as string, x.id as string])
  )
  const therapistLinks: Record<string, string> = {}
  for (const r of therapistRows) {
    const linkedStaffId = staffIdOfTherapist.get(r.personId)
    therapistLinks[r.personId] = linkedStaffId
      ? `/team/${linkedStaffId}?month=${monthKey}`
      : `/team/therapist/${r.personId}?month=${monthKey}`
  }

  // เงินเดือนอยู่คนละตารางเพราะ RLS · ตั้งแต่ 1 ธ.ค. 2569 ผู้จัดการ "อ่าน" ได้แล้ว
  // แต่การ์ดนี้เป็นการ์ด "แก้" ซึ่งยังเป็นของเจ้าของร้านคนเดียว (policy staff_pay_update)
  // จึงยิงเฉพาะตอนเป็น admin เพื่อไม่ให้เสียคิวรีเปล่า
  //
  // ⚠️ ถ้าอ่านไม่สำเร็จ ห้ามแปลงเป็น 0 เงียบ ๆ — การ์ดเงินเดือนเอาค่านี้ไปตั้งเป็นค่าเริ่มต้น
  // ของช่องกรอก ถ้าโชว์ 0 แล้วเจ้าของร้านกดบันทึกแถวนั้น (เช่นเพื่อติ๊ก "ยังทำงาน" ออก)
  // จะเขียน base_salary = 0 ทับเงินเดือนจริงโดยไม่มีอะไรให้ย้อน
  const salaryOf = new Map<string, number>()
  let salaryReadFailed: string | null = null
  if (profile?.role === "admin") {
    const { data: payRows, error: payErr } = await supabase
      .from("staff_pay")
      .select("staff_id, base_salary")
    if (payErr) salaryReadFailed = payErr.message
    else for (const row of payRows ?? []) salaryOf.set(row.staff_id, Number(row.base_salary ?? 0))
  }

  const totalDays = therapistRows.reduce((s, r) => s + r.daysWorked, 0) +
    staffRows.reduce((s, r) => s + r.daysWorked, 0)
  const totalHours = therapistRows.reduce((s, r) => s + r.hours, 0) +
    staffRows.reduce((s, r) => s + r.hours, 0)
  const totalCommission = therapistRows.reduce((s, r) => s + r.commission, 0)
  const totalAbsent = therapistRows.reduce((s, r) => s + r.daysAbsent, 0) +
    staffRows.reduce((s, r) => s + r.daysAbsent, 0)
  const attendanceRate =
    totalDays + totalAbsent > 0
      ? Math.round((totalDays / (totalDays + totalAbsent)) * 100)
      : 100

  // บิลถูกตัด = ตัวเลขผลงานในหน้านี้ต่ำกว่าจริง (ค่ามือไม่กระทบ เพราะมาจาก view)
  const salesTruncated = salesCount != null && salesCount > (salesRows?.length ?? 0)

  const prevMonth = monthRange(shiftMonth(from, -1))
  const nextMonth = monthRange(shiftMonth(from, 1))

  const starCards: { title: string; icon: string; row: typeof stars.topCommission; detail: string }[] =
    [
      {
        title: "ค่ามือสูงสุด",
        icon: "🏆",
        row: stars.topCommission,
        detail: stars.topCommission ? `${formatBaht(stars.topCommission.commission)} ฿` : "",
      },
      {
        title: "โดนรีเควสมากสุด",
        icon: "💖",
        row: stars.topRequests,
        detail: stars.topRequests
          ? `${stars.topRequests.requests} ครั้ง (${stars.topRequests.requestPct}% ของบิล)`
          : "",
      },
      {
        title: "ขยันที่สุด",
        icon: "🎯",
        row: stars.mostDiligent,
        detail: stars.mostDiligent
          ? `มา ${stars.mostDiligent.daysWorked} วัน · ขาด ${stars.mostDiligent.daysAbsent}`
          : "",
      },
      {
        title: "ลูกค้ากลับมาหาซ้ำมากสุด",
        icon: "🔁",
        row: stars.topRepeat,
        detail: stars.topRepeat ? `${stars.topRepeat.repeatCustomers} คน` : "",
      },
    ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">ทีมงาน 👥</h1>
          <p className="text-sm text-slate-600">
            สรุปวันทำงาน ผลงาน และคุณภาพบริการ — ข้อมูลจากระบบเข้างานและบิลขาย
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/checkin"
            className="rounded-full border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700"
          >
            ไปหน้าเข้างาน →
          </Link>
          {/* หน้านี้เป็นยอดรวมรายคน · อยากเห็นว่าวันไหนใครมาต้องไปตารางเดือน */}
          <Link href="/attendance" className="rounded-full border px-4 py-2 text-sm">
            ตารางเข้างานรายวัน →
          </Link>
        </div>
      </div>

      {/* เลือกช่วง: เดือนปัจจุบันเป็นค่าตั้งต้น เลื่อนเดือนหรือกรอกช่วงเองได้ */}
      <div className="flex flex-wrap items-center gap-2">
        <PagerLink href={`/team?from=${prevMonth.from}&to=${prevMonth.to}`}>←</PagerLink>
        <span className="min-w-40 text-center font-medium">
          {isMonthView ? monthLabel(from) : `${formatThaiDate(from)} – ${formatThaiDate(to)}`}
        </span>
        <PagerLink href={`/team?from=${nextMonth.from}&to=${nextMonth.to}`}>→</PagerLink>
        <form className="flex items-center gap-1.5" action="/team">
          <input
            type="date"
            name="from"
            defaultValue={from}
            className="h-9 rounded-md border px-2 text-sm"
          />
          <span className="text-slate-400">–</span>
          <input
            type="date"
            name="to"
            defaultValue={to}
            className="h-9 rounded-md border px-2 text-sm"
          />
          <button className="h-9 rounded-md border px-3 text-sm hover:bg-slate-100">ดู</button>
        </form>
      </div>

      {/* อ่านค่ามือไม่สำเร็จต้องบอก ห้ามปล่อยให้ตัวเลขเป็น 0 เงียบ ๆ แล้วให้คนอ่าน
          เข้าใจว่าเดือนนี้ไม่มีค่ามือ (บทเรียนเดียวกับหน้า /team/[id]) */}
      {dailyErr && (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-4 text-sm text-red-800">
            อ่านค่ามือรายวันไม่สำเร็จ ({dailyErr.message}) — ช่องค่ามือในหน้านี้จึงเป็น 0
            ทั้งที่ของจริงไม่ใช่ · ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      )}

      {salesTruncated && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="py-4 text-sm text-amber-900">
            ช่วงนี้มีบิล {salesCount?.toLocaleString()} ใบ แต่ดึงมาได้{" "}
            {(salesRows?.length ?? 0).toLocaleString()} ใบ — ช่องบิล/ยอดขาย/รีเควส
            จึงต่ำกว่าจริง · ดูทีละเดือนจะได้ตัวเลขครบ (ค่ามือไม่กระทบ เพราะคิดจากตารางค่ามือรายวัน)
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="วัน-คนทำงาน" value={`${totalDays} วัน`} />
        <StatCard label="ชั่วโมงรวม" value={`${Math.round(totalHours).toLocaleString()} ชม.`} />
        <StatCard
          label="ค่ามือจ่ายรวม"
          value={`${formatBaht(totalCommission)} ฿`}
          hint="รวมประกัน 500/วัน และค่ารีเควส"
        />
        <StatCard
          label="อัตรามาทำงาน"
          value={`${attendanceRate}%`}
          hint={`ขาดรวม ${totalAbsent} วัน`}
          tone={attendanceRate >= 90 ? "good" : attendanceRate >= 75 ? "warn" : "bad"}
        />
      </div>

      {/* ดาวเด่น — เอาไปประกาศ/ให้รางวัลได้เลย */}
      {starCards.some((c) => c.row) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {starCards.map(
            (c) =>
              c.row && (
                <Card key={c.title} className="border-amber-200 bg-amber-50/60">
                  <CardContent className="py-3">
                    <p className="text-xs text-amber-800">
                      {c.icon} {c.title}
                    </p>
                    <p className="truncate text-lg font-bold">{c.row.name}</p>
                    <p className="text-xs text-slate-600">{c.detail}</p>
                  </CardContent>
                </Card>
              )
          )}
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            💆 หมอนวด ({therapistRows.length} คน)
          </CardTitle>
          <p className="text-xs text-slate-500">
            แตะหัวคอลัมน์เพื่อเรียงลำดับ · เครื่องหมาย ~ = เวลาประมาณจากบิลย้อนหลัง
            (ก่อนเริ่มใช้ระบบเข้างาน) · ค่ามือ = เงินที่จ่ายจริง รวมประกัน 500/วัน
            และค่ารีเควส จึงมากกว่าค่ามือรวมในบิล
          </p>
        </CardHeader>
        <CardContent className="px-0">
          <TeamTable rows={therapistRows} showMoney links={therapistLinks} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">🧑‍💼 พนักงาน ({staffRows.length} คน)</CardTitle>
          <p className="text-xs text-slate-500">
            กดชื่อเพื่อดูรายละเอียดรายเดือน ·{" "}
            {incomeReadFailed
              ? `อ่านรวมรับจริงไม่สำเร็จ (${incomeReadFailed}) — ซ่อนคอลัมน์ไว้ก่อน ดีกว่าโชว์ 0 ฿`
              : showIncome
                ? "รวมรับจริง = เงินเดือนหลังหัก + ค่ามือ + OT ที่อนุมัติแล้ว + ส่วนแบ่งคอมแพ็กเกจ"
                : "ช่วงที่ดูไม่ใช่เดือนเต็ม จึงยังไม่โชว์รวมรับจริง — เลื่อนเป็นรายเดือนด้วยลูกศรด้านบน"}
          </p>
        </CardHeader>
        <CardContent className="px-0">
          {staffRows.length === 0 ? (
            <p className="px-6 pb-3 text-sm text-slate-500">
              ยังไม่มีพนักงานในระบบ — เพิ่มได้ที่หน้า เข้างาน
            </p>
          ) : (
            <TeamTable
              rows={staffRows.map((r) => ({
                ...r,
                name: `${r.name} · ${roleOf.get(r.personId) ?? ""}`,
                monthIncome: monthIncomeOf.get(r.personId),
              }))}
              links={staffLinks}
              showMoney={false}
              showIncome={showIncome}
            />
          )}
        </CardContent>
      </Card>

      {/* เงินเดือนเฉพาะเจ้าของร้าน — บัญชี manager คือบัญชีที่พนักงานหน้าร้านใช้ร่วมกัน
          RLS ของ staff_pay กันไว้อีกชั้นแล้ว ตรงนี้คือไม่ให้การ์ดโผล่มาให้สับสน */}
      {profile?.role === "admin" && salaryReadFailed && (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-4 text-sm text-red-800">
            อ่านเงินเดือนไม่สำเร็จ ({salaryReadFailed}) — ซ่อนการ์ดแก้เงินเดือนไว้ก่อน
            เพื่อกันการบันทึกทับของจริงเป็น 0 · ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      )}

      {profile?.role === "admin" && !salaryReadFailed && (
        <StaffSalaryCard
          staff={(staff ?? []).map((s) => ({
            id: s.id,
            name: s.name,
            role: s.role,
            base_salary: salaryOf.get(s.id) ?? 0,
            is_active: s.is_active,
            shares_package_pool: s.shares_package_pool ?? true,
          }))}
        />
      )}
    </div>
  )
}
