"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { decideOvertime } from "./overtime-approve-actions"

/** ปุ่มอนุมัติ/ไม่อนุมัติของใบเดียว — ข้อความ error จากฐานข้อมูลโผล่ที่ toast */
export function OvertimeDecideButtons({ id, who }: { id: string; who: string }) {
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
      <Button
        size="sm"
        className="bg-emerald-600 hover:bg-emerald-700"
        disabled={busy}
        onClick={() => decide(true)}
      >
        อนุมัติ
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="text-red-600"
        disabled={busy}
        onClick={() => decide(false)}
      >
        ไม่อนุมัติ
      </Button>
    </div>
  )
}
