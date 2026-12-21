"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { saveStaffMember } from "./settings-actions"
import { formatThaiDate } from "@/lib/datetime"
import { NEW_ROLE_VALUE, staffRoleOptions } from "@/lib/staff-roles"
import { isOnProbation, probationUntil, type StaffKind } from "@/lib/staff-onboarding"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"

export type Staff = {
  id: string
  name: string
  role: string
  is_active: boolean
  is_part_time: boolean
  started_on: string | null
  confirmed_on: string | null
  therapist_id: string | null
  shares_package_pool: boolean
  /** null = ยังไม่มีแถวเงินเดือน (ไม่ควรเกิด เพราะมีทริกเกอร์สร้างให้) */
  base_salary: number | null
}

const KINDS: { v: StaffKind; label: string; hint: string }[] = [
  { v: "staff", label: "พนักงาน", hint: "ต้อนรับ แม่บ้าน พ่อบ้าน ผู้จัดการ — กินเงินเดือน" },
  { v: "therapist", label: "หมอนวด", hint: "ได้ค่ามือต่อคิว ไม่มีเงินเดือน" },
  { v: "both", label: "ทั้งสองอย่าง", hint: "เช่นพี่บูม — ต้อนรับและลงนวดเองด้วย" },
]

/**
 * จัดการคนในทีมทั้งหมดในที่เดียว — หมอนวด พนักงาน และคนที่เป็นทั้งสองอย่าง
 *
 * เดิมแยกสองแท็บแล้วต้องไปกรอกเงินเดือนต่อที่หน้า /team อีกที คนหนึ่งคนจึงกระจายสามที่
 * และฟอร์มไม่เคยมีช่องวันเริ่มงานเลย ทำให้ข้อมูลขาดตั้งแต่วันแรกโดยไม่มีใครรู้
 *
 * ตอนนี้: เลือกบทบาท กรอกครั้งเดียว ระบบสร้างแถวที่ต้องมีให้เอง และ
 * วันเริ่มงานเป็นช่องบังคับ เพราะมันคือต้นตอของตัวเลขเงินที่เคยผิด
 */
