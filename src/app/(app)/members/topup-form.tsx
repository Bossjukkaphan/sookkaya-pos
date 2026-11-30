"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { toast } from "sonner"

import { createTopup } from "./member-actions"
import { createClient } from "@/lib/supabase/client"
import { MEMBER_TIERS, REAL_MONEY_METHODS, formatBaht } from "@/lib/constants"
import { ilikeOr } from "@/lib/search"
import { addMonths, formatThaiDate, todayInShopTz } from "@/lib/datetime"
import { sellerLabel, type SellerOption } from "@/lib/package-commission"
import { SimilarPhoneHint } from "@/components/similar-phone-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"

type Match = { id: string; name: string; nickname: string | null; phone: string | null }

export function TopupForm({ sellers = [] }: { sellers?: SellerOption[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [search, setSearch] = useState("")
  const [matches, setMatches] = useState<Match[]>([])
  const [customer, setCustomer] = useState<Match | null>(null)
  const [tierName, setTierName] = useState("")
  const [paymentMethod, setPaymentMethod] = useState("")

  const tier = MEMBER_TIERS.find((t) => t.tier === tierName)
  const today = todayInShopTz()

  // คำนวณตอน render แทนการ setState ล้างผลลัพธ์ใน effect
  const canSearch = !customer && search.trim().length >= 2
  const visibleMatches = canSearch ? matches : []

  useEffect(() => {
    if (!canSearch) return

    const term = search.trim()
    let cancelled = false

    const timer = setTimeout(async () => {
      const supabase = createClient()
      // ilikeOr ครอบคำค้นด้วยเครื่องหมายคำพูด — ห้ามต่อสตริงเอง
      // แค่ผู้ใช้พิมพ์จุลภาค PostgREST ก็อ่านเป็นตัวคั่นเงื่อนไขแล้วพังทั้ง query
      // แล้วจะเลือกลูกค้าไม่ได้เลย ทั้งที่ปุ่มบันทึกต้องมี customer_id ถึงจะกดได้
      const { data } = await supabase
        .from("customers")
        .select("id, name, nickname, phone")
        .or(ilikeOr(["name", "nickname", "phone"], term))
        .limit(6)
      if (!cancelled) setMatches(data ?? [])
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [canSearch, search])

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)

    startTransition(async () => {
      const result = await createTopup(formData)
      if (result.ok) {
        toast.success("เติมเงินสมาชิกสำเร็จ")
        setCustomer(null)
        setSearch("")
        setTierName("")
        setPaymentMethod("")
        // ล้างช่องที่ไม่ได้ผูกกับ state ด้วย (คนเชียร์ขาย · หมายเหตุ)
        // ไม่งั้นค่าของบิลที่แล้วค้างอยู่ในฟอร์มที่ "ดูเหมือนว่าง" แล้วบิลถัดไป
        // จะถูกบันทึกคอมให้คนเดิมเงียบ ๆ — หน้าตรวจสอบจับไม่ได้ด้วยเพราะมันเห็นแค่
        // "ระบุแล้ว" ไม่ได้เห็นว่า "ระบุถูกไหม"
        form.reset()
        router.refresh()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <input type="hidden" name="customer_id" value={customer?.id ?? ""} />
      <input type="hidden" name="tier" value={tierName} />
      <input type="hidden" name="payment_method" value={paymentMethod} />

      {/* เลือกลูกค้า */}
      <div className="space-y-2">
        <Label htmlFor="member_search">ลูกค้า</Label>
        {customer ? (
          <div className="flex items-center justify-between rounded-md border p-3">
            <span>
              {customer.name}
              {customer.phone && (
                <span className="text-slate-500"> · {customer.phone}</span>
              )}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomer(null)
                setSearch("")
              }}
            >
              เปลี่ยน
            </Button>
          </div>
        ) : (
          <div className="relative">
            <Input
              id="member_search"
              className="h-12"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="พิมพ์ชื่อหรือเบอร์โทรเพื่อค้นหา"
              autoComplete="off"
            />
            {visibleMatches.length > 0 && (
              <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-white shadow-lg">
                {visibleMatches.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2.5 text-left text-sm hover:bg-slate-100"
                      onClick={() => {
                        setCustomer(m)
                        setMatches([])
                      }}
                    >
                      {m.name}
                      {m.nickname && (
                        <span className="text-slate-500"> ({m.nickname})</span>
                      )}
                      {m.phone && (
                        <span className="ml-2 text-slate-400">{m.phone}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {/* พิมพ์เบอร์แล้วไม่เจอ — เตือนว่ามีเบอร์ใกล้เคียง ก่อนจะไปเติมให้ผิดคน */}
            <div className="mt-2">
              <SimilarPhoneHint
                term={search}
                show={canSearch && visibleMatches.length === 0}
                onPick={(c) => {
                  setCustomer(c)
                  setMatches([])
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* แพ็กเกจ */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">แพ็กเกจสมาชิก</legend>
        <div className="grid gap-2">
          {MEMBER_TIERS.map((t) => (
            <button
              key={t.tier}
              type="button"
              onClick={() => setTierName(t.tier)}
              aria-pressed={tierName === t.tier}
              className={`rounded-lg border p-3 text-left transition-colors ${
                tierName === t.tier
                  ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20"
                  : "hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">{t.tier}</span>
                <span className="text-lg font-bold">
                  {formatBaht(t.cash)} ฿
                </span>
              </div>
              <p className="text-sm text-slate-600">
                ใช้ได้{" "}
                <span className="font-medium text-emerald-800">
                  {formatBaht(t.credit)} บาท
                </span>{" "}
                (แถม {formatBaht(t.bonus)}) · อายุ {t.months} เดือน
              </p>
            </button>
          ))}
        </div>
      </fieldset>

      {/* ช่องทางชำระเงิน */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">ช่องทางชำระเงิน</legend>
        <div className="grid grid-cols-2 gap-2">
          {REAL_MONEY_METHODS.map((m) => (
            <Button
              key={m}
              type="button"
              variant={paymentMethod === m ? "default" : "outline"}
              className="h-12"
              onClick={() => setPaymentMethod(m)}
              aria-pressed={paymentMethod === m}
            >
              {m}
            </Button>
          ))}
        </div>
      </fieldset>

      {sellers.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="topup_sold_by">ใครเชียร์ขาย (ไม่บังคับ)</Label>
          <select
            id="topup_sold_by"
            name="sold_by"
            className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none"
            defaultValue=""
          >
            <option value="">— ยังไม่ระบุ —</option>
            {/* ตอนเช้าก่อนใครเช็คอิน กลุ่มนี้จะว่าง — ไม่ render หัวข้อเปล่า ๆ */}
            {sellers.some((o) => o.worked) && (
              <optgroup label="เข้างานวันนี้">
                {sellers
                  .filter((o) => o.worked)
                  .map((o) => (
                    <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>
                      {o.name} · {sellerLabel(o.kind)}
                    </option>
                  ))}
              </optgroup>
            )}
            {sellers.some((o) => !o.worked) && (
              <optgroup label="คนอื่น">
                {sellers
                  .filter((o) => !o.worked)
                  .map((o) => (
                    <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>
                      {o.name} · {sellerLabel(o.kind)}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
          <p className="text-xs text-slate-500">
            ขายได้ก่อนนวด = พนักงานต้อนรับ · ขายได้หลังนวดโดยมีหมอมาด้วย = หมอคนนั้น ·
            ลืมใส่ไม่เป็นไร เติมย้อนหลังได้ที่หน้าคอมแพ็กเกจ
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="topup_notes">หมายเหตุ</Label>
        <Input
          id="topup_notes"
          name="notes"
          className="h-11"
          placeholder="ไม่บังคับ"
        />
      </div>

      {tier && (
        <Card className="border-emerald-200 bg-emerald-50">
          <CardContent className="space-y-1 py-4 text-sm">
            <div className="flex justify-between">
              <span>รับเงินสด</span>
              <span className="font-semibold">{formatBaht(tier.cash)} ฿</span>
            </div>
            <div className="flex justify-between">
              <span>เครดิตที่ใช้ได้</span>
              <span className="font-semibold">{formatBaht(tier.credit)} ฿</span>
            </div>
            <div className="flex justify-between">
              <span>หมดอายุ</span>
              <span className="font-semibold">
                {formatThaiDate(addMonths(today, tier.months))}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <Button
        type="submit"
        className="h-14 w-full text-lg"
        disabled={pending || !customer || !tierName || !paymentMethod}
      >
        {pending ? "กำลังบันทึก..." : "บันทึกการเติมเงิน"}
      </Button>
    </form>
  )
}
