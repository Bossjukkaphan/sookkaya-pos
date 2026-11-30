"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { decideOvertime } from "./overtime-approve-actions"

/**
 * ปุ่มตัดสินใบเดียว — ข้อความ error จากฐานข้อมูลโผล่ที่ toast
 *
 * ใบที่ตัดสินไปแล้วยังมีปุ่มเปลี่ยนคำตัดสินให้เจ้าของร้าน เพราะปุ่มสองอันนี้
 * อยู่ติดกันบนมือถือ กดพลาดต้องแก้ได้ในแอป ไม่ใช่ต้องไปงัด SQL
 */
export function OvertimeDecideButtons({
  id,
  who,
  status = "pending",
}: {
  id: string
  who: string
  status?: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [, startTransition] = useTransition()

  function decide(approve: boolean) {
    setBusy(true)
    startTransition(async () => {
      const r = await decideOvertime(id, approve)
      if (r.ok) {
        toast.success(approve ? `อนุมัติ OT ของ ${who} แล้ว` : `ไม่อนุมัติ OT ของ ${who}`)
        router.refresh()
      } else {
        toast.error(r.error)
      }
      setBusy(false)
    })
  }

  return (
    <div className="flex shrink-0 gap-1.5">
      {status !== "approved" && (
        <Button
          size="sm"
          className="bg-emerald-600 hover:bg-emerald-700"
          disabled={busy}
          onClick={() => decide(true)}
        >
          อนุมัติ
        </Button>
      )}
      {status !== "rejected" && (
        <Button
          size="sm"
          variant="outline"
          className="text-red-600"
          disabled={busy}
          onClick={() => decide(false)}
        >
          {status === "approved" ? "ถอนอนุมัติ" : "ไม่อนุมัติ"}
        </Button>
      )}
    </div>
  )
}
