"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { copyPreviousWeek, setShiftPlan } from "./shift-actions"
import { Button } from "@/components/ui/button"

type Person = { id: string; name: string; role?: string }
/** ยอดสิทธิ์การลาของปีนั้น มาจาก view v_leave_balance (คิดใน SQL ทั้งหมด) */
type LeaveBalance = {
  staff_id: string | null
  name: string | null
  started_on: string | null
  probation_until: string | null
  comp_entitled: number | null
  comp_used: number | null
  comp_remaining: number | null
  vac_entitled: number | null
  vac_used: number | null
  vac_remaining: number | null
  personal_paid_days: number | null
  personal_used: number | null
  personal_unpaid_days: number | null
  sick_used: number | null
  comp_payout_baht: number | null
  vac_payout_baht: number | null
}
type Plan = {
  work_date: string
  therapist_id: string | null
  staff_id: string | null
  plan: string
}

const WEEKDAY = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"]

import type { PlanKind } from "./shift-actions"

/**
 * วนสถานะเมื่อแตะช่อง
 *   หมอนวด:  ทำงาน → หยุด → ลา → ทำงาน
 *   พนักงาน: ทำงาน → หยุด → ลา → ชดเชย → ทำงาน
 *
 * วันหยุดชดเชยมีเฉพาะพนักงานเงินเดือน — เจ้าของร้านให้หมอนวดเป็น
 * "สิทธิ์จองวันหยุดก่อนคนอื่น" แทน เพราะหมอได้ค่ามือตามงานที่ทำ
 */
const NEXT_THERAPIST: Record<string, PlanKind | null> = {
  work: "off",
  off: "leave",
  leave: null,
}
// เรียงตามความถี่ที่ใช้จริง: หยุดประจำสัปดาห์บ่อยสุด แล้วชดเชย 13 วัน/ปี
// ลากิจ 3 · ป่วยนาน ๆ ครั้ง · พักร้อน 6 — ของที่ใช้น้อยอยู่ท้าย กดไกลหน่อยได้
const NEXT_STAFF: Record<string, PlanKind | null> = {
  work: "off",
  off: "holiday_comp",
  holiday_comp: "personal",
  personal: "sick",
  sick: "vacation",
  vacation: null,
  // ของเก่าที่บันทึกไว้ก่อนแยกประเภท — แตะหนึ่งทีกลับเป็นทำงานปกติ แล้วค่อยเลือกใหม่
  leave: null,
}

const CELL: Record<string, { label: string; cls: string }> = {
  work: { label: "", cls: "bg-white hover:bg-slate-50" },
  off: { label: "หยุด", cls: "bg-slate-200 text-slate-600" },
  leave: { label: "ลา", cls: "bg-amber-100 text-amber-700" },
  holiday_comp: { label: "ชด", cls: "bg-sky-200 font-semibold text-sky-800" },
  personal: { label: "กิจ", cls: "bg-amber-300 font-semibold text-amber-900" },
  sick: { label: "ป่วย", cls: "bg-rose-200 font-semibold text-rose-800" },
  vacation: { label: "พัก", cls: "bg-violet-200 font-semibold text-violet-800" },
}

