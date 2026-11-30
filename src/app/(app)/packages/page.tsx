import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { isMonthKey, monthKeyOf, shiftMonthKey } from "@/lib/staff-month"
import {
  sellerOptions,
  splitSellers,
  type SellerRow,
} from "@/lib/package-commission"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/stat-card"
import { PagerLink } from "@/components/pager-link"
import { SellerPicker } from "./seller-picker"

export const metadata = { title: "คอมแพ็กเกจสมาชิก · สุขกายา POS" }

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
function monthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number)
  return `${THAI_MONTHS[m - 1]} ${y + 543}`
}

/**
 * หน้าตรวจสอบยอดแพ็กเกจสมาชิกและคอม 3% รายเดือน
 *
 * ตัวเลขเงินทุกตัวมาจาก view ที่คิดด้วยฟังก์ชัน package_commission แล้ว
 * หน้านี้แค่บวกยอดที่ view ส่งมา ไม่คิด % เอง (อัตราอยู่ใน SQL ที่เดียว)
 *
 * "ยังไม่ระบุคนเชียร์" ต้องเด่นบนหน้าจอ ไม่ใช่ซ่อน — ของเก่า 154 ใบไม่มีใครระบุไว้
 * และเจ้าของร้านต้องเห็นว่ามีคอมค้างไม่ได้จ่ายให้ใครเท่าไร
 */
