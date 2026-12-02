import Link from "next/link"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import { formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { formatBaht } from "@/lib/constants"
import { isMonthKey, monthKeyOf, shiftMonthKey } from "@/lib/staff-month"
import {
  poolShareDays,
  poolShareTotal,
  sellerOptions,
  sortPoolShares,
  splitSellers,
  type PoolShareRow,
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
 * ตัวเลขเงินทุกตัวมาจาก view ที่คิดมาแล้ว หน้านี้แค่บวก/เรียง ไม่คิด % และไม่หารกองเอง
 * (อัตรา 3% อยู่ใน package_commission · การหารกองอยู่ใน v_package_pool_share)
 *
 * ⚠️ สองกติกาคนละแบบ และหน้าจอต้องไม่ทำให้สับสน:
 *  • เข้ากองต้อนรับ — คอมรวมเป็นกองเดียว หารตามวันที่มาทำงาน · ตัวเลขรายคนในตาราง
 *    "ใครเชียร์ขายได้" คือผลงาน ไม่ใช่เงินที่ได้รับ
 *  • คอมของหมอนวด — ขายได้ใครได้คนนั้น ตัวเลขรายคนคือเงินจริง
 *
 * เส้นแบ่งคือธง goes_to_pool จาก view ไม่ใช่ฝั่งคนขาย — ใบที่พี่บูมขายได้ในวันที่
 * ลงเป็นหมอ ฝั่งคนขายเป็น "หมอ" แต่คอมเข้ากองต้อนรับ (ดู package_topup_is_pooled)
 *
 * "ยังไม่ระบุคนเชียร์" ยังต้องเห็น แต่ไม่ใช่เงินค้างจ่ายแล้ว — คอมของใบนั้นเข้ากอง
 * ไปตั้งแต่ต้น การกรอกคนเชียร์เหลือคุณค่าเดียวคือดูผลงานว่าใครขายได้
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
    { data: shareRows, error: shareErr },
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
    // ส่วนแบ่งกองของแต่ละคน — เงินที่ฝั่งต้อนรับได้รับจริง
    supabase
      .from("v_package_pool_share")
      .select("staff_id, name, days, share")
      .eq("month", monthKey),
    // อ่านจาก view ที่คิดคอมรายใบมาแล้ว — หน้านี้ไม่คิด % เอง
    supabase
      .from("v_package_topups")
      .select(
        "id, topup_date, tier, cash_received, commission, customer_id, customer_name, customer_nickname, sold_by_staff_id, sold_by_therapist_id, goes_to_pool"
      )
      .gte("topup_date", monthKey)
      .lt("topup_date", monthEnd)
      .order("topup_date"),
    // ไม่กรอง is_active/status โดยเจตนา — ใบเก่าของเดือนก่อน ๆ คนที่เชียร์ขายจริง
    // อาจลาออกไปแล้ว ถ้าตัดเขาออกจากลิสต์ เจ้าของร้านจะเหลือแค่ "ปล่อยว่างตลอดไป"
    // หรือ "กดชื่อคนที่ยังอยู่" ซึ่งคือคอมผิดคน (126 จาก 154 ใบอยู่ในเดือนที่มีคนออกไปแล้ว)
    supabase
      .from("staff_members")
      .select("id, name, is_active")
      .order("sort")
      .order("name"),
    supabase.from("therapists").select("id, name, status").order("name"),
    // อ่านการเข้างานของเดือนครั้งเดียวแล้วแจกให้แต่ละแถว — ไม่ยิงต่อแถว
    supabase
      .from("attendance")
      .select("work_date, staff_id, therapist_id")
      .gte("work_date", monthKey)
      .lt("work_date", monthEnd),
  ])

  const readError =
    sellerErr?.message ?? totalsErr?.message ?? shareErr?.message ?? topupErr?.message ?? null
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

  const shares = sortPoolShares((shareRows ?? []) as PoolShareRow[])
  const sharedTotal = poolShareTotal(shares)
  const sharedDays = poolShareDays(shares)

  const soldAmount = Number(totalsRows?.sold_amount ?? 0)
  const pool = Number(totalsRows?.commission_pool ?? 0)
  const receptionPool = Number(totalsRows?.reception_pool ?? 0)
  const therapistCommission = Number(totalsRows?.therapist_commission ?? 0)
  const undistributed = Number(totalsRows?.pool_undistributed ?? 0)
  const unassignedTopups = Number(totalsRows?.unassigned_topups ?? 0)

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

  /**
   * ตารางรายคนจาก v_package_commission_month
   *
   * isPay แยกสองความหมายที่ตัวเลขหน้าตาเหมือนกันเป๊ะ: ไม่เข้ากอง = เงินที่ได้รับ (เขียว)
   * เข้ากอง = ยอดที่เชียร์ขายได้ (เทา) · ถ้าใช้สีเดียวกัน คนอ่านจะเอาเลขฝั่งที่เข้ากอง
   * ไปเทียบกับเงินที่โอนให้แล้วไม่ตรง ทั้งที่ระบบถูก
   */
  function sellerTable(title: string, rows: SellerRow[], total: number, isPay: boolean) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {title} — {formatBaht(total)} ฿
          </CardTitle>
          {!isPay && (
            <p className="text-xs text-slate-500">
              ตัวเลขนี้คือ 3% ของยอดที่คนนั้นเชียร์ขายได้ ไม่ใช่เงินที่เขาได้รับ —
              เงินที่ได้รับดูที่การ์ด &quot;เงินที่ทีมต้อนรับได้รับ&quot; ข้างบน
            </p>
          )}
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
                  <span
                    className={`shrink-0 font-semibold ${
                      isPay ? "text-emerald-700" : "text-slate-600"
                    }`}
                  >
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
            3% ของเงินสดที่ลูกค้าจ่ายจริง · ฝั่งต้อนรับเข้ากองรวมหารตามวันทำงาน ·
            หมอนวดขายได้ใครได้คนนั้น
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
            <StatCard
              label="กองต้อนรับ"
              value={`${formatBaht(receptionPool)} ฿`}
              hint={sharedDays > 0 ? `หาร ${shares.length} คน · ${sharedDays} วัน` : undefined}
            />
            <StatCard
              label="คอมฝั่งหมอนวด"
              value={`${formatBaht(therapistCommission)} ฿`}
              hint="ขายได้ใครได้คนนั้น"
            />
          </div>

          {/* กองที่ยังไม่มีใครรับ = เดือนนั้นไม่มีใครในทีมต้อนรับติ๊กเข้างานเลย
              ต้องเด่น ไม่ใช่หาย เพราะเป็นเงินที่ร้านยังไม่ได้จ่ายให้ใคร */}
          {undistributed > 0 && (
            <Card className="border-amber-300 bg-amber-50">
              <CardContent className="py-3 text-sm text-amber-900">
                กองต้อนรับ {formatBaht(undistributed)} ฿ ของเดือนนี้ยังไม่มีใครรับ —
                เดือนนี้ไม่มีคนในทีมต้อนรับที่ติ๊กเข้างานไว้เลย ถ้ามีคนทำงานจริง
                ให้ไปติ๊กเข้างานย้อนหลังที่หน้า เข้างาน แล้วยอดจะหารเองทันที
              </CardContent>
            </Card>
          )}

          {pickerError && (
            <Card className="border-amber-300 bg-amber-50">
              <CardContent className="py-3 text-sm text-amber-900">
                อ่านรายชื่อคนเชียร์ขายไม่สำเร็จ ({pickerError}) — ช่องเลือกคนเชียร์จะว่าง
                ตัวเลขด้านบนยังถูกต้อง ลองรีเฟรชอีกครั้ง
              </CardContent>
            </Card>
          )}

          <Card className="border-emerald-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                👥 เงินที่ทีมต้อนรับได้รับ — {formatBaht(sharedTotal)} ฿
              </CardTitle>
              <p className="text-xs text-slate-500">
                หารกองตามจำนวนวันที่มาทำงานในเดือนนี้ ไม่ว่าใครขาย · เศษบาทไปที่คนที่มา
                ทำงานมากที่สุด · คนพาร์ทไทม์และคนที่ไม่ได้ยืนเคาน์เตอร์ไม่ร่วมแบ่ง
              </p>
            </CardHeader>
            <CardContent className="px-0">
              {shares.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500 sm:px-6">
                  เดือนนี้ยังไม่มีใครในทีมต้อนรับที่ติ๊กเข้างานไว้ จึงยังหารกองไม่ได้
                </p>
              ) : (
                <ul className="divide-y text-sm">
                  {shares.map((r) => (
                    <li
                      key={r.staff_id}
                      className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6"
                    >
                      <span className="min-w-0 truncate font-medium">
                        {r.name?.trim() || "(ไม่ทราบชื่อ)"}
                        <span className="ml-2 font-normal text-slate-500">
                          เข้างาน {Number(r.days)} วัน
                          {sharedDays > 0 && ` จาก ${sharedDays} วัน`}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold text-emerald-700">
                        {formatBaht(Number(r.share))} ฿
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* แยกตาม "เงินก้อนนี้ไปไหน" ไม่ใช่ฝั่งคนขาย — ใบที่พี่บูมขายวันลงเป็นหมอ
              เข้ากองต้อนรับ จึงต้องอยู่ตารางผลงาน ไม่ใช่ตารางเงินของหมอ
              (ถ้าแยกด้วยฝั่งคนขาย เงินก้อนเดียวจะโชว์สองที่) */}
          {sellerTable(
            "🙋 ผลงาน: ใครเชียร์ขายได้ (คอมเข้ากองต้อนรับ)",
            split.pooled,
            split.pooledTotal,
            false
          )}
          {sellerTable(
            "💆 เงินของหมอนวด (ขายได้ใครได้คนนั้น)",
            split.therapistPaid,
            split.therapistPaidTotal,
            true
          )}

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
                            {formatBaht(Number(t.cash_received ?? 0))} ฿ ·{" "}
                            {t.goes_to_pool === false ? "คอมหมอ" : "เข้ากอง"}{" "}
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
            กองต้อนรับจ่ายสิ้นเดือนพร้อมเงินเดือน และรวมอยู่ในยอด &quot;ระบบคำนวณ&quot;
            ของงวดเงินเดือนที่หน้าค่ามือแล้ว · คอมฝั่งหมอนวดยังไม่มีช่องจ่ายในระบบงวด
            {unassignedTopups > 0 &&
              ` · เดือนนี้มี ${unassignedTopups} ใบที่ยังไม่ได้ระบุคนเชียร์ — ไม่กระทบเงินที่จ่าย เพราะคอมเข้ากองแล้ว แต่กรอกไว้จะเห็นผลงานรายคน`}
          </p>
        </>
      )}
    </div>
  )
}
