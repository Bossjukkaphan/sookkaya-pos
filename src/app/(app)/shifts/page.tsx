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
  const [{ data: therapists }, { data: staff }, { data: plans }, { data: compBalances }] =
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
    // สิทธิ์วันหยุดชดเชยของ "ปี" ที่กำลังดู — ปีก่อน 2570 ไม่มีสิทธิ์ view จะคืนแถวว่าง
    supabase
      .from("v_holiday_comp_balance")
      .select("staff_id, name, entitled, used, remaining, payout_baht")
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
        compBalances={compBalances ?? []}
      />

      {/* สรุปสิทธิ์วันหยุดชดเชยทั้งปี — ตัวเลขที่เจ้าของร้านต้องใช้ตอนปิดปี */}
      {(compBalances?.length ?? 0) > 0 && (
        <div className="rounded-lg border bg-white p-3">
          <h2 className="text-sm font-semibold">
            สิทธิ์วันหยุดชดเชยวันหยุดประเพณี ปี {y + 543}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            ร้านเปิดทุกวันรวมวันนักขัตฤกษ์ พนักงานจึงเก็บสิทธิ์ไปหยุดวันอื่นแทน · ใช้ไม่หมดภายในปี
            ร้านจ่ายเป็นเงินแทนตอนสิ้นปี
          </p>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-500">
                <th className="py-1 text-left font-normal">พนักงาน</th>
                <th className="py-1 text-right font-normal">สิทธิ์</th>
                <th className="py-1 text-right font-normal">ใช้ไป</th>
                <th className="py-1 text-right font-normal">เหลือ</th>
                <th className="py-1 text-right font-normal">ถ้าไม่ใช้ ต้องจ่ายคืน</th>
              </tr>
            </thead>
            <tbody>
              {compBalances!.map((b) => (
                <tr key={b.staff_id} className="border-t">
                  <td className="py-1">{b.name}</td>
                  <td className="py-1 text-right">{b.entitled}</td>
                  <td className="py-1 text-right">{b.used}</td>
                  <td className="py-1 text-right font-medium">{b.remaining}</td>
                  <td className="py-1 text-right text-slate-600">
                    {formatBaht(Number(b.payout_baht ?? 0))} ฿
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 font-semibold">
                <td className="py-1" colSpan={4}>
                  รวมที่ต้องกันไว้
                </td>
                <td className="py-1 text-right">
                  {formatBaht(
                    compBalances!.reduce((sum, b) => sum + Number(b.payout_baht ?? 0), 0)
                  )}{" "}
                  ฿
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