export function ShiftGrid({
  month,
  daysInMonth,
  today,
  therapists,
  staff,
  plans,
  balances,
}: {
  month: string
  daysInMonth: number
  today: string
  therapists: Person[]
  staff: Person[]
  plans: Plan[]
  balances: LeaveBalance[]
}) {
  const router = useRouter()
  const [busyCell, setBusyCell] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`
    const dow = new Date(date + "T00:00:00Z").getUTCDay()
    return { date, day: i + 1, weekday: WEEKDAY[dow], isMonday: dow === 1 }
  })

  const planOf = (personId: string, date: string) =>
    plans.find(
      (p) => p.work_date === date && (p.therapist_id === personId || p.staff_id === personId)
    )?.plan ?? "work"

  function tap(person: Person, kind: "therapist" | "staff", date: string) {
    const current = planOf(person.id, date)
    const next = (kind === "staff" ? NEXT_STAFF : NEXT_THERAPIST)[current] ?? null
    const cellKey = `${person.id}|${date}`
    setBusyCell(cellKey)
    startTransition(async () => {
      const r = await setShiftPlan(
        date,
        kind === "therapist" ? { therapistId: person.id } : { staffId: person.id },
        next
      )
      if (r.ok) router.refresh()
      else toast.error(r.error)
      setBusyCell(null)
    })
  }

  function copyWeek(weekStart: string) {
    startTransition(async () => {
      const r = await copyPreviousWeek(weekStart)
      if (r.ok) {
        toast.success("คัดลอกแผนสัปดาห์ก่อนหน้ามาแล้ว (ช่องที่จัดไว้แล้วไม่ถูกทับ)")
        router.refresh()
      } else {
        toast.error(r.error)
      }
    })
  }

  function renderRows(people: Person[], kind: "therapist" | "staff") {
    return people.map((person) => {
      // หมอที่วางแผนหยุดวันนั้น = จองไลน์รีเควสไม่ได้ + หน้าเข้างานขึ้น "หยุดตามแผน"
      const offCount = days.filter((d) => planOf(person.id, d.date) !== "work").length
      return (
        <tr key={person.id} className="border-t">
          <td className="sticky left-0 z-10 whitespace-nowrap border-r bg-white px-2 py-1 text-sm font-medium">
            {person.name}
            {person.role && <span className="font-normal text-slate-400"> · {person.role}</span>}
            {offCount > 0 && (
              <span className="ml-1 text-xs font-normal text-slate-400">({offCount} วัน)</span>
            )}
            {/* ยอดสิทธิ์รายปีของคนนั้น — เฉพาะพนักงานเงินเดือน */}
            {kind === "staff" &&
              (() => {
                const b = balances.find((x) => x.staff_id === person.id)
                if (!b) return null
                const onProbation = Boolean(b.probation_until && today < b.probation_until)
                return (
                  <span className="ml-1 block text-[10px] font-normal leading-tight">
                    {/* ไม่มีวันเริ่มงาน = คิดสิทธิ์พักร้อนไม่ได้ ต้องบอกให้เห็น ไม่ใช่ขึ้น 0 เงียบ ๆ */}
                    {!b.started_on && (
                      <span className="block text-red-600">⚠ ยังไม่ได้กรอกวันเริ่มงาน</span>
                    )}
                    {onProbation && (
                      <span className="block text-orange-600">
                        ทดลองงานถึง {b.probation_until!.slice(8, 10)}/{b.probation_until!.slice(5, 7)}
                      </span>
                    )}
                    {(b.comp_entitled ?? 0) > 0 && (
                      <span className={(b.comp_remaining ?? 0) === 0 ? "text-slate-400" : "text-sky-700"}>
                        ชด {b.comp_used ?? 0}/{b.comp_entitled}
                      </span>
                    )}
                    {(b.vac_entitled ?? 0) > 0 && (
                      <span className={(b.vac_remaining ?? 0) === 0 ? "text-slate-400" : "text-violet-700"}>
                        {" "}
                        · พัก {b.vac_used ?? 0}/{b.vac_entitled}
                      </span>
                    )}
                    <span
                      className={
                        (b.personal_unpaid_days ?? 0) > 0 ? "text-red-600" : "text-amber-700"
                      }
                    >
                      {" "}
                      · กิจ {b.personal_used ?? 0}/{b.personal_paid_days}
                      {(b.personal_unpaid_days ?? 0) > 0 && " (เกินไม่ได้ค่าจ้าง)"}
                    </span>
                  </span>
                )
              })()}
          </td>
          {days.map((d) => {
            const plan = planOf(person.id, d.date)
            const cell = CELL[plan]
            const busy = busyCell === `${person.id}|${d.date}`
            return (
              <td key={d.date} className="p-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => tap(person, kind, d.date)}
                  className={`h-10 w-10 border-l text-[10px] font-medium ${cell.cls} ${
                    d.date === today ? "ring-2 ring-violet-400 ring-inset" : ""
                  } ${busy ? "opacity-40" : ""}`}
                  aria-label={`${person.name} วันที่ ${d.day}`}
                >
                  {cell.label}
                </button>
              </td>
            )
          })}
        </tr>
      )
    })
  }

  // สรุปกำลังพลท้ายคอลัมน์: หมอที่ยังทำงานวันนั้น — เห็นวันกำลังพลบางทันที
  const therapistsPerDay = days.map(
    (d) => therapists.filter((t) => planOf(t.id, d.date) === "work").length
  )
  const minTherapists = Math.min(...therapistsPerDay)

  // ปุ่มคัดลอกรายสัปดาห์ (ทุกวันจันทร์ในเดือน)
  const mondays = days.filter((d) => d.isMonday).map((d) => d.date)

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="border-collapse">
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-600">
              <th className="sticky left-0 z-10 border-r bg-slate-50 px-2 py-1 text-left">
                คน \ วัน
              </th>
              {days.map((d) => (
                <th
                  key={d.date}
                  className={`w-10 border-l px-0 py-1 text-center font-normal ${
                    d.date === today ? "bg-violet-100 font-bold text-violet-700" : ""
                  }`}
                >
                  <div>{d.weekday}</div>
                  <div className="font-semibold">{d.day}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {renderRows(therapists, "therapist")}
            {staff.length > 0 && (
              <tr className="border-t bg-slate-50">
                <td
                  className="sticky left-0 z-10 border-r bg-slate-50 px-2 py-0.5 text-xs text-slate-500"
                  colSpan={daysInMonth + 1}
                >
                  พนักงาน
                </td>
              </tr>
            )}
            {renderRows(staff, "staff")}
            {/* แถวสรุป: หมอที่มาทำงานแต่ละวัน — สีแดงเมื่อบางกว่าปกติ */}
            <tr className="border-t bg-emerald-50/60">
              <td className="sticky left-0 z-10 border-r bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">
                หมอทำงาน (คน)
              </td>
              {days.map((d, i) => (
                <td
                  key={d.date}
                  className={`border-l text-center text-xs font-bold ${
                    therapistsPerDay[i] === minTherapists &&
                    therapistsPerDay[i] < therapists.length
                      ? "text-red-600"
                      : "text-emerald-700"
                  }`}
                >
                  {therapistsPerDay[i]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">คัดลอกแผนจากสัปดาห์ก่อนหน้า มาใส่สัปดาห์:</span>
        {mondays.map((monday) => (
          <Button
            key={monday}
            size="sm"
            variant="outline"
            onClick={() => copyWeek(monday)}
          >
            จ. {Number(monday.slice(8, 10))}
          </Button>
        ))}
      </div>
      <p className="text-xs text-slate-400">
        ช่องว่าง = ทำงานปกติ · เทา &quot;หยุด&quot; = หยุดประจำสัปดาห์ · ฟ้า &quot;ชด&quot; = วันหยุดชดเชย ·
        ส้ม &quot;กิจ&quot; = ลากิจ · ชมพู &quot;ป่วย&quot; = ลาป่วย · ม่วง &quot;พัก&quot; = ลาพักร้อน · กรอบม่วง = วันนี้
        <br />
        ชดเชยกับลากิจรวมกันไม่เกิน 2 วัน/เดือน · ลาป่วยไม่มีเพดาน · หมอนวดมีแค่หยุดกับลา
      </p>
    </div>
  )
}
