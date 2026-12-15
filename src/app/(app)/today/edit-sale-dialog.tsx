"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Pencil } from "lucide-react"
import { toast } from "sonner"

import { updateSale } from "../sale-actions"
import { getCreditBuckets, getSaleAllocations } from "../credit-actions"
import {
  planCreditSplit,
  round2,
  usableCreditOn,
  weightedRecognizeRatio,
  type TopupBucket,
} from "@/lib/topup-credit"
import { deleteBillPayment, updateBillPaymentAmount, updateBillPaymentMethod } from "../payment-actions"
import { PAYMENT_AMOUNT_EDIT_REASONS, type PaymentAmountEditReason } from "@/lib/payments"
import { CollectDueDialog } from "../collect-due-dialog"
import { CustomerPicker } from "../pos/customer-picker"
import { OWNER_SEAT, normalizeSeat, seatOptions } from "@/lib/guest-seat"
import { computeSaleAmounts } from "@/lib/sale-math"
import {
  creditPromoBlockError,
  HAPPY_HOUR_KEY,
  happyHourDiscountBaht,
  promoDiscountBaht,
  promoKey,
} from "@/lib/promo"
import { isCreditExpiredOn, isCreditFrozen } from "@/lib/member-credit"
import { cn } from "@/lib/utils"
import {
  GOWABI_METHOD,
  MEMBER_CREDIT_METHOD,
  PAYMENT_METHODS,
  PRIVATE_ROOM_FEE,
  REAL_MONEY_METHODS,
  REQUEST_FEE,
  formatBaht,
} from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ServiceCombobox,
  type ComboboxService,
} from "@/components/service-combobox"

export type Therapist = { id: string; name: string }
export type Service = { id: string; name: string; price: number; commission: number }
export type Promotion = {
  id: string
  name: string
  discount_pct: number | null
  /** โปรนี้ใช้ร่วมกับเครดิตสมาชิกไม่ได้ (ธงในตาราง promotions) */
  blocks_member_credit: boolean | null
}
export type MemberBalance = {
  credit_balance: number
  credit_granted: number
  cash_paid: number
  /** วันหมดอายุของทั้งกระปุก — null = ไม่เคยเติมเงิน · ใช้เทียบกับ sale_date ของบิล ไม่ใช่วันนี้ */
  next_expiry: string | null
}

/** บรรทัดชำระของบิล (bill_payments) — บิลเก่า/Gowabi/KOL ไม่ track จึงไม่มีบรรทัดให้แสดง */
export type BillPaymentLine = {
  id: string
  method: string
  amount: number
  received_date: string
  /** เวลารับเงินจริง (timestamptz) — โชว์กำกับบรรทัดแบบ ThaiHand "ครั้งที่ N (วิธี) วันที่ (เวลา)" */
  received_at: string | null
}

/** ข้อมูลรายการขายเท่าที่ฟอร์มแก้ไขต้องใช้ — แปลง numeric ของ postgres เป็น number มาแล้ว */
export type EditableSale = {
  id: string
  /** บิลชุด (หลายรายการจ่ายรวม) — ว่าง = บิลเดี่ยว กุญแจบรรทัดชำระคือ bill_id ?? id เสมอ */
  bill_id: string | null
  receipt_no: string | null
  /** วันที่ของบิล — updateSale เทียบวันหมดอายุเครดิตกับค่านี้ ไม่ใช่วันนี้ */
  sale_date: string
  sale_time: string | null
  service_id: string | null
  service_name: string | null
  therapist_id: string | null
  customer_id: string | null
  customer_name: string | null
  customer_phone: string | null
  /** ที่นั่งในบิล: 1 = เจ้าของบิล · 2+ = คนที่มาด้วย · null = บิลก่อน 11/12/2569 (ถือเป็นเจ้าของบิล) */
  guest_seat: number | null
  coupon_promo: string | null
  discount: number
  net_amount: number
  payment_method: string
  is_request: boolean
  request_fee: number
  room_fee: number
  credit_used: number
  revenue_recognize: number
  notes: string | null
  /** เวอร์ชันของแถวตอนที่หน้านี้ถูก render — ส่งกลับไปให้ updateSale เทียบกันแก้ทับ */
  updated_at: string
}

const SELECT_CLASS =
  "h-12 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