export function StaffTab({
  staff,
  canEdit,
  canEditSalary,
  today,
}: {
  staff: Staff[]
  canEdit: boolean
  /** เจ้าของร้านเท่านั้น — นโยบาย staff_pay_update เป็น admin */
  canEditSalary: boolean
  today: string
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<Staff | "new" | null>(null)
  const [roleChoice, setRoleChoice] = useState("")
  const [kind, setKind] = useState<StaffKind>("staff")
  const [startedOn, setStartedOn] = useState("")
  const [confirmedOn, setConfirmedOn] = useState("")
  const [pending, startTransition] = useTransition()

  const roles = staffRoleOptions(staff.map((s) => s.role))

  function startEdit(target: Staff | "new") {
    if (target === "new") {
      setRoleChoice(roles[0] ?? "")
      setKind("staff")
      setStartedOn("")
      setConfirmedOn("")
    } else {
      setRoleChoice(target.role)
      setKind(target.therapist_id ? "both" : "staff")
      setStartedOn(target.started_on ?? "")
      setConfirmedOn(target.confirmed_on ?? "")
    }
    setEditing(target)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    startTransition(async () => {
      const result = await saveStaffMember(formData)
      if (result.ok) {
        toast.success("บันทึกแล้ว")
        setEditing(null)
        router.refresh()
      } else {
        toast.error(result.error)
      }
    })
  }

  const active = staff.filter((s) => s.is_active)
  const resigned = staff.filter((s) => !s.is_active)
  const needStartedOn = active.filter((s) => !s.started_on)
  const needSalary = active.filter((s) => s.base_salary === null || s.base_salary <= 0)

  if (editing) {
    const s = editing === "new" ? null : editing
    const until = probationUntil(startedOn || null, confirmedOn || null)
    // คนที่เป็นหมออยู่แล้วเปลี่ยนกลับเป็นพนักงานล้วนไม่ได้ บิลเดิมอ้างแถวหมออยู่
    const lockedToBoth = Boolean(s?.therapist_id)

    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        {s && <input type="hidden" name="id" value={s.id} />}
        <input type="hidden" name="kind" value={kind} />

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">บทบาทในร้าน</legend>
          <div className="space-y-2">
            {KINDS.map((k) => {
              // แก้คนเก่า: ห้ามย้ายไปเป็นหมอนวดล้วน จะทิ้งประวัติเข้างานฝั่งพนักงาน
              const disabled =
                (s !== null && k.v === "therapist") || (lockedToBoth && k.v === "staff")
              return (
                <label
                  key={k.v}
                  className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 ${
                    disabled ? "cursor-not-allowed opacity-40" : ""
                  }`}
                >
                  <input
                    type="radio"
                    className="mt-1"
                    checked={kind === k.v}
                    disabled={disabled}
                    onChange={() => setKind(k.v)}
                  />
                  <span className="text-sm">
                    <span className="font-medium">{k.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-600">{k.hint}</span>
                  </span>
                </label>
              )
            })}
          </div>
          {s && (
            <p className="text-xs text-slate-500">
              พนักงานที่เริ่มลงนวดเองด้วย เปลี่ยนเป็น &quot;ทั้งสองอย่าง&quot; ได้
              แต่ย้อนกลับไม่ได้ เพราะบิลค่ามือเดิมอ้างถึงอยู่
            </p>
          )}
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="staff_name">ชื่อ</Label>
          <Input
            id="staff_name"
            name="name"
            className="h-12"
            required
            defaultValue={s?.name}
            placeholder="เช่น บูม รีเซฟชั่น"
          />
          {kind === "both" && (
            <p className="text-xs text-slate-500">
              ชื่อนี้จะใช้ทั้งในคิวหมอนวดและรายการเข้างานพนักงาน เปลี่ยนที่นี่ที่เดียวตรงกันทั้งคู่
            </p>
          )}
        </div>

        {kind !== "therapist" && (
          <div className="space-y-2">
            <Label htmlFor="staff_role">ตำแหน่ง</Label>
            <select
              id="staff_role"
              name="role"
              value={roleChoice}
              onChange={(e) => setRoleChoice(e.target.value)}
              className="h-12 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none"
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value={NEW_ROLE_VALUE}>+ เพิ่มตำแหน่งใหม่...</option>
            </select>
            {roleChoice === NEW_ROLE_VALUE && (
              <Input
                name="role_custom"
                className="h-12"
                required
                autoFocus
                placeholder="พิมพ์ชื่อตำแหน่งใหม่ เช่น เด็กฝึกงาน"
                aria-label="ตำแหน่งใหม่"
              />
            )}
            <p className="text-xs text-slate-500">
              ตำแหน่งที่พิมพ์ใหม่จะกลายเป็นตัวเลือกให้ครั้งต่อไปเอง ไม่ต้องแจ้งใครแก้ระบบ
            </p>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="staff_started_on">
            วันเริ่มงาน <span className="text-red-600">*</span>
          </Label>
          <Input
            id="staff_started_on"
            name="started_on"
            type="date"
            className="h-12"
            required
            value={startedOn}
            onChange={(e) => setStartedOn(e.target.value)}
          />
          <p className="text-xs text-slate-500">
            วันแรกที่เขามาทำงานจริง — ระบบใช้คิดเงินเดือนเดือนแรก (หารตามวัน)
            สิทธิ์พักร้อน และวันพ้นทดลองงาน กรอกผิดตัวเลขเงินผิดตามทั้งหมด
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="staff_confirmed_on">วันบรรจุเป็นพนักงานประจำ (ไม่บังคับ)</Label>
          <Input
            id="staff_confirmed_on"
            name="confirmed_on"
            type="date"
            className="h-12"
            value={confirmedOn}
            onChange={(e) => setConfirmedOn(e.target.value)}
          />
          {until && (
            <p
              className={`rounded-md border p-2 text-xs ${
                isOnProbation(startedOn || null, confirmedOn || null, today)
                  ? "border-orange-300 bg-orange-50 text-orange-800"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800"
              }`}
            >
              {confirmedOn
                ? `บรรจุแล้วตั้งแต่ ${formatThaiDate(until)}`
                : `พ้นทดลองงาน ${formatThaiDate(until)} (นับ 119 วันจากวันเริ่มงาน)`}
              {isOnProbation(startedOn || null, confirmedOn || null, today) && (
                <span className="mt-1 block">
                  ระหว่างทดลองงาน: ลาแล้วไม่ได้ค่าจ้างวันนั้น · ใช้ลากิจกับวันหยุดชดเชยไม่ได้
                  (สิทธิ์ยังสะสมไว้) · วันหยุดประจำสัปดาห์ยังได้เงินตามปกติ
                </span>
              )}
            </p>
          )}
          <p className="text-xs text-slate-500">
            ปล่อยว่างได้ ระบบคิดให้เองจากวันเริ่มงาน + 119 วัน ·
            กรอกเมื่อบรรจุก่อนหรือหลังกำหนด แล้วค่าที่กรอกจะชนะ
          </p>
        </div>

        {kind !== "therapist" && (
          <div className="space-y-2">
            <Label htmlFor="staff_base_salary">เงินเดือนตั้งต้น (฿/เดือน)</Label>
            <Input
              id="staff_base_salary"
              name="base_salary"
              type="number"
              inputMode="numeric"
              className="h-12"
              disabled={!canEditSalary}
              defaultValue={s?.base_salary ?? ""}
              placeholder={canEditSalary ? "เช่น 15000" : "เจ้าของร้านเป็นคนกรอก"}
            />
            <p className="text-xs text-slate-500">
              {canEditSalary
                ? "ปล่อยว่าง = ไม่เปลี่ยนของเดิม · ถ้าต้องการศูนย์จริง ๆ ให้พิมพ์เลข 0"
                : "ช่องนี้เจ้าของร้านกรอกเอง — บันทึกคนใหม่ได้เลย ระบบจะแจ้งไลน์ให้เจ้าของร้านมาใส่เงินเดือน"}
            </p>
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">สถานะ</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: "active", label: "ทำงานอยู่" },
              { v: "resigned", label: "ลาออกแล้ว" },
            ].map((o) => (
              <label
                key={o.v}
                className="flex cursor-pointer items-center gap-2 rounded-md border p-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50"
              >
                <input
                  type="radio"
                  name="status"
                  value={o.v}
                  defaultChecked={(s?.is_active ?? true) === (o.v === "active")}
                />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50">
          <input
            type="checkbox"
            name="is_part_time"
            defaultChecked={s?.is_part_time ?? false}
            className="mt-1"
          />
          <span className="text-sm">
            <span className="font-medium">พาร์ทไทม์ — เรียกเป็นครั้งคราว</span>
            <span className="mt-0.5 block text-xs text-slate-600">
              ชื่อยังอยู่ให้ติ๊กเข้างานได้ทุกวันที่เขามา แต่วันที่ไม่ได้เรียกจะไม่ถูกนับว่าขาดงาน
              และไม่ต้องลงวันหยุดล่วงหน้าให้
            </span>
          </span>
        </label>

        {kind !== "therapist" && (
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-sky-500 has-[:checked]:bg-sky-50">
            <input
              type="checkbox"
              name="shares_package_pool"
              defaultChecked={s?.shares_package_pool ?? false}
              className="mt-1"
            />
            <span className="text-sm">
              <span className="font-medium">ร่วมแบ่งคอมแพ็กเกจฝั่งต้อนรับ</span>
              <span className="mt-0.5 block text-xs text-slate-600">
                เปิดให้พนักงานต้อนรับ · ปิดไว้สำหรับแม่บ้าน พ่อบ้าน และพาร์ทไทม์
              </span>
            </span>
          </label>
        )}

        <div className="flex gap-2">
          <Button type="submit" className="h-12 flex-1" disabled={pending}>
            {pending ? "กำลังบันทึก..." : s ? "บันทึก" : "บันทึกและแจ้งเจ้าของร้าน"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12"
            onClick={() => setEditing(null)}
          >
            ยกเลิก
          </Button>
        </div>

        {s && (
          <p className="text-xs text-slate-500">
            เปลี่ยนเป็น &quot;ลาออกแล้ว&quot; ชื่อจะหายจากรายการติ๊กเข้างานและตารางจัดวันหยุด
            แต่ประวัติเข้างานเดิมยังอยู่ครบ กดกลับเป็น &quot;ทำงานอยู่&quot; ได้ทุกเมื่อ
          </p>
        )}
      </form>
    )
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <Button onClick={() => startEdit("new")} className="h-11 w-full">
          + เพิ่มคนเข้าทีม
        </Button>
      )}

      {/* ข้อมูลขาดทำให้ตัวเลขเงินผิดเงียบ ๆ — ต้องเห็นว่าใครยังไม่ครบ ไม่ใช่รอให้มาเจอตอนจ่ายเงิน */}
      {needStartedOn.length > 0 && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium">⚠️ ยังไม่ได้กรอกวันเริ่มงาน {needStartedOn.length} คน</p>
          <p className="mt-0.5 text-xs">
            {needStartedOn.map((s) => s.name).join(" · ")} — เงินเดือนเดือนแรกจะคิดเต็มเดือน
            และสิทธิ์พักร้อนจะยังไม่ขึ้น กดแก้ไขแล้วกรอกวันให้ครบ
          </p>
        </div>
      )}
      {needSalary.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">ยังไม่ได้ตั้งเงินเดือน {needSalary.length} คน</p>
          <p className="mt-0.5 text-xs">
            {needSalary.map((s) => s.name).join(" · ")}
            {canEditSalary ? " — กดแก้ไขแล้วใส่เงินเดือน" : " — รอเจ้าของร้านใส่ให้"}
          </p>
        </div>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-slate-600">ทำงานอยู่ ({active.length})</h3>
        {active.map((s) => {
          const until = probationUntil(s.started_on, s.confirmed_on)
          const onProbation = isOnProbation(s.started_on, s.confirmed_on, today)
          return (
            <Card key={s.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {s.name}
                    <span className="ml-1 font-normal text-slate-500">· {s.role}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {s.therapist_id && (
                      <Badge
                        variant="outline"
                        className="border-emerald-300 bg-emerald-50 font-normal text-emerald-700"
                      >
                        ลงนวดด้วย
                      </Badge>
                    )}
                    {s.is_part_time && (
                      <Badge
                        variant="outline"
                        className="border-amber-300 bg-amber-50 font-normal text-amber-700"
                      >
                        พาร์ทไทม์
                      </Badge>
                    )}
                    {!s.started_on ? (
                      <Badge
                        variant="outline"
                        className="border-red-300 bg-red-50 font-normal text-red-700"
                      >
                        ไม่มีวันเริ่มงาน
                      </Badge>
                    ) : onProbation ? (
                      <Badge
                        variant="outline"
                        className="border-orange-300 bg-orange-50 font-normal text-orange-700"
                      >
                        ทดลองงานถึง {formatThaiDate(until!)}
                      </Badge>
                    ) : null}
                  </span>
                </span>
                {canEdit && (
                  <Button variant="ghost" size="sm" onClick={() => startEdit(s)}>
                    แก้ไข
                  </Button>
                )}
              </CardContent>
            </Card>
          )
        })}
      </section>

      {resigned.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-slate-600">ลาออกแล้ว ({resigned.length})</h3>
          {resigned.map((s) => (
            <Card key={s.id} className="opacity-60">
              <CardContent className="flex items-center justify-between py-3">
                <span className="min-w-0 truncate">
                  {s.name} <Badge variant="outline">ลาออก</Badge>
                  <span className="ml-1 text-slate-500">· {s.role}</span>
                </span>
                {canEdit && (
                  <Button variant="ghost" size="sm" onClick={() => startEdit(s)}>
                    แก้ไข
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </section>
      )}
    </div>
  )
}
