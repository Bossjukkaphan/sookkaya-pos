import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { todayInShopTz } from "@/lib/datetime"
import {
  buildAttendanceGrid,
  daysInMonthOf,
  type CellStatus,
  type GridPerson,
} from "@/lib/attendance-grid"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { PagerLink } from "@/components/pager-link"

export const metadata = { title: "ตารางเข้างาน · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

/** สีและป้ายของช่อง — ชุดสีเดียวกับหน้า /team/{คน} (เขียว = หมอ · ฟ้า = ต้อนรับ) */
const CELL: Record<CellStatus, { label: string; cls: string }> = {
  therapist: { label: "หมอ", cls: "bg-emerald-100 text-emerald-800" },
  worked: { label: "มา", cls: "bg-sky-100 text-sky-800" },
  off: { label: "หยุด", cls: "bg-slate-200 text-slate-600" },
  leave: { label: "ลา", cls: "bg-amber-200 text-amber-800" },
  holiday_comp: { label: "ชด", cls: "bg-sky-200 text-sky-800" },
  personal: { label: "กิจ", cls: "bg-amber-300 text-amber-900" },
  sick: { label: "ป่วย", cls: "bg-rose-200 text-rose-800" },
  vacation: { label: "พัก", cls: "bg-violet-200 text-violet-800" },
  absent: { label: "ขาด", cls: "bg-red-100 font-semibold text-red-700" },
  closed: { label: "", cls: "bg-slate-50 text-slate-300" },
  none: { label: "", cls: "bg-white text-slate-300" },
  future: { label: "", cls: "bg-white text-slate-200" },
}

/**
 * ตารางเข้างานจริงรายเดือน — ทุกคนในจอเดียว
 *
 * ต่างจากหน้า /shifts ที่เป็น "แผน" ที่ตั้งไว้ล่วงหน้า หน้านี้คือ "ของจริง"
 * ที่ติ๊กไว้ในหน้าเข้างาน แล้วใช้แผนมาตอบแค่ว่าวันที่ไม่มาคือหยุดตามแผนหรือขาด
 *
 * เป็น server component ล้วน ไม่มี "use client" — ไม่มีอะไรให้กด จึงไม่ต้องมี
 * และเลี่ยงกับดักส่งค่าข้ามเส้น RSC ที่ทำหน้า /team พังทั้งหน้าอยู่ 3 วัน
 *
 * ไม่มียอดเงินบนหน้านี้เลย · OT โชว์แค่ว่าวันไหนมี (จุดม่วง = อนุมัติแล้ว ·
 * วงแหวน = ยังรออนุมัติ) ยอดเงินดูที่หน้าอนุมัติ OT หรือหน้ารายได้รายคน
 */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  // ตารางนี้บอกว่าใครมาใครขาดทั้งร้าน — ด่านเดียวกับหน้าจัดวันหยุดและหน้าทีมงาน
  const profile = await getMyProfile()
  if (!profile || !["admin", "manager"].includes(profile.role)) redirect("/")

  const params = await searchParams
  const today = todayInShopTz()
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "")
    ? params.month!
    : today.slice(0, 7)
  const daysInMonth = daysInMonthOf(month)
  const from = `${month}-01`
  const to = `${month}-${String(daysInMonth).padStart(2, "0")}`

  const supabase = await createClient()
  const [
    { data: therapists, error: therapistErr },
    { data: staff, error: staffErr },
    { data: attendanceRows, error: attErr },
    { data: planRows, error: planErr },
    { data: otRows, error: otErr },
    { data: dayRows, error: dayErr },
  ] = await Promise.all([
    supabase.from("therapists").select("id, name, status").order("name"),
    supabase
      .from("staff_members")
      .select("id, name, role, is_active, therapist_id")
      .order("sort")
      .order("name"),
    supabase
      .from("attendance")
      .select("work_date, staff_id, therapist_id")
      .gte("work_date", from)
      .lte("work_date", to),
    supabase
      .from("shift_plans")
      .select("work_date, staff_id, therapist_id, plan")
      .gte("work_date", from)
      .lte("work_date", to),
    supabase
      .from("v_overtime")
      .select("work_date, staff_id, status")
      .gte("work_date", from)
      .lte("work_date", to),
    // วันที่ร้านเปิด = วันที่มีบิล · อ่านจาก view รายวัน (วันละแถว) ไม่ใช่บิลดิบ
    // เพื่อไม่ต้องเสี่ยงกับเพดานแถวของ PostgREST
    //
    // ⚠️ ต้องกรอง sessions > 0 ด้วย: v_daily_summary เป็น FULL JOIN ของบิล +
    // ใบเติมเงิน + เงินที่รับเข้า วันที่มีแต่ใบเติมเงินหรือมีแต่เงินเข้าของบิลเก่า
    // ก็มีแถวในนี้ทั้งที่ไม่มีบิลเลย · หน้า /team นับวันร้านเปิดจาก distinct
    // sale_date ของตาราง sales ถ้าที่นี่ไม่กรอง สองหน้าจะบอกเลข "ขาดงาน"
    // ไม่ตรงกันในวันแบบนั้น (ยังไม่เคยเกิดใน 96 วันที่ผ่านมา แต่เกิดได้)
    supabase
      .from("v_daily_summary")
      .select("sale_date, sessions")
      .gt("sessions", 0)
      .gte("sale_date", from)
      .lte("sale_date", to),
  ])

  // อ่านไม่สำเร็จต้องไม่กลายเป็น "ทุกคนขาดทั้งเดือน" เงียบ ๆ
  const readError =
    therapistErr?.message ??
    staffErr?.message ??
    attErr?.message ??
    planErr?.message ??
    dayErr?.message ??
    null

  const attendance = (attendanceRows ?? []).map((a) => ({
    workDate: a.work_date,
    staffId: a.staff_id,
    therapistId: a.therapist_id,
  }))
  const plans = (planRows ?? []).map((p) => ({
    workDate: p.work_date,
    staffId: p.staff_id,
    therapistId: p.therapist_id,
    plan: p.plan,
  }))
  const overtime = (otRows ?? [])
    .filter((o) => o.work_date && o.staff_id && o.status)
    .map((o) => ({ workDate: o.work_date!, staffId: o.staff_id!, status: o.status! }))
  const openDays = (dayRows ?? []).map((d) => d.sale_date!).filter(Boolean)

  // ใครอยู่ในตาราง: คนที่ยังทำงานอยู่ + ใครก็ตามที่มีแถวเข้างานในเดือนนั้น
  // (เดือนย้อนหลังจะไม่ขาดคนที่ลาออกไปแล้ว)
  const workedStaffIds = new Set(attendance.map((a) => a.staffId).filter(Boolean))
  const workedTherapistIds = new Set(attendance.map((a) => a.therapistId).filter(Boolean))

  const staffPeople: GridPerson[] = (staff ?? [])
    .filter((s) => s.is_active || workedStaffIds.has(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      kind: "staff" as const,
      role: s.role ?? undefined,
      staffId: s.id,
      therapistId: s.therapist_id,
    }))

  // หมอที่มีแถวใน staff_members (พี่บูม) อยู่ในกลุ่มพนักงานแล้ว ต้องไม่โผล่สองแถว
  const linkedTherapistIds = new Set(
    (staff ?? []).map((s) => s.therapist_id).filter((id): id is string => Boolean(id))
  )
  const therapistPeople: GridPerson[] = (therapists ?? [])
    .filter((t) => !linkedTherapistIds.has(t.id))
    .filter((t) => t.status === "active" || workedTherapistIds.has(t.id))
    .map((t) => ({ id: t.id, name: t.name, kind: "therapist" as const, therapistId: t.id }))

  const rows = buildAttendanceGrid({
    month,
    today,
    people: [...staffPeople, ...therapistPeople],
    attendance,
    plans,
    overtime,
    openDays,
  })
  const staffRows = rows.filter((r) => r.kind === "staff")
  const therapistRows = rows.filter((r) => r.kind === "therapist")

  const days = rows[0]?.cells ?? []
  const totalWorked = rows.reduce((s, r) => s + r.daysWorked, 0)
  const totalOt = rows.reduce((s, r) => s + r.daysOt, 0)
  const totalOff = rows.reduce((s, r) => s + r.daysOff, 0)
  const totalAbsent = rows.reduce((s, r) => s + r.daysAbsent, 0)
  const [y, m] = month.split("-").map(Number)

  function renderRows(group: typeof rows) {
    return group.map((r) => (
      <tr key={r.personId} className="border-t">
        <td className="sticky left-0 z-10 border-r bg-white px-2 py-1 whitespace-nowrap">
          <div className="text-sm font-medium">
            {r.name}
            {r.role && <span className="font-normal text-slate-400"> · {r.role}</span>}
          </div>
          <div className="text-[10px] text-slate-500">
            มา {r.daysWorked}
            {/* "(หมอ n)" มีความหมายเฉพาะคนที่ลงได้สองฝั่ง — หมอล้วนทุกวันก็เป็นหมอ
                อยู่แล้ว เขียนกำกับจะเป็นแค่เสียงรบกวน */}
            {r.kind === "staff" && r.daysAsTherapist > 0 && ` (หมอ ${r.daysAsTherapist})`}
            {r.daysOt > 0 && ` · OT ${r.daysOt}`}
            {r.daysOff > 0 && ` · หยุด ${r.daysOff}`}
            {r.daysAbsent > 0 && (
              <span className="font-semibold text-red-600"> · ขาด {r.daysAbsent}</span>
            )}
          </div>
        </td>
        {r.cells.map((c) => (
          <td key={c.date} className="p-0">
            <div
              className={`relative h-10 w-10 border-l text-[10px] leading-10 ${CELL[c.status].cls} ${
                c.date === today ? "ring-2 ring-violet-400 ring-inset" : ""
              }`}
              title={`${r.name} ${c.day}/${m} — ${CELL[c.status].label || "ไม่มีข้อมูล"}${
                c.ot === "approved" ? " · OT อนุมัติแล้ว" : c.ot === "pending" ? " · OT รออนุมัติ" : ""
              }`}
            >
              <span className="block text-center">{CELL[c.status].label}</span>
              {c.ot !== "none" && (
                <span
                  className={`absolute top-0.5 right-0.5 h-2 w-2 rounded-full ${
                    c.ot === "approved" ? "bg-violet-600" : "border border-violet-500 bg-white"
                  }`}
                />
              )}
            </div>
          </td>
        ))}
      </tr>
    ))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">ตารางเข้างานจริง 🗓️</h1>
          <p className="text-sm text-slate-600">
            ใครมาวันไหนจริง ๆ วันไหนทำ OT วันไหนหยุดตามแผน และวันไหนขาด — ทั้งเดือนในจอเดียว
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/checkin"
            className="rounded-full border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700"
          >
            ติ๊กเข้างาน →
          </Link>
          <Link href="/shifts" className="rounded-full border px-4 py-2 text-sm">
            แผนวันหยุด →
          </Link>
          {profile.role === "admin" && (
            <Link href="/overtime" className="rounded-full border px-4 py-2 text-sm">
              ยอด OT →
            </Link>
          )}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2">
        <PagerLink href={`/attendance?month=${shiftMonth(month, -1)}`} aria-label="เดือนก่อนหน้า">
          ←
        </PagerLink>
        <span className="min-w-40 text-center font-semibold">
          {THAI_MONTHS[m - 1]} {y + 543}
        </span>
        <PagerLink href={`/attendance?month=${shiftMonth(month, 1)}`} aria-label="เดือนถัดไป">
          →
        </PagerLink>
      </div>

      {readError && (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-4 text-sm text-red-800">
            อ่านข้อมูลไม่สำเร็จ ({readError}) — ตารางข้างล่างอาจไม่ครบ ช่องที่ว่างไม่ได้
            แปลว่าไม่มีคนมาทำงาน · ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      )}
      {otErr && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="py-4 text-sm text-amber-900">
            อ่านใบ OT ไม่สำเร็จ ({otErr.message}) — จุดม่วงบนตารางจะไม่ขึ้น ทั้งที่อาจมี OT
            · ยอดจริงดูได้ที่หน้าอนุมัติ OT
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="วัน-คนมาทำงาน" value={`${totalWorked} วัน`} />
        <StatCard
          label="วัน OT (อนุมัติแล้ว)"
          value={`${totalOt} วัน`}
          hint="ที่ยังรออนุมัติไม่นับ"
        />
        <StatCard label="วันหยุด/ลาตามแผน" value={`${totalOff} วัน`} />
        <StatCard
          label="วันขาด"
          value={`${totalAbsent} วัน`}
          tone={totalAbsent === 0 ? "good" : totalAbsent <= 3 ? "warn" : "bad"}
          hint="ร้านเปิด ไม่มา และไม่ได้วางแผนหยุด"
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            ตารางเดือน {THAI_MONTHS[m - 1]} ({rows.length} คน)
          </CardTitle>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">มา</span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
              ลงเป็นหมอ
            </span>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">หยุดตามแผน</span>
            <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-800">ลา</span>
            <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">ขาด</span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-violet-600" /> OT อนุมัติแล้ว
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full border border-violet-500 bg-white" /> OT
              รออนุมัติ
            </span>
            <span className="text-slate-400">ช่องเทาอ่อน = ร้านไม่เปิดวันนั้น (ไม่มีบิล)</span>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <p className="px-6 pb-3 text-sm text-slate-500">
              เดือนนี้ไม่มีใครติ๊กเข้างานไว้เลย และไม่มีพนักงานที่ยังทำงานอยู่ในระบบ
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead className="border-y bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="sticky left-0 z-10 border-r bg-slate-50 px-2 py-2 text-left whitespace-nowrap">
                      ชื่อ
                    </th>
                    {days.map((d) => (
                      <th
                        key={d.date}
                        className={`w-10 border-l px-0 py-1 text-center font-normal ${
                          d.weekday === "อา" ? "text-red-500" : ""
                        }`}
                      >
                        <div className="text-[10px] leading-tight">{d.weekday}</div>
                        <div className="font-semibold">{d.day}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {staffRows.length > 0 && (
                    <>
                      <tr className="bg-slate-50/80">
                        <td
                          className="sticky left-0 z-10 border-r bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-500"
                          colSpan={1}
                        >
                          🧑‍💼 พนักงาน
                        </td>
                        <td colSpan={days.length} />
                      </tr>
                      {renderRows(staffRows)}
                    </>
                  )}
                  {therapistRows.length > 0 && (
                    <>
                      <tr className="bg-slate-50/80">
                        <td className="sticky left-0 z-10 border-r bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-500">
                          💆 หมอนวด
                        </td>
                        <td colSpan={days.length} />
                      </tr>
                      {renderRows(therapistRows)}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="px-1 text-xs text-slate-500">
        OT มีเฉพาะฝั่งพนักงาน (หมอนวดไม่มี OT) · วันขาดนับเฉพาะช่วงที่คนนั้นยังทำงานอยู่จริง
        คนที่เริ่มงานกลางเดือนหรือลาออกไปแล้วจะไม่ถูกนับขาดในวันที่เขายังไม่มา/ไม่อยู่
      </p>
    </div>
  )
}
