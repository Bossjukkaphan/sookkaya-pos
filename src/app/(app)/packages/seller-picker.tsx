"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  parseSellerValue,
  sellerLabel,
  type SellerOption,
} from "@/lib/package-commission"
import { setTopupSeller } from "./seller-actions"

/**
 * ช่องเลือกคนเชียร์ของใบหนึ่ง — เปลี่ยนแล้วบันทึกทันที
 *
 * คนที่เข้างานวันนั้นถูกดันขึ้นหัวลิสต์มาแล้วจาก sellerOptions ฝั่ง server
 * ระบบไม่เลือกให้เอง (ดูสเปกข้อ 3.2) — การเดาจากคิวจะผูกคอมผิดคนเงียบ ๆ
 */
export function SellerPicker({
  topupId,
  current,
  options,
}: {
  topupId: string
  /** ค่าปัจจุบัน "reception:<id>" / "therapist:<id>" / "" */
  current: string
  options: SellerOption[]
}) {
  const router = useRouter()
  const [value, setValue] = useState(current)
  const [busy, setBusy] = useState(false)
  const [, startTransition] = useTransition()

  function onChange(next: string) {
    const prev = value
    setValue(next)
    setBusy(true)
    startTransition(async () => {
      const r = await setTopupSeller(topupId, parseSellerValue(next))
      if (r.ok) {
        router.refresh()
      } else {
        setValue(prev) // ไม่สำเร็จต้องเด้งกลับ ไม่ใช่ค้างค่าที่ยังไม่ได้บันทึก
        toast.error(r.error)
      }
      setBusy(false)
    })
  }

  const worked = options.filter((o) => o.worked)
  const others = options.filter((o) => !o.worked && !o.retired)
  // คนที่ลาออก/ปิดชื่อไปแล้ว ยังต้องเลือกได้สำหรับใบเก่า — แยกกลุ่มและติดป้ายไว้
  // ไม่งั้นค่าที่ตั้งไว้แล้วจะไม่มี option ให้แมตช์ แล้ว <select> จะโชว์ว่าง
  // ซึ่งดูเหมือน "ไม่มีคนเชียร์" ทั้งที่มีอยู่ — กดผิดทีเดียวคือลบของจริงทิ้ง
  const retired = options.filter((o) => !o.worked && o.retired)

  return (
    <select
      value={value}
      disabled={busy}
      onChange={(e) => onChange(e.target.value)}
      aria-label="ใครเชียร์ขายใบนี้"
      className="h-9 max-w-44 rounded-md border border-input bg-transparent px-2 text-sm outline-none disabled:opacity-50"
    >
      <option value="">— ไม่มีคนเชียร์ —</option>
      {worked.length > 0 && (
        <optgroup label="เข้างานวันนั้น">
          {worked.map((o) => (
            <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>
              {o.name} · {sellerLabel(o.kind)}
            </option>
          ))}
        </optgroup>
      )}
      {others.length > 0 && (
        <optgroup label="คนอื่น">
          {others.map((o) => (
            <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>
              {o.name} · {sellerLabel(o.kind)}
            </option>
          ))}
        </optgroup>
      )}
      {retired.length > 0 && (
        <optgroup label="ออกไปแล้ว">
          {retired.map((o) => (
            <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>
              {o.name} · {sellerLabel(o.kind)} (ออกแล้ว)
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}