export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const { month } = await searchParams
  const monthKey = isMonthKey(month ?? "") ? month! : monthKeyOf(todayInShopTz())
  const monthEnd = shiftMonthKey(monthKey, 1)

  const me = await getMyProfile()
  if (!me || !["admin", "manager"].includes(me.role)) redirect("/")

  const supabase = await createClient()
  const [
    { data: sellerRows, error: sellerErr },
    { data: totalsRows, error: totalsErr },
    { data: topups, error: topupErr },
    { data: staff, error: staffErr },
    { data: therapists, error: therapistErr },
    { data: attendance, error: attErr },
  ] = await Promise.all([
    supabase
      .from("v_package_commission_month")
      .select("month, seller_kind, seller_id, seller_name, topups, sold_amount, commission")
      .eq("month", monthKey),
    supabase
      .from("v_package_month_totals")
      .select("*")
      .eq("month", monthKey)
      .maybeSingle(),
    // อ่านจาก view ที่คิดคอมรายใบมาแล้ว — หน้านี้ไม่คิด % เอง
    supabase
      .from("v_package_topups")
      .select(
        "id, topup_date, tier, cash_received, commission, customer_id, customer_name, customer_nickname, sold_by_staff_id, sold_by_therapist_id"
      )
      .gte("topup_date", monthKey)
      .lt("topup_date", monthEnd)
      .order("topup_date"),
    // ไม่กรอง is_active/status โดยเจตนา — ใบเก่าของเดือนก่อน ๆ คนที่เชียร์ขายจริง
    // อาจลาออกไปแล้ว ถ้าตัดเขาออกจากลิสต์ เจ้าของร้านจะเหลือแค่ "ปล่อยว่างตลอดไป"
    // หรือ "กดชื่อคนที่ยังอยู่" ซึ่งคือคอมผิดคน (126 จาก 154 ใบอยู่ในเดือนที่มีคนออกไปแล้ว)
    supabase.from("staff_members").select("id, name, is_active").order("sort").order("name"),
    supabase.from("therapists").select("id, name, status").order("name"),
    // อ่านการเข้างานของเดือนครั้งเดียวแล้วแจกให้แต่ละแถว — ไม่ยิงต่อแถว
    supabase
      .from("attendance")
      .select("work_date, staff_id, therapist_id")
      .gte("work_date", monthKey)
      .lt("work_date", monthEnd),
  ])

  const readError = sellerErr?.message ?? totalsErr?.message ?? topupErr?.message ?? null
  // ลิสต์คนเชียร์อ่านไม่ได้ = ช่องเลือกจะว่างเปล่าทั้งหน้า ต้องบอก ไม่ใช่ปล่อยให้ดูเหมือน
  // "ไม่มีใครให้เลือก" (กับดักเดียวกับที่หน้า /team/[id] เขียนคอมเมนต์เตือนไว้)
  const pickerError = staffErr?.message ?? therapistErr?.message ?? attErr?.message ?? null

  const sellers = (sellerRows ?? []).map((r) => ({
    ...r,
    commission: Number(r.commission ?? 0),
    sold_amount: Number(r.sold_amount ?? 0),
    topups: Number(r.topups ?? 0),
  })) as SellerRow[]
  const split = splitSellers(sellers)

  const soldAmount = Number(totalsRows?.sold_amount ?? 0)
  const pool = Number(totalsRows?.commission_pool ?? 0)
  const unassignedTopups = Number(totalsRows?.unassigned_topups ?? 0)
  const unassignedCommission = Number(totalsRows?.unassigned_commission ?? 0)
  const assigned = split.receptionTotal + split.therapistTotal

  // id คนที่เข้างาน แยกตามวัน — ใช้ดันตัวเลือกคนเชียร์ของวันนั้นขึ้นหัวลิสต์
  const workedStaffByDate = new Map<string, string[]>()
  const workedTherapistByDate = new Map<string, string[]>()
  for (const a of attendance ?? []) {
    if (a.staff_id) {
      workedStaffByDate.set(a.work_date, [
        ...(workedStaffByDate.get(a.work_date) ?? []),
        a.staff_id,
      ])
    }
    if (a.therapist_id) {
      workedTherapistByDate.set(a.work_date, [
        ...(workedTherapistByDate.get(a.work_date) ?? []),
        a.therapist_id,
      ])
    }
  }

  function sellerTable(title: string, rows: SellerRow[], total: number) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {title} — {formatBaht(total)} ฿
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">
              เดือนนี้ยังไม่มีใครในกลุ่มนี้ถูกระบุเป็นคนเชียร์
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {rows.map((r) => (
                <li
                  key={`${r.seller_kind}:${r.seller_id}`}
                  className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6"
                >
                  <span className="min-w-0 truncate font-medium">
                    {r.seller_name?.trim() || "(ไม่ทราบชื่อ)"}
                    <span className="ml-2 font-normal text-slate-500">
                      {Number(r.topups)} ใบ · ขาย {formatBaht(Number(r.sold_amount))} ฿
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-emerald-700">
                    {formatBaht(Number(r.commission))} ฿
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">คอมแพ็กเกจสมาชิก 3% 🎁</h1>
          <p className="text-sm text-slate-600">
            3% ของเงินสดที่ลูกค้าจ่ายจริง · ขายก่อนนวด = หน้าบ้าน · ขายหลังนวด = หมอคนนั้น
          </p>
        </div>
        <Link href="/members" className="rounded-full border px-4 py-2 text-sm">
          ไปหน้าสมาชิก →
        </Link>
      </div>

      <div className="flex items-center justify-center gap-2">
        <PagerLink href={`/packages?month=${shiftMonthKey(monthKey, -1)}`} aria-label="เดือนก่อนหน้า">
          ←
        </PagerLink>
        <p className="min-w-44 text-center font-semibold">{monthLabel(monthKey)}</p>
        <PagerLink href={`/packages?month=${shiftMonthKey(monthKey, 1)}`} aria-label="เดือนถัดไป">
          →
        </PagerLink>
      </div>

      {readError ? (
        <Card className="border-red-300 bg-red-50">
          <CardContent className="py-6 text-center text-sm text-red-800">
            อ่านข้อมูลไม่สำเร็จ ({readError}) — ตัวเลขบนหน้านี้ยังเชื่อไม่ได้ ลองรีเฟรชอีกครั้ง
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="ยอดสมาชิกเดือนนี้" value={`${formatBaht(soldAmount)} ฿`} />
            <StatCard label="คอม 3% ทั้งก้อน" value={`${formatBaht(pool)} ฿`} tone="good" />
            <StatCard label="ระบุคนเชียร์แล้ว" value={`${formatBaht(assigned)} ฿`} />
            <StatCard
              label="ยังไม่ระบุคนเชียร์"
              value={`${formatBaht(unassignedCommission)} ฿`}
              hint={unassignedTopups > 0 ? `${unassignedTopups} ใบ` : undefined}
              tone={unassignedTopups > 0 ? "warn" : undefined}
            />
          </div>

          {pickerError && (
            <Card className="border-amber-300 bg-amber-50">
              <CardContent className="py-3 text-sm text-amber-900">
                อ่านรายชื่อคนเชียร์ขายไม่สำเร็จ ({pickerError}) — ช่องเลือกคนเชียร์จะว่าง
                ตัวเลขด้านบนยังถูกต้อง ลองรีเฟรชอีกครั้ง
              </CardContent>
            </Card>
          )}

          {sellerTable("🙋 หน้าบ้าน (พนักงานต้อนรับ)", split.reception, split.receptionTotal)}
          {sellerTable("💆 หลังบ้าน (หมอนวด)", split.therapist, split.therapistTotal)}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                ใบเติมเงินเดือนนี้ ({(topups ?? []).length} ใบ)
              </CardTitle>
              <p className="text-xs text-slate-500">
                เลือกคนเชียร์ได้ย้อนหลังไม่จำกัดเดือน · คนที่เข้างานวันนั้นอยู่กลุ่มบนของลิสต์ ·
                ระบบไม่เดาให้เอง
              </p>
            </CardHeader>
            <CardContent className="px-0">
              {(topups ?? []).length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">
                  เดือนนี้ยังไม่มีใบเติมเงิน
                </p>
              ) : (
                <ul className="divide-y text-sm">
                  {(topups ?? []).map((t) => {
                    const current = t.sold_by_staff_id
                      ? `reception:${t.sold_by_staff_id}`
                      : t.sold_by_therapist_id
                        ? `therapist:${t.sold_by_therapist_id}`
                        : ""
                    return (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">
                            <Link href={`/customers/${t.customer_id}`} className="hover:underline">
                              {t.customer_nickname?.trim() || t.customer_name?.trim() || "ลูกค้า"}
                            </Link>
                            <span className="ml-2 font-normal text-slate-500">{t.tier}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatThaiDate(t.topup_date!)} · เงินสด{" "}
                            {formatBaht(Number(t.cash_received ?? 0))} ฿ · คอม{" "}
                            <span className="font-medium text-emerald-700">
                              {formatBaht(Number(t.commission ?? 0))} ฿
                            </span>
                          </p>
                        </div>
                        <SellerPicker
                          // key รวมค่าปัจจุบันไว้ด้วย — เครื่องอื่นเปลี่ยนคนเชียร์แล้ว
                          // หน้านี้ refresh ตัวเลือกต้องเด้งตาม ไม่ใช่ค้างค่าเก่าของ state
                          key={`${t.id}:${current}`}
                          topupId={t.id!}
                          current={current}
                          options={sellerOptions({
                            staff: (staff ?? []).map((p) => ({
                              id: p.id,
                              name: p.name,
                              retired: !p.is_active,
                            })),
                            therapists: (therapists ?? []).map((p) => ({
                              id: p.id,
                              name: p.name,
                              retired: p.status !== "active",
                            })),
                            workedStaffIds: workedStaffByDate.get(t.topup_date!) ?? [],
                            workedTherapistIds: workedTherapistByDate.get(t.topup_date!) ?? [],
                            // ใบก่อน 1 ธ.ค. 2569 ไม่เสนอหมอนวด — ฐานข้อมูลจะปฏิเสธ
                            topupDate: t.topup_date!,
                          })}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <p className="px-1 text-xs text-slate-500">
            คอมก้อนนี้ยังไม่ถูกรวมเข้ากล่องยืนยันการจ่ายเงินเดือน เพราะยังไม่ได้ตกลงว่าจ่าย
            ไปกับงวดไหน (ของหมอน่าจะไปกับค่ามือ) — บอกผมได้แล้วผมต่อให้
          </p>
        </>
      )}
    </div>
  )
}