export function EditSaleButton({
  sale,
  therapists,
  services,
  promotions,
  balance,
  currentTherapistName,
  payments,
  due,
  canDeletePayments,
  saleEditable,
}: {
  sale: EditableSale
  therapists: Therapist[]
  services: Service[]
  promotions: Promotion[]
  /** ยอดเครดิตของลูกค้าเจ้าของรายการนี้ · null = ไม่ใช่สมาชิก/ไม่มีลูกค้า */
  balance: MemberBalance | null
  /** ชื่อหมอของรายการนี้ เผื่อหมอลาออกไปแล้วและไม่อยู่ในรายชื่อที่ใช้งานอยู่ */
  currentTherapistName: string | null
  /** บรรทัดชำระของบิลนี้ (bill_payments) — ว่าง = บิลไม่ได้ track (เก่า/Gowabi/KOL/เครดิตเต็มบิล) */
  payments: BillPaymentLine[]
  /** ค้างรับของบิลนี้ (v_bill_due) — บวก = ค้างรับ · ลบ = เก็บเกิน · 0 = ครบ */
  due: number
  /** ลบบรรทัดชำระได้เฉพาะ role หัวหน้า (admin/manager) — server เช็คซ้ำอยู่แล้วแต่ซ่อนปุ่มให้ */
  canDeletePayments: boolean
  /** แก้ตัวบิลได้ไหม — false = เดือนก่อน เปิดกล่องได้แต่แก้ได้แค่ช่องทางชำระเงิน */
  saleEditable: boolean
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        aria-label={`แก้ไขรายการ ${sale.service_name ?? ""} ${formatBaht(sale.net_amount)} บาท`}
      >
        <Pencil className="size-4 text-slate-600" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{saleEditable ? "แก้ไขรายการขาย" : "แก้ช่องทางชำระเงิน"}</DialogTitle>
            <DialogDescription>
              {sale.receipt_no ?? "ไม่มีเลขใบเสร็จ"}
              {sale.sale_time && ` · ${sale.sale_time.slice(0, 5)}`}
              {saleEditable
                ? " — วันที่ เวลา และเลขใบเสร็จแก้ไม่ได้"
                : " — บิลเดือนก่อน แก้ได้เฉพาะช่องทางชำระเงิน"}
            </DialogDescription>
          </DialogHeader>
          {/* key = ปิดแล้วเปิดใหม่ให้ค่าในฟอร์มกลับไปตรงกับข้อมูลที่แสดงอยู่เสมอ */}
          {open && (
            <EditSaleForm
              key={sale.id}
              sale={sale}
              therapists={therapists}
              services={services}
              promotions={promotions}
              balance={balance}
              currentTherapistName={currentTherapistName}
              payments={payments}
              due={due}
              canDeletePayments={canDeletePayments}
              saleEditable={saleEditable}
              onDone={() => setOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function EditSaleForm({
  sale,
  therapists,
  services,
  promotions,
  balance,
  currentTherapistName,
  payments,
  due,
  canDeletePayments,
  saleEditable,
  onDone,
}: {
  sale: EditableSale
  therapists: Therapist[]
  services: Service[]
  promotions: Promotion[]
  balance: MemberBalance | null
  currentTherapistName: string | null
  payments: BillPaymentLine[]
  due: number
  canDeletePayments: boolean
  /** แก้ตัวบิลได้ไหม — false = เดือนก่อน เปิดกล่องได้แต่แก้ได้แค่ช่องทางชำระเงิน */
  saleEditable: boolean
  onDone: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  // กุญแจบิลของบรรทัดชำระ (ดู migration 20260801100000_bill_payments.sql): บิลชุดใช้ bill_id · บิลเดี่ยวใช้ id ตัวเอง
  const billKey = sale.bill_id ?? sale.id

  const [therapistId, setTherapistId] = useState(sale.therapist_id ?? "")
  const [serviceId, setServiceId] = useState(sale.service_id ?? "")
  const [paymentMethod, setPaymentMethod] = useState(sale.payment_method)
  const [discount, setDiscount] = useState(
    sale.discount > 0 ? String(sale.discount) : ""
  )
  const [gowabiNet, setGowabiNet] = useState(
    sale.payment_method === GOWABI_METHOD ? String(sale.net_amount) : ""
  )
  const [isRequest, setIsRequest] = useState(sale.is_request)
  // ใบเครดิตรายใบ + โควตาที่บิลนี้ตัดไว้ — คิดเพดาน/พรีวิวแบบเดียวกับ updateSale ฝั่ง server
  const [buckets, setBuckets] = useState<TopupBucket[] | null>(null)
  const [saleAlloc, setSaleAlloc] = useState<{ topupId: string; amount: number }[]>([])
  const [privateRoom, setPrivateRoom] = useState(sale.room_fee > 0)
  const [customerId, setCustomerId] = useState(sale.customer_id ?? "")
  const [customerName, setCustomerName] = useState(sale.customer_name ?? "")
  const [customerPhone, setCustomerPhone] = useState(sale.customer_phone ?? "")
  const [couponPromo, setCouponPromo] = useState(sale.coupon_promo ?? "")
  // โปรฯ เดิมอาจถูกปิดไปแล้วหรือเป็นรหัส Gowabi — ถ้าไม่มีใน dropdown ให้เริ่มที่ช่องพิมพ์
  const [customPromo, setCustomPromo] = useState(
    sale.payment_method !== GOWABI_METHOD &&
      !!sale.coupon_promo &&
      !promotions.some((p) => p.name === sale.coupon_promo)
  )
  // แบ่งชำระด้วยเครดิตสมาชิก (ช่องทางเงินจริง + ตัดเครดิตบางส่วน) — prefill ด้วยของเดิมที่บิลนี้ตัดไปแล้ว
  const [creditUse, setCreditUse] = useState(String(sale.credit_used ?? 0))

  const isGowabi = paymentMethod === GOWABI_METHOD
  const isKol = paymentMethod === "KOL"
  const isMemberCredit = paymentMethod === MEMBER_CREDIT_METHOD

  useEffect(() => {
    let cancelled = false
    if (!customerId) {
      setBuckets([])
      return
    }
    getCreditBuckets(customerId).then((list) => {
      if (!cancelled) setBuckets(list)
    })
    return () => {
      cancelled = true
    }
  }, [customerId])
  useEffect(() => {
    let cancelled = false
    getSaleAllocations(sale.id).then((rows) => {
      if (!cancelled) setSaleAlloc(rows)
    })
    return () => {
      cancelled = true
    }
  }, [sale.id])

  // โชว์ช่องกรอกเมื่อบิลนี้เคยตัดเครดิตอยู่แล้ว (ให้แก้/ล้างได้เสมอ) หรือกำลังผูกลูกค้าอยู่ตอนนี้
  // + ช่องทางเป็นเงินจริง — Member Credit ตัดเต็มบิลอยู่แล้ว ส่วน Gowabi/KOL server ปฏิเสธถ้ามีเครดิตปนมา
  const showCreditInput =
    !isMemberCredit && !isGowabi && !isKol && (sale.credit_used > 0 || Boolean(customerId))

  // ค่าที่ส่งจริงเป็น 0 เสมอตอนซ่อนช่อง — กันเลขเดิมที่พิมพ์ไว้ค้างส่งไปตอนสลับไปช่องทางที่ใช้เครดิตไม่ได้
  const creditRequestedValue = showCreditInput ? Math.max(0, Number(creditUse) || 0) : 0

  // เครดิตแบ่งจ่ายกำลังใช้อยู่จริง (ช่องทางเงินจริง + กรอกไว้ > 0) — ห้ามคลิกสลับไป MC/Gowabi/KOL
  // ตรงๆ เพราะจะทำให้ credit_requested กลายเป็น 0 ทันทีจากการคลิกช่องทางเฉยๆ (คืนเครดิตแบบไม่ตั้งใจ)
  // ต้องพิมพ์ลดเครดิตลงเป็น 0 เองก่อนถึงจะสลับช่องทางได้ — เข้มเท่า pos-form.tsx (partialCreditActive)
  const partialCreditActive = showCreditInput && creditRequestedValue > 0

  // หมอที่ลาออกแล้วยังต้องเห็นชื่อในฟอร์ม ไม่งั้นดูเหมือนรายการนี้ไม่มีหมอ
  const pickableTherapists = useMemo(() => {
    if (!sale.therapist_id) return therapists
    if (therapists.some((t) => t.id === sale.therapist_id)) return therapists
    return [
      ...therapists,
      { id: sale.therapist_id, name: currentTherapistName ?? "หมอที่ลาออกแล้ว" },
    ]
  }, [therapists, sale.therapist_id, currentTherapistName])

  const service = useMemo(
    () => services.find((s) => s.id === serviceId),
    [services, serviceId]
  )

  /** เลือกโปรฯ แล้วส่วนลดต้องเด้งเอง — กติกาเดียวกับหน้าเก็บเงิน (pos-form.tsx)
   *  เดิมกล่องนี้เปลี่ยนแค่ชื่อโปร พนักงานต้องคำนวณมือ (เคสจริงคุณตี๋ 13/10/2569:
   *  ลด 15% ของ 690 กรอกมือเป็น 103 ทั้งที่ค่าจริงคือ 103.50) */
  function applyPromoDiscount(promoName: string, svcId: string) {
    const svc = services.find((s) => s.id === svcId)
    const promo = promotions.find((p) => p.name === promoName)
    if (!svc || !promo) return
    // โปรที่ห้ามใช้คู่กับเครดิตสมาชิก — บอกตั้งแต่ตอนเลือก ไม่เติมส่วนลดให้
    const blocked = creditPromoBlockError({
      blocksMemberCredit: promo.blocks_member_credit,
      promoName: promo.name,
      creditUsed: creditRequestedValue,
      isMemberCredit,
    })
    if (blocked) {
      toast.error(blocked)
      return
    }
    if (promoKey(promo.name) === HAPPY_HOUR_KEY) {
      const hh = happyHourDiscountBaht(svc, services)
      if (hh != null) {
        toast.info(`Happy Hour: จ่ายราคา 60 นาที (ลด ${hh} ฿) · ใช้ จ–ศ ก่อน 12:00`)
        setDiscount(String(hh))
      } else {
        toast.warning(
          "เมนูนี้ไม่เข้าเงื่อนไข Happy Hour — ต้องเป็นเมนูนวด 90 นาที (ทรีตเมนต์/คอบ่าไหล่ไม่ร่วม)"
        )
      }
      return
    }
    if (promo.discount_pct) setDiscount(String(promoDiscountBaht(svc.price, promo.discount_pct)))
  }

  // เมนูที่ปิดไปแล้วไม่อยู่ใน list — ต้องใส่กลับเข้าไปไม่งั้น pre-fill จะว่าง
  const pickableServices = useMemo<ComboboxService[]>(() => {
    if (!sale.service_id || services.some((s) => s.id === sale.service_id)) {
      return services
    }
    return [
      {
        id: sale.service_id,
        name: `${sale.service_name ?? "เมนูเดิม"} (เมนูที่ปิดแล้ว)`,
      },
      ...services,
    ]
  }, [services, sale.service_id, sale.service_name])

  const potRatio =
    balance && balance.credit_granted > 0
      ? balance.cash_paid / balance.credit_granted
      : 1
  // โควตาเดิมคืนได้เฉพาะลูกค้าคนเดิม (กติกาเดียวกับ updateSale)
  const sameCustomer = customerId === sale.customer_id
  const alreadyMap = useMemo(() => {
    const m = new Map<string, number>()
    if (sameCustomer) {
      for (const a of saleAlloc) m.set(a.topupId, round2((m.get(a.topupId) ?? 0) + a.amount))
    }
    return m
  }, [saleAlloc, sameCustomer])
  const alreadyTotal = [...alreadyMap.values()].reduce((a, b) => a + b, 0)
  // เพดานที่ server จะยอมรับจริง = ใบที่ใช้ได้ ณ วันบิล + โควตาที่บิลนี้ตัดไว้
  // (เดิมโชว์ยอดรวมกระปุกที่รวมใบแช่แข็ง — พนักงานพิมพ์ตามแล้วถูกปฏิเสธตอนบันทึก)
  const creditEditCap =
    buckets === null
      ? null
      : round2(usableCreditOn(buckets, sale.sale_date) + alreadyTotal)

  // เครดิตแช่แข็ง ณ วันของบิลใบนี้ (ไม่ใช่วันนี้) — ตัดสินด้วยตัวเดียวกับด่านฝั่ง server ใน updateSale
  // ถ้าไม่บอกตรงนี้ กล่องแก้ไขจะโชว์ "แก้เป็นได้สูงสุด X ฿" เขียวสนิทแล้วปล่อยให้พนักงานพิมพ์เลข
  // ไปโดนปฏิเสธตอนกดบันทึกโดยไม่มีอะไรเตือนมาก่อนเลย (จอเดียวในระบบที่ยังไม่บอกสถานะแช่แข็ง)
  const creditFrozen =
    !!balance && isCreditFrozen(balance.credit_balance, isCreditExpiredOn(balance.next_expiry, sale.sale_date))
  const frozenNotice = balance
    ? `เครดิตหมดอายุแล้ว (${balance.next_expiry ?? "ไม่เคยเติมเงิน"}) — ยอด ${formatBaht(balance.credit_balance)} ฿ ยังอยู่ครบแต่ใช้ไม่ได้ ` +
      `แก้ให้ตัดเพิ่มจาก ${formatBaht(sale.credit_used)} ฿ ไม่ได้จนกว่าลูกค้าจะเติมแพ็กเกจใหม่ (ตัดเท่าเดิมหรือน้อยลงยังทำได้)`
    : ""

  // ratio ถ่วงน้ำหนักตามใบที่ "จะ" ถูกตัดจริง — จำลองแผนแบ่งเดียวกับ updateSale
  // (ใบยังโหลดไม่เสร็จ → ใช้ ratio เหมารวมเดิมชั่วคราว โหลดเสร็จแล้วเลขตรง server เป๊ะ)
  const wantedCredit = isMemberCredit
    ? Math.max(
        0,
        (service?.price ?? 0) -
          Math.max(0, Number(discount) || 0) +
          (privateRoom ? PRIVATE_ROOM_FEE : 0)
      )
    : creditRequestedValue
  const weightedPreviewRatio = useMemo(() => {
    if (wantedCredit <= 0) return null
    if (buckets === null) return potRatio
    const plan = planCreditSplit({
      buckets,
      amount: wantedCredit,
      onDate: sale.sale_date,
      already: alreadyMap,
    })
    return plan.ok ? weightedRecognizeRatio(plan.parts, buckets) : potRatio
  }, [wantedCredit, buckets, sale.sale_date, alreadyMap, potRatio])
  const displayRatio = weightedPreviewRatio ?? potRatio

  // พรีวิวใช้ฟังก์ชันเดียวกับที่ server ใช้ตอนบันทึก ตัวเลขจึงไม่มีทางขัดกัน
  const preview = useMemo(
    () =>
      computeSaleAmounts({
        priceNormal: service?.price ?? 0,
        discount: Math.max(0, Number(discount) || 0),
        paymentMethod,
        gowabiNet: isGowabi ? Math.max(0, Number(gowabiNet) || 0) : null,
        isRequest,
        requestFee: REQUEST_FEE,
        roomFee: privateRoom ? PRIVATE_ROOM_FEE : 0,
        serviceCommission: service?.commission ?? 0,
        memberRatio: weightedPreviewRatio,
        creditRequested: creditRequestedValue,
      }),
    [
      service,
      discount,
      paymentMethod,
      gowabiNet,
      isGowabi,
      isRequest,
      privateRoom,
      weightedPreviewRatio,
      creditRequestedValue,
    ]
  )

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)

    // เครดิตสมาชิก + Happy Hour = ลดซ้อน เจ้าของร้านสั่งห้าม 15/12/2569 (ด่านจริงอยู่ที่ updateSale)
    const promoBlock = creditPromoBlockError({
      blocksMemberCredit: promotions.find((p) => p.name === couponPromo)?.blocks_member_credit,
      promoName: couponPromo,
      creditUsed: creditRequestedValue,
      isMemberCredit,
    })
    if (promoBlock) {
      toast.error(promoBlock)
      return
    }

    // ลดราคาบิลที่รับเงินไปแล้ว → เงินที่รับไว้ไม่ลดตามเอง (ระบบไม่รู้ว่าลูกค้าโอนมาเท่าไหร่จริง)
    // ต้องเตือนก่อนบันทึก ไม่งั้นบิลค้างเกินรับเงียบ ๆ แบบ 4 ใบเดือน ต.ค. 2569 ที่ไม่มีใครรู้
    if (payments.length > 0) {
      const cashBefore = sale.net_amount - (sale.credit_used ?? 0)
      const cashAfter = preview.netAmount - preview.creditUsed
      const dueAfter = Math.round((due + cashAfter - cashBefore) * 100) / 100
      if (dueAfter < -0.005 && dueAfter < due - 0.005) {
        const ok = window.confirm(
          `บิลนี้รับเงินไปแล้ว — แก้แล้วจะ "เกินรับ ${formatBaht(Math.abs(dueAfter))} ฿"\n\n` +
            `หลังบันทึกต้องจัดการเงินส่วนเกินด้วย:\n` +
            `• คีย์ยอดผิด / โอนคืนลูกค้าแล้ว → ผู้จัดการกด "แก้ยอด" ที่บรรทัดรับเงิน\n` +
            `• ลูกค้าเก็บไว้ใช้ครั้งหน้า → กด "เก็บเป็นเครดิต" ที่ป้ายส้ม\n\nบันทึกต่อไหม?`
        )
        if (!ok) return
      }
    }

    startTransition(async () => {
      const result = await updateSale(sale.id, formData)
      if (result.ok) {
        toast.success("แก้ไขแล้ว")
        // แก้บิลแล้วแต้มลูกค้าติดลบ (แลกแต้มไปก่อนแล้ว) — บอกพนักงานให้รู้ตัว
        if (result.warning) toast.warning(result.warning)
        onDone()
        router.refresh()
      } else {
        toast.error(result.error)
        // บันทึกไม่ผ่าน — ดึงข้อมูลใหม่ให้หน้าข้างหลัง เผื่อสาเหตุคือมีคนแก้ไปก่อน
        // ปิดแล้วเปิดกล่องใหม่จะได้ค่าล่าสุดพร้อม updated_at ตัวใหม่ กดบันทึกซ้ำจึงผ่านได้
        router.refresh()
      }
    })
  }

  const uid = (name: string) => `${name}-${sale.id}`

  // โหมดจำกัดสิทธิ์ (บิลเดือนก่อน): ไม่เรนเดอร์ฟอร์มเลย ตัดโอกาสส่งค่าที่ server จะปฏิเสธอยู่แล้ว
  // การซ่อนทีละช่องเสี่ยงหลุด — ไม่เรนเดอร์ทั้งฟอร์มคือวิธีเดียวที่พิสูจน์ได้ว่าไม่มีทางส่ง
  if (!saleEditable) {
    return (
      <div className="space-y-3">
        <BillPaymentLinesBox
          billKey={billKey}
          payments={payments}
          due={due}
          canDeletePayments={canDeletePayments}
        />
        <p className="text-xs text-slate-500">
          บิลของเดือนก่อนแก้ยอดเงิน หมอ หรือเมนูไม่ได้ — แก้ได้เฉพาะช่องทางชำระเงินเท่านั้น
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* เวอร์ชันของแถวตอนเปิดฟอร์ม — updateSale เอาไปเทียบว่ามีคนแก้แซงไปหรือยัง */}
      <input type="hidden" name="updated_at" value={sale.updated_at} />

      {/* หมอนวด */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">หมอนวด</legend>
        <input type="hidden" name="therapist_id" value={therapistId} />
        <div className="grid grid-cols-3 gap-2">
          {pickableTherapists.map((t) => (
            <Button
              key={t.id}
              type="button"
              variant={therapistId === t.id ? "default" : "outline"}
              className="h-11 text-xs sm:text-sm"
              onClick={() => setTherapistId(t.id)}
              aria-pressed={therapistId === t.id}
            >
              {t.name}
            </Button>
          ))}
        </div>
      </fieldset>

      {/* เมนูบริการ */}
      <div className="space-y-2">
        <Label htmlFor={uid("service_id")}>เมนูบริการ</Label>
        <ServiceCombobox
          id={uid("service_id")}
          name="service_id"
          services={pickableServices}
          value={serviceId}
          onChange={(id) => {
            setServiceId(id)
            // เปลี่ยนเมนูแล้วส่วนลดโปรฯ ต้องคิดใหม่จากราคาเมนูใหม่ — เหมือนหน้าเก็บเงิน
            applyPromoDiscount(couponPromo, id)
          }}
        />
        {service && (
          <p className="text-sm text-slate-600">
            ราคาปกติ {formatBaht(service.price)} บาท · ค่ามือหมอ{" "}
            {formatBaht(service.commission)} บาท
          </p>
        )}
      </div>

      {/* ลูกค้า */}
      <CustomerPicker
        customerId={customerId}
        customerName={customerName}
        customerPhone={customerPhone}
        onPick={(c) => {
          setCustomerId(c.id)
          setCustomerName(c.name)
          setCustomerPhone(c.phone ?? "")
        }}
        onNameChange={(name) => {
          setCustomerName(name)
          setCustomerId("")
        }}
        onPhoneChange={setCustomerPhone}
        // updateSale เทียบวันหมดอายุกับ sale_date เดิมของบิล ป้ายเครดิตจึงต้องใช้วันเดียวกัน
        billDate={sale.sale_date}
        requireMember={isMemberCredit}
      />

      {/* ที่นั่งในบิล — ทางแก้เมื่อคู่/กลุ่มถูกคีย์เป็นลูกค้าคนเดียว (จำนวนหัวคนของวันจะขาด)
          แก้ตรงนี้ไม่ขยับเงินแม้บาทเดียว เงินยังผูกลูกค้าคนเดิมตามเดิม */}
      <div className="space-y-1">
        <Label htmlFor={`guest_seat-${sale.id}`}>ใครมานวด</Label>
        <select
          id={`guest_seat-${sale.id}`}
          name="guest_seat"
          className={SELECT_CLASS}
          defaultValue={normalizeSeat(sale.guest_seat)}
          disabled={!saleEditable}
        >
          <option value={OWNER_SEAT}>เจ้าของบิล (คนที่ชื่ออยู่ด้านบน)</option>
          {seatOptions(sale.guest_seat)
            .filter((n) => n > OWNER_SEAT)
            .map((n) => (
              <option key={n} value={n}>
                คนที่ {n} ที่มาด้วยกัน (ไม่ต้องมีชื่อ)
              </option>
            ))}
        </select>
      </div>

      {/* ช่องทางชำระเงิน */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">ช่องทางชำระเงิน</legend>
        <input type="hidden" name="payment_method" value={paymentMethod} />
        <div className="grid grid-cols-3 gap-2">
          {PAYMENT_METHODS.map((m) => (
            <Button
              key={m}
              type="button"
              variant={paymentMethod === m ? "default" : "outline"}
              className="h-11 text-xs sm:text-sm"
              // เครดิตแบ่งจ่ายค้างอยู่ (กรอก > 0) — ห้ามสลับไปช่องทางที่ตัดเครดิตซ้ำ (MC) หรือรับเงิน
              // ไม่ตรงจากลูกค้า (Gowabi/KOL) จนกว่าจะพิมพ์ลดเครดิตลงเป็น 0 เอง
              // บิลที่มีบรรทัดแบ่งจ่ายแล้ว: ช่องทางจริงอยู่ที่บรรทัดชำระ (bill_payments) ไม่ใช่ปุ่มแถบนี้
              // ปุ่มแถบนี้มีค่าเดียว แทนภาพบิลแบ่งจ่ายหลายช่องทางไม่ได้ จึงล็อกทั้งแถบไว้กัน payment_method
              // เพี้ยนออกจากบรรทัด (ด่าน tracked_bill_method_mismatch เฝ้าอยู่) — จะเปลี่ยนช่องทางให้กดปุ่ม
              // "แก้ช่องทาง" ที่บรรทัดชำระแต่ละบรรทัดแทน
              disabled={
                payments.length > 0 ||
                (partialCreditActive &&
                  (m === MEMBER_CREDIT_METHOD || m === GOWABI_METHOD || m === "KOL"))
              }
              onClick={() => {
                // ช่องเดียวกันใช้เก็บทั้งรหัส Gowabi และชื่อโปรฯ — สลับประเภทต้องล้าง
                if ((m === GOWABI_METHOD) !== isGowabi) {
                  setCouponPromo("")
                  setCustomPromo(false)
                }
                setPaymentMethod(m)
              }}
              aria-pressed={paymentMethod === m}
            >
              {m}
            </Button>
          ))}
        </div>
      </fieldset>

      {/* เครดิตสมาชิกแบบแบ่งชำระ — ช่องทางเงินจริง + ตัดเครดิตบางส่วน (ไม่ใช่ MC/Gowabi/KOL)
          hidden input ส่งค่าจริงเสมอ ส่วนช่องกรอกที่เห็นโชว์เฉพาะตอนที่ยังใช้ได้ */}
      <input type="hidden" name="credit_requested" value={creditRequestedValue} />
      {showCreditInput && (
        <div className="space-y-2">
          <Label htmlFor={uid("credit_use")}>ใช้เครดิตสมาชิก (บาท)</Label>
          <Input
            id={uid("credit_use")}
            type="number"
            inputMode="numeric"
            min={0}
            className="h-12"
            value={creditUse}
            onChange={(e) => setCreditUse(e.target.value)}
            placeholder="0"
          />
          {customerId === sale.customer_id && creditEditCap !== null && (
            <p className="text-xs text-slate-500">
              แก้ยอดเครดิตได้สูงสุด {formatBaht(creditEditCap)} ฿
              (ใบที่ใช้ได้ ณ วันบิล + ที่รายการนี้ตัดไว้แล้ว)
            </p>
          )}
          {customerId === sale.customer_id && creditFrozen && (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              ❄️ {frozenNotice}
            </p>
          )}
          {/* เปลี่ยนลูกค้าแล้วแต่บิลนี้เคยตัดเครดิตของคนเก่าไว้ — เตือนแบบเดียวกับสาขา Member Credit
              ข้างล่าง เพราะพฤติกรรม server เหมือนกันทุกประการ: คืนให้คนเก่า ตัดใหม่จากคนใหม่ */}
          {sale.credit_used > 0 && customerId !== sale.customer_id && (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              เปลี่ยนลูกค้าแล้ว — เครดิต {formatBaht(creditRequestedValue)} บาทจะถูกตัดจากลูกค้าคนใหม่
              และคืนให้ลูกค้าคนเก่า ตรวจสอบก่อนบันทึก
            </p>
          )}
        </div>
      )}

      {/* คูปอง/โปรโมชั่น + ส่วนลด */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={uid("coupon_promo")}>
            {isGowabi ? "รหัส Gowabi" : "คูปอง / โปรโมชั่น"}
          </Label>
          {isGowabi || customPromo ? (
            <Input
              id={uid("coupon_promo")}
              name="coupon_promo"
              className="h-12"
              value={couponPromo}
              onChange={(e) => setCouponPromo(e.target.value)}
              placeholder={isGowabi ? "เช่น Gowabi 517620293" : "พิมพ์ชื่อโปรฯ"}
            />
          ) : (
            <select
              id={uid("coupon_promo")}
              name="coupon_promo"
              value={couponPromo}
              onChange={(e) => {
                if (e.target.value === "__custom__") {
                  setCustomPromo(true)
                  setCouponPromo("")
                  return
                }
                setCouponPromo(e.target.value)
                applyPromoDiscount(e.target.value, serviceId)
              }}
              className={SELECT_CLASS}
            >
              <option value="">— ไม่มี —</option>
              {promotions.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
              <option value="__custom__">อื่นๆ (พิมพ์เอง)</option>
            </select>
          )}
        </div>

        {isGowabi ? (
          <div className="space-y-2">
            <Label htmlFor={uid("net_amount")}>ยอดที่ Gowabi จ่ายจริง (฿)</Label>
            <Input
              id={uid("net_amount")}
              name="net_amount"
              type="number"
              inputMode="numeric"
              min={0}
              className="h-12"
              value={gowabiNet}
              onChange={(e) => setGowabiNet(e.target.value)}
              placeholder={service ? String(service.price) : "0"}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor={uid("discount")}>ส่วนลด (฿)</Label>
            <Input
              id={uid("discount")}
              name="discount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className="h-12"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="0"
            />
          </div>
        )}
      </div>

      {/* หมายเหตุ — ฟอร์มนี้ส่งทุกช่องตอนบันทึก ต้องมีช่องนี้ไม่งั้นการแก้จะลบหมายเหตุเดิมทิ้ง */}
      <div className="space-y-2">
        <Label htmlFor={uid("notes")}>
          หมายเหตุ <span className="font-normal text-slate-500">(ไม่บังคับ)</span>
        </Label>
        <Input
          id={uid("notes")}
          name="notes"
          className="h-12"
          defaultValue={sale.notes ?? ""}
          placeholder="เช่น Happy Hour"
        />
      </div>

      {/* รีเควส */}
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <Checkbox
          id={uid("is_request")}
          name="is_request"
          checked={isRequest}
          onCheckedChange={(v) => setIsRequest(v === true)}
        />
        <Label htmlFor={uid("is_request")} className="flex-1 cursor-pointer">
          ลูกค้ารีเควสหมอ{" "}
          <span className="font-normal text-slate-500">(หมอได้ +{REQUEST_FEE} ฿ — ร้านจ่าย)</span>
        </Label>
        {isRequest && (
          <>
            <input type="hidden" name="request_fee" value={REQUEST_FEE} />
            <span className="text-sm text-slate-500">หมอ +{REQUEST_FEE} ฿</span>
          </>
        )}
      </div>

      {/* ห้องสปาส่วนตัว — ลูกค้าจ่ายเพิ่ม บวกเข้ายอดบิล (ราคาล็อกฝั่ง server) */}
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <Checkbox
          id={uid("private_room")}
          name="private_room"
          checked={privateRoom}
          onCheckedChange={(v) => setPrivateRoom(v === true)}
        />
        <Label htmlFor={uid("private_room")} className="flex-1 cursor-pointer">
          ห้องสปาส่วนตัว{" "}
          <span className="font-normal text-slate-500">(+{PRIVATE_ROOM_FEE} ฿)</span>
        </Label>
        {privateRoom && (
          <span className="font-semibold text-emerald-700">+{PRIVATE_ROOM_FEE} ฿</span>
        )}
      </div>

      {/* เครดิตสมาชิก — เพดานที่แก้ได้คือคงเหลือ + ที่รายการนี้เคยตัดไป
          ตัวเลขชุดนี้เป็นของลูกค้าเจ้าของรายการเดิมเท่านั้น ถ้าเปลี่ยนลูกค้าแล้วยังโชว์อยู่
          เพดานจะสูงเกินจริง เพราะ updateSale คืนเครดิตให้เฉพาะตอนที่ยังเป็นคนเดิม */}
      {isMemberCredit &&
        (customerId === sale.customer_id && balance ? (
          <div
            className={cn(
              "rounded-md border p-3 text-xs",
              creditFrozen
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50"
            )}
          >
            <p>
              เครดิตคงเหลือตอนนี้ <strong>{formatBaht(balance.credit_balance)} ฿</strong> ·
              รายการนี้ตัดไป <strong>{formatBaht(sale.credit_used)} ฿</strong>
            </p>
            {/* เครดิตแช่แข็ง: เพดานจริงคือ "เท่าที่บิลนี้เคยตัด" ไม่ใช่ยอดคงเหลือ + ที่เคยตัด
                โชว์เลขเขียวสูงกว่านั้นคือชวนพนักงานพิมพ์เลขที่ server จะปฏิเสธ */}
            {creditFrozen ? (
              <p className="font-medium">❄️ {frozenNotice}</p>
            ) : (
              <p className="font-medium text-emerald-900">
                แก้เป็นได้สูงสุด {formatBaht(creditEditCap ?? balance.credit_balance + sale.credit_used)} ฿
              </p>
            )}
            {displayRatio < 1 && (
              <p className="mt-1 text-amber-700">
                สัดส่วนรับรู้รายได้ตอนนี้คือ {Math.round(displayRatio * 100)}% —
                ถ้าลูกค้าเติมเงินหลังวันที่ขาย ตัวเลขรายได้รับรู้ของรายการนี้จะเปลี่ยนหลังกดบันทึก
                (ตอนนี้ {formatBaht(sale.revenue_recognize)} ฿)
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            เปลี่ยนลูกค้าแล้ว — เครดิตของรายการเดิมจะถูกคืนให้ลูกค้าคนเก่า
            และตัดใหม่จากเครดิตของลูกค้าคนใหม่ ระบบจะตรวจให้ตอนกดบันทึก
            ถ้าเครดิตไม่พอจะแจ้งเตือน
          </div>
        ))}

      {/* สรุปยอด — คิดด้วย computeSaleAmounts ตัวเดียวกับฝั่ง server */}
      <Card className="border-emerald-200 bg-emerald-50">
        <CardContent className="flex items-baseline justify-between py-3">
          <span className="font-medium">ยอดสุทธิ</span>
          <span className="text-2xl font-bold text-emerald-800">
            {formatBaht(preview.netAmount)}{" "}
            <span className="text-base font-normal">บาท</span>
          </span>
        </CardContent>
      </Card>

      {/* บรรทัดชำระของบิล (bill_payments) — เฉพาะบิลที่ track (บิลเก่า/Gowabi/KOL/เครดิตเต็มบิล ไม่มีบรรทัดให้แสดง) */}
      <BillPaymentLinesBox
        billKey={billKey}
        payments={payments}
        due={due}
        canDeletePayments={canDeletePayments}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          ยกเลิก
        </Button>
        <Button
          type="submit"
          disabled={pending || !therapistId || !serviceId || !paymentMethod}
        >
          {pending ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** กล่องบรรทัดชำระของบิล — แยกออกมาใช้ซ้ำได้ทั้งฟอร์มปกติและโหมดจำกัดสิทธิ์ (แก้เฉพาะช่องทาง) */
function BillPaymentLinesBox({
  billKey,
  payments,
  due,
  canDeletePayments,
}: {
  billKey: string
  payments: BillPaymentLine[]
  due: number
  canDeletePayments: boolean
}) {
  const router = useRouter()
  // แยก transition จากปุ่มบันทึกหลัก — ลบบรรทัดชำระไม่ควรทำให้ปุ่ม "บันทึกการแก้ไข" ค้างคำว่ากำลังบันทึก
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null)
  const [paymentPending, startPaymentTransition] = useTransition()
  // แผงเลือกช่องทางกางทีละบรรทัด — เก็บ id เดียว การกางบรรทัดใหม่จึงปิดบรรทัดเก่าเอง
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null)
  // แผงแก้ยอดเงิน (เฉพาะหัวหน้า) — แยกจากแผงช่องทาง กางได้ทีละบรรทัดเหมือนกัน
  const [amountEditId, setAmountEditId] = useState<string | null>(null)
  const [amountValue, setAmountValue] = useState("")
  const [amountReason, setAmountReason] = useState<PaymentAmountEditReason | null>(null)

  function openAmountEdit(p: BillPaymentLine) {
    if (amountEditId === p.id) {
      setAmountEditId(null)
      return
    }
    setEditingPaymentId(null)
    setAmountEditId(p.id)
    // เกินรับอยู่ → เสนอยอดที่ทำให้บิลรับพอดี (ตัดส่วนเกินออกจากบรรทัดนี้) · ไม่งั้นเริ่มจากยอดเดิม
    setAmountValue(String(due < -0.001 ? Math.max(0, p.amount + due) : p.amount))
    setAmountReason(null)
  }

  function handleChangeAmount(p: BillPaymentLine) {
    if (!amountReason) return
    const value = Number(amountValue)
    startPaymentTransition(async () => {
      const r = await updateBillPaymentAmount(p.id, value, amountReason)
      if (r.ok) {
        toast.success(`แก้ยอดเป็น ${formatBaht(value)} ฿ แล้ว — วันรับเงินยังเป็น ${p.received_date}`)
        setAmountEditId(null)
        router.refresh()
      } else {
        toast.error(r.error)
      }
    })
  }

  function handleDeletePayment(p: BillPaymentLine) {
    if (!window.confirm(`ลบบรรทัดชำระ ${p.method} ${formatBaht(p.amount)} ฿?`)) return
    setDeletingPaymentId(p.id)
    startPaymentTransition(async () => {
      const r = await deleteBillPayment(p.id)
      setDeletingPaymentId(null)
      if (r.ok) {
        toast.success("ลบบรรทัดชำระแล้ว")
        router.refresh()
      } else {
        toast.error(r.error ?? "ลบไม่สำเร็จ")
      }
    })
  }

  function handleChangePaymentMethod(p: BillPaymentLine, method: string) {
    // เลือกช่องทางเดิมซ้ำ = ปิดแผงเฉย ๆ ไม่ต้องยิง action ให้เปลืองรอบ
    if (method === p.method) {
      setEditingPaymentId(null)
      return
    }
    startPaymentTransition(async () => {
      const r = await updateBillPaymentMethod(p.id, method)
      if (r.ok) {
        toast.success(`เปลี่ยนช่องทางเป็น ${method} แล้ว`)
        setEditingPaymentId(null)
        router.refresh()
      } else {
        // ล้มเหลวให้เปิดแผงค้างไว้ พนักงานจะได้เห็นว่ายังไม่สำเร็จและลองใหม่ได้ทันที
        toast.error(r.error)
      }
    })
  }

  if (payments.length === 0 && due === 0) return null

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">บรรทัดชำระของบิล</p>
        {due > 0.001 ? (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
            ค้างรับ {formatBaht(due)} ฿
          </span>
        ) : due < -0.001 ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
            เกินรับ {formatBaht(Math.abs(due))} ฿
          </span>
        ) : (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
            รับครบแล้ว
          </span>
        )}
      </div>
      {payments.length > 0 && (
        <ul className="space-y-1">
          {payments.map((p, idx) => (
            <li key={p.id} className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600">
                  แบ่งจ่ายครั้งที่ {idx + 1} ({p.method}) · {formatBaht(p.amount)} ฿ ·{" "}
                  {p.received_date}
                  {p.received_at
                    ? ` (${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(p.received_at))})`
                    : ""}
                </span>
                <span className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-slate-500"
                    disabled={paymentPending}
                    onClick={() => {
                      setAmountEditId(null)
                      setEditingPaymentId(editingPaymentId === p.id ? null : p.id)
                    }}
                  >
                    {editingPaymentId === p.id ? "ปิด" : "แก้ช่องทาง"}
                  </Button>
                  {/* แก้ยอดขยับเงินเข้าจริง — สิทธิ์ระดับเดียวกับลบบรรทัด */}
                  {canDeletePayments && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-slate-500"
                      disabled={paymentPending}
                      onClick={() => openAmountEdit(p)}
                    >
                      {amountEditId === p.id ? "ปิด" : "แก้ยอด"}
                    </Button>
                  )}
                  {canDeletePayments && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600"
                      // บรรทัดนี้มีสองปุ่มใช้ transition เดียวกัน — ปุ่มไหนกำลังทำงานอยู่ต้องล็อกทั้งคู่
                      // กันกดลบซ้อนตอนกำลังเปลี่ยนช่องทาง (หรือกลับกัน) จนยิง action ชนกัน
                      disabled={paymentPending}
                      onClick={() => handleDeletePayment(p)}
                    >
                      {paymentPending && deletingPaymentId === p.id ? "กำลังลบ..." : "ลบ"}
                    </Button>
                  )}
                </span>
              </div>
              {amountEditId === p.id && (
                <div className="space-y-2 border-t pt-2">
                  <p className="text-xs text-slate-500">
                    ใส่ยอดที่เข้าบัญชีร้านจริง วันรับเงินยังเป็น {p.received_date} เหมือนเดิม
                    — ถ้าลูกค้าจ่ายเกินแล้วอยากเก็บไว้ใช้ครั้งหน้า ให้กด &quot;เก็บเป็นเครดิต&quot; แทน
                  </p>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={amountValue}
                    onChange={(e) => setAmountValue(e.target.value)}
                    aria-label="ยอดเงินที่เข้าจริง"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(PAYMENT_AMOUNT_EDIT_REASONS) as PaymentAmountEditReason[]).map(
                      (key) => (
                        <Button
                          key={key}
                          type="button"
                          size="sm"
                          variant={amountReason === key ? "default" : "outline"}
                          className="h-8 text-xs"
                          disabled={paymentPending}
                          onClick={() => setAmountReason(key)}
                        >
                          {PAYMENT_AMOUNT_EDIT_REASONS[key]}
                        </Button>
                      )
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    disabled={
                      paymentPending || !amountReason || !(Number(amountValue) > 0)
                    }
                    onClick={() => handleChangeAmount(p)}
                  >
                    {paymentPending ? "กำลังบันทึก..." : "บันทึกยอดใหม่"}
                  </Button>
                </div>
              )}
              {editingPaymentId === p.id && (
                <div className="flex flex-wrap gap-1.5 border-t pt-1.5">
                  {REAL_MONEY_METHODS.map((m) => (
                    <Button
                      key={m}
                      type="button"
                      size="sm"
                      variant={p.method === m ? "default" : "outline"}
                      disabled={paymentPending}
                      className="h-8 text-xs"
                      onClick={() => handleChangePaymentMethod(p, m)}
                    >
                      {m}
                    </Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {due > 0.001 && (
        <CollectDueDialog billKey={billKey} due={due} onDone={() => router.refresh()} />
      )}
      {payments.length > 0 && due < -0.001 && (
        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          รับเงินเกินยอดบิล {formatBaht(Math.abs(due))} ฿ — เช็กสลิปก่อน: คีย์ยอดผิดหรือโอนคืนลูกค้าแล้ว
          ให้ผู้จัดการกด &quot;แก้ยอด&quot; · ลูกค้าเก็บไว้ใช้ครั้งหน้า กด &quot;เก็บเป็นเครดิต&quot; ที่ป้ายส้มของบิล
        </p>
      )}
      {payments.length > 0 && Math.abs(due) <= 0.001 && (
        <p className="text-xs text-slate-500">
          ชำระเงินครบแล้ว — คีย์ช่องทางผิดกด &quot;แก้ช่องทาง&quot; ที่บรรทัดได้เลย
          ไม่ต้องลบ (ยอดเงินและวันที่รับเงินไม่เปลี่ยน)
        </p>
      )}
    </div>
  )
}
