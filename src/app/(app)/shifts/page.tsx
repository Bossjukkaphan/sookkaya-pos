import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { ShiftGrid } from "./shift-grid"
import { PagerLink } from "@/components/pager-link"

export const metadata = { title: "จัดวันหยุด · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]

function shiftMonth(iso: string, delta: number) {
  const [y, m] = iso.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const profile = await getMyProfile()
  if (!profile || !["admin", "manager"].includes(profile.role)) redirect("/")

  const params = await searchParams
  const today = todayInShopTz()
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : today.slice(0, 7)
  const [y, m] = month.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const from = `${month}-01`
  const to = `${month}-${String(daysInMonth).padStart(2, "0")}`

  const supabase = await createClient()
  const [{ data: therapists }, { data: staff }, { data: plans }, { data: balances }] =
    await Promise.all([
      supabase.from("therapists").select("id, name").eq("status", "active").order("name"),
    supabase
      .from("staff_members")
      .select("id, name, role")
      .eq("is_active", true)
      // พาร์ทไทม์ไม่ต้องลงวันหยุด — เขาไม่ได้ถูกคาดหวังว่าจะมาทุกวันอยู่แล้ว
      .eq("is_part_time", false)
      .order("sort")
      .order("name"),
    supabase
      .from("shift_plans")
      .select("work_date, therapist_id, staff_id, plan")
      .gte("work_date", from)
      .lte("work_date", to),
    // สิทธิ์การลาของ "ปี" ที่กำลังดู — ปีก่อน 2570 ไม่มีสิทธิ์ view จะคืนแถวว่าง
    supabase
      .from("v_leave_balance")
      .select(
        "staff_id, name, started_on, probation_until, comp_entitled, comp_used, comp_remaining, vac_entitled, vac_used, vac_remaining, personal_paid_days, personal_used, personal_unpaid_days, sick_used, comp_payout_baht, vac_payout_baht"
      )
      .eq("year", y),
  ])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">จัดวันหยุดล่วงหน้า 📅</h1>
          <p className="text-sm text-slate-600">
            แตะช่องเพื่อสลับ: ทำงาน → หยุด → ลา → ชดเชย (พนักงานเงินเดือน) — จองไลน์และหน้าทีมงานปรับตามอัตโนมัติ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/checkin"
            className="rounded-full border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700"
          >
            ไปหน้าเข้างาน →
          </Link>
          {/* แผน (หน้านี้) กับของจริง (ตารางเข้างาน) เป็นสองเรื่อง ต้องเดินไปหากันได้ */}
          <Link href="/attendance" className="rounded-full border px-4 py-2 text-sm">
            ตารางเข้างานจริง →
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2">
        <PagerLink href={`/shifts?month=${shiftMonth(month, -1)}`}>←</PagerLink>
        <span className="min-w-40 text-center font-semibold">
          {THAI_MONTHS[m - 1]} {y + 543}
        </span>
        <PagerLink href={`/shifts?month=${shiftMonth(month, 1)}`}>→</PagerLink>
      </div>

      <ShiftGrid
        month={month}
        daysInMonth={daysInMonth}
        today={today}
        therapists={therapists ?? []}
        staff={staff ?? []}
        plans={plans ?? []}
        balances={balances ?? []}
      />

      {/* สรุปสิทธิ์การลาทั้งปี — ตัวเลขที่เจ้าของร้านต้องใช้ตอนปิดปีและตอนมีคนลาออก */}
      {(balances?.length ?? 0) > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-white p-3">
          <h2 className="text-sm font-semibold">สิทธิ์การลา ปี {y + 543}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {/* เจ้าของร้านตัดสิน 22 ธ.ค. 69: วันหยุดชดเชยใช้ไม่หมดไม่จ่ายคืนเป็นเงิน
                ประกาศฉบับรวมตัดข้อนั้นออกแล้ว หน้านี้จึงต้องไม่โชว์ยอดกันไว้ด้วย
                ส่วนพักร้อนค้างยังต้องจ่ายตอนออก เป็นข้อบังคับตาม พ.ร.บ.คุ้มครองแรงงาน ม.67
                ไม่ใช่นโยบายที่ร้านเลือกได้ */}
            ใช้กับพนักงานเงินเดือนเท่านั้น · พักร้อนที่ใช้ไม่หมดต้องจ่ายคืนตอนลาออก (กฎหมาย ม.67)
          </p>
          <table className="mt-2 w-full min-w-150 text-sm">
            <thead>
              <tr className="text-xs text-slate-500">
                <th className="py-1 text-left font-normal">พนักงาน</th>
                <th className="py-1 text-right font-normal">ชดเชย</th>
                <th className="py-1 text-right font-normal">พักร้อน</th>
                <th className="py-1 text-right font-normal">ลากิจ</th>
                <th className="py-1 text-right font-normal">ลาป่วย</th>
                <th className="py-1 text-right font-normal">พักร้อนค้าง (จ่ายตอนออก)</th>
              </tr>
            </thead>
            <tbody>
              {balances!.map((b) => (
                <tr key={b.staff_id} className="border-t">
                  <td className="py-1 whitespace-nowrap">{b.name}</td>
                  <td className="py-1 text-right">
                    {b.comp_used}/{b.comp_entitled}
                  </td>
                  <td className="py-1 text-right">
                    {(b.vac_entitled ?? 0) > 0
                      ? `${b.vac_used}/${b.vac_entitled}`
                      : b.started_on
                        ? "ยังไม่ครบ 1 ปี"
                        : "⚠ ไม่มีวันเริ่มงาน"}
                  </td>
                  <td
                    className={`py-1 text-right ${
                      (b.personal_unpaid_days ?? 0) > 0 ? "font-medium text-red-600" : ""
                    }`}
                  >
                    {b.personal_used}/{b.personal_paid_days}
                    {(b.personal_unpaid_days ?? 0) > 0 && ` +${b.personal_unpaid_days}`}
                  </td>
                  <td className="py-1 text-right text-slate-600">{b.sick_used}</td>
                  <td className="py-1 text-right text-slate-600">
                    {formatBaht(Number(b.vac_payout_baht ?? 0))} ฿
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 font-semibold">
                <td className="py-1" colSpan={5}>
                  รวมที่ต้องกันไว้
                </td>
                <td className="py-1 text-right">
                  {formatBaht(balances!.reduce((n, b) => n + Number(b.vac_payout_baht ?? 0), 0))} ฿
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-400">
            {/* ไม่ประกาศเพดานลาป่วยเป็นจำนวนวัน ตามที่เจ้าของร้านสั่ง 22 ธ.ค. 69
                (ของเดิมเขียน "ไม่เกิน 30 วันทำงาน/ปี" ซึ่งขัดกับคำอธิบายสีเหนือตาราง
                ที่เขียนว่าลาป่วยไม่มีเพดาน — หน้าเดียวกันพูดคนละอย่าง) */}
            ลากิจ: 3 วันแรกของปีได้ค่าจ้าง เลขที่ขึ้นสีแดงคือส่วนที่เกินและไม่ได้ค่าจ้าง ·
            ลาป่วยนับไว้ดูอย่างเดียว ไม่มีเพดาน · หมอนวดลาป่วยไม่มีค่ามือของวันนั้นอยู่แล้ว ·
            ระหว่างทดลองงานใช้วันหยุดชดเชยกับลากิจไม่ได้ (สิทธิ์ยังสะสมไว้)
            {balances!.some((b) => !b.started_on) && (
              <span className="mt-1 block text-red-600">
                ⚠ มีพนักงานที่ยังไม่ได้กรอกวันเริ่มงาน — สิทธิ์พักร้อนจะยังไม่ขึ้นจนกว่าจะกรอก
              </span>
            )}
          </p>
        </div>
      )}

    </div>
  )
}
