"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { updateStaffMember } from "./staff-actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

type StaffRow = {
  id: string
  name: string
  role: string | null
  base_salary: number
  is_active: boolean
  shares_package_pool: boolean
}

/**
 * แก้เงินเดือนตั้งต้น + สถานะยังทำงาน + ร่วมแบ่งคอมกองต้อนรับ
 *
 * ยอดเงินเดือนใช้เทียบตอนยืนยันการจ่ายเงินเดือนบนหน้าค่ามือ
 * ส่วนช่อง "แบ่งคอม" คุมว่าใครเข้าสมการหารกองที่หน้าคอมแพ็กเกจ (ดู migration 20261201200000)
 */
export function StaffSalaryCard({ staff }: { staff: StaffRow[] }) {
  const [pending, startTransition] = useTransition()
  // ค่าที่กำลังแก้ค้างไว้ต่อคน — บันทึกทีละคน ไม่มีฟอร์มรวม
  const [draft, setDraft] = useState<
    Record<string, { salary: string; active: boolean; pool: boolean }>
  >(
    Object.fromEntries(
      staff.map((s) => [
        s.id,
        { salary: String(s.base_salary), active: s.is_active, pool: s.shares_package_pool },
      ])
    )
  )

  function save(id: string) {
    const d = draft[id]
    // แถวที่เพิ่งโผล่มาหลังหน้ารีเฟรช (เพิ่มพนักงานจากหน้าเข้างาน) ยังไม่มี draft
    // ถ้าปล่อยไป d.salary จะระเบิดเป็น TypeError ตอนกดบันทึก
    if (!d) {
      toast.error("แถวนี้ยังไม่พร้อมบันทึก — รีเฟรชหน้าก่อน")
      return
    }
    // ⚠️ ช่องว่างห้ามกลายเป็น 0 — Number("") = 0 ซึ่งผ่านด่าน "ตัวเลข ≥ 0" ของ
    // staff-actions แล้วเขียนทับเงินเดือนจริงเป็น 0 โดยไม่มีอะไรให้ย้อน
    // (0 ที่ "พิมพ์เอง" ยังบันทึกได้ตามปกติ เช่นแม่บ้านที่ไม่ได้ตั้งเงินเดือน)
    if (d.salary.trim() === "") {
      toast.error("ยังไม่ได้กรอกเงินเดือน — ถ้าต้องการ 0 ให้พิมพ์เลข 0")
      return
    }
    if (!Number.isFinite(Number(d.salary)) || Number(d.salary) < 0) {
      toast.error("เงินเดือนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป")
      return
    }
    startTransition(async () => {
      const result = await updateStaffMember(id, {
        baseSalary: Number(d.salary),
        isActive: d.active,
        sharesPackagePool: d.pool,
      })
      if (result.ok) toast.success("บันทึกแล้ว")
      else toast.error(result.error)
    })
  }

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div>
          <p className="font-semibold">เงินเดือนตั้งต้นพนักงานประจำ</p>
          <p className="text-xs text-slate-500">
            ใช้เทียบตอนยืนยันการจ่ายเงินเดือนในหน้าค่ามือ · โบนัส/เงินพิเศษไม่ต้องใส่ตรงนี้
            เขียนเป็นเหตุผลตอนติ๊กแทน · คนลาออกให้ปิด &quot;ยังทำงาน&quot; แล้วจะหลุดจากยอดคาดหวังเอง ·
            &quot;แบ่งคอม&quot; = ร่วมหารกองคอมแพ็กเกจฝั่งต้อนรับ (ปิดไว้สำหรับพาร์ทไทม์/แม่บ้าน/พ่อบ้าน)
          </p>
        </div>
        <ul className="space-y-2">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <span className={`min-w-32 ${draft[s.id]?.active ? "" : "text-slate-400 line-through"}`}>
                {s.name}
                {s.role && <span className="ml-1 text-xs text-slate-400">({s.role})</span>}
              </span>
              <Input
                type="number" inputMode="numeric" className="h-10 w-32"
                value={draft[s.id]?.salary ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], salary: e.target.value } }))}
              />
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={draft[s.id]?.active ?? true}
                  onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], active: e.target.checked } }))} />
                ยังทำงาน
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={draft[s.id]?.pool ?? true}
                  onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], pool: e.target.checked } }))} />
                แบ่งคอม
              </label>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => save(s.id)}>
                บันทึก
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
