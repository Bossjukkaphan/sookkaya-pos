"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { checkPointCoupon, createSale, type CouponCheck } from "../sale-actions"
import { CustomerPicker } from "./customer-picker"
import { allocateCredit } from "@/lib/bill"
import { getCreditBuckets } from "../credit-actions"
import {
  planCreditSplit,
  usableCreditOn,
  type SplitPart,
  type TopupBucket,
} from "@/lib/topup-credit"
import { MAX_PAYMENT_LINES, PAYMENT_LINE_METHODS, dueAmount, primaryMethod } from "@/lib/payments"
import {
  GOWABI_METHOD,
  MEMBER_CREDIT_METHOD,
  PAYMENT_METHODS,
  PRIVATE_ROOM_FEE, REQUEST_FEE,
  formatBaht,
} from "@/lib/constants"
import {
  BOOKING_CHANNELS,
  CHANNEL_LABEL,
  CUSTOMER_SOURCES,
  SOURCE_LABEL,
  isBookingChannel,
  isCustomerSource,
  type BookingChannel,
  type CustomerSource,
} from "@/lib/customer-source"
import {
  PAY_DOT,
  PAY_DOT_DEFAULT,
  PAY_SELECTED,
  PAY_SELECTED_DEFAULT,
} from "@/lib/payment-colors"
import { formatThaiDate, nowTimeInShopTz, todayInShopTz } from "@/lib/datetime"
import {
  creditPromoBlockError,
  HAPPY_HOUR_KEY,
  happyHourDiscountBaht,
  promoDiscountBaht,
  promoKey,
} from "@/lib/promo"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Time24Field } from "@/components/time24-field"
import { Card, CardContent } from "@/components/ui/card"
import { ServiceCombobox } from "@/components/service-combobox"
import { busyBedIds, timeToMin } from "@/lib/queue"
import { OWNER_SEAT, seatLabel, seatOptions } from "@/lib/guest-seat"

type Therapist = { id: string; name: string }
type Service = {
  id: string
  name: string
  price: number
  commission: number
  /** ใช้คิดว่าบิลนี้ครองเตียงถึงกี่โมง (server ก็ยึดของเมนูเหมือนกัน) */
  duration_min: number | null
}
type Promotion = {
  id: string
  name: string
  discount_pct: number | null
  /** โปรนี้ใช้ร่วมกับเครดิตสมาชิกไม่ได้ (ธงในตาราง promotions) */
  blocks_member_credit: boolean | null
}
type Bed = { id: string; room: string; name: string }

/** รายการเพิ่มเติมในบิลชุด — ลูกค้า/เวลา/วิธีจ่ายใช้ร่วมกับรายการหลัก */
type ExtraItem = {
  serviceId: string
  therapistId: string
  couponPromo: string
  discount: string
  isRequest: boolean
  privateRoom: boolean
}

const BLANK_EXTRA: ExtraItem = {
  serviceId: "",
  therapistId: "",
  couponPromo: "",
  discount: "",
  isRequest: false,
  privateRoom: false,
}

/** ค่ากรอกล่วงหน้าจากการ์ดคิว — เก็บเงินจากบอร์ดคิวไม่ต้องกรอกซ้ำ */
export type PosInitial = {
  queueEntryId: string
  therapistId: string
  serviceId: string
  customerId: string
  customerName: string
  customerPhone: string
  source: string
  bedId: string
  bookingChannel: string
  notes: string
  /** เวลาเริ่มนวดจริงจากคิว (HH:MM) — บิลมักถูกคีย์หลังนวดเสร็จ เวลากดบันทึกไม่ใช่เวลาใช้บริการ */
  serviceTime: string
  /** วันของการ์ดคิว (queue_date) = วันที่ของบิลใบนี้ ไม่ใช่วันที่กดบันทึก — createSale ใช้ค่านี้
   *  เป็น saleDate และเอาไปเทียบวันหมดอายุเครดิต ฝั่งจอจึงต้องใช้วันเดียวกันเป๊ะ */
  queueDate: string
  /** รีเควสหมอที่ติ๊กไว้ตั้งแต่ตอนจองคิว — ติ๊กให้เลย +40 อัตโนมัติ */
  isRequest: boolean
  /** ห้องสปาส่วนตัวจากคิว — ติ๊กให้เลย +100 (ลูกค้าจ่าย) */
  privateRoom: boolean
  /** ที่นั่งของการ์ด (1 = เจ้าของบิล · 2+ = คนที่มาด้วย) — บิลต้องเก็บที่นั่งเดียวกับการ์ด
   *  ไม่งั้นกลุ่มที่จองมาด้วยกันจะกลายเป็นหัวคนเดียวตอนเก็บเงิน */
  guestSeat: number
}

export function PosForm({
  therapists,
  services,
  promotions,
  beds,
  dayEntries = [],
  initial,
}: {
  therapists: Therapist[]
  services: Service[]
  promotions: Promotion[]
  beds: Bed[]
  /** คิวทั้งวันของการ์ดใบนี้ — ใช้บอกว่าเตียงไหนไม่ว่างช่วงเวลาที่กรอก
   *  (ก่อนหน้านี้ฟอร์มนี้ไม่รู้จักคิวเลย เตียงจึงกดได้ทุกใบและจองซ้อนได้เงียบๆ) */
  dayEntries?: {
    id: string
    bed_id: string | null
    /** ห้องช่วงครึ่งหลัง (การ์ดที่ย้ายห้องกลางคัน) — ขาดช่องนี้แล้วบิลจ่ายเงินจะมองว่าการ์ด
     * ครองห้องเดียวทั้งโปรแกรม เตียงที่ย้ายออกไปแล้วจะขึ้น "ไม่ว่าง" ค้าง และห้องที่สองที่มี
     * คนอยู่จริงจะขึ้น "ว่าง" ผิด — busyBedIds ต้องเห็นครบทั้งสองห้องถึงจะตอบถูก */
    bed_id_2: string | null
    start_time: string
    duration_min: number
    status: string
    started_at: string | null
  }[]
  initial?: PosInitial
}) {
  const [therapistId, setTherapistId] = useState(initial?.therapistId ?? "")
  const [serviceId, setServiceId] = useState(initial?.serviceId ?? "")
  const [paymentMethod, setPaymentMethod] = useState("")
  const [discount, setDiscount] = useState("")
  const [gowabiNet, setGowabiNet] = useState("")
  // ที่นั่งในบิล — มาจากการ์ดคิวถ้าเก็บเงินจากคิว · คีย์ตรงเริ่มที่เจ้าของบิล
  const [guestSeat, setGuestSeat] = useState(initial?.guestSeat ?? OWNER_SEAT)
  // มาจากคิวที่ติ๊กรีเควสไว้ → ติ๊กให้เลย ไม่ต้องจำมากรอกซ้ำ
  const [isRequest, setIsRequest] = useState(initial?.isRequest ?? false)
  const [privateRoom, setPrivateRoom] = useState(initial?.privateRoom ?? false)
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "")
  const [customerName, setCustomerName] = useState(initial?.customerName ?? "")
  const [customerPhone, setCustomerPhone] = useState(initial?.customerPhone ?? "")
  const [source, setSource] = useState<CustomerSource>(
    initial && isCustomerSource(initial.source) ? initial.source : "walk_in"
  )
  const [bookingChannel, setBookingChannel] = useState<BookingChannel | "">(
    initial && isBookingChannel(initial.bookingChannel) ? initial.bookingChannel : ""
  )
  const [bedId, setBedId] = useState(initial?.bedId ?? "")
  const [notes, setNotes] = useState(initial?.notes ?? "")
  // เวลาใช้บริการ ≠ เวลาบันทึก — บิลมักถูกคีย์หลังนวดเสร็จ จึงให้แก้ได้
  // ค่าเริ่มต้น: มาจากคิวใช้เวลาเริ่มนวดจริง · ไม่ผ่านคิวใช้เวลาปัจจุบัน
  // (เวลาบันทึกระบบประทับให้เองที่ created_at ไม่ต้องกรอก)
  const [serviceTime, setServiceTime] = useState(
    initial?.serviceTime || nowTimeInShopTz()
  )
  const [couponPromo, setCouponPromo] = useState("")
  // Gowabi ต้องพิมพ์รหัสจองเป็นเลขเสมอ จึงบังคับเป็นช่องพิมพ์
  // กรณีอื่นเริ่มจาก dropdown แล้วเปิดช่องพิมพ์เฉพาะเมื่อเลือก "อื่นๆ"
  const [customPromo, setCustomPromo] = useState(false)
  // บิลชุด: รายการที่ 2 เป็นต้นไปของลูกค้าคนเดียวกัน (จ่ายรวมครั้งเดียว)
  const [extras, setExtras] = useState<ExtraItem[]>([])
  // คูปองแลกแต้มจากไลน์ — ตรวจแล้วเติมลูกค้า/เมนู/ส่วนลดเต็มราคาให้อัตโนมัติ
  const [couponCode, setCouponCode] = useState("")
  const [couponInfo, setCouponInfo] = useState<(CouponCheck & { ok: true }) | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)
  // แบ่งชำระ: เครดิตสมาชิกของลูกค้าที่เลือก (มาจาก CustomerPicker) + ค่าที่พนักงานแก้เอง
  const [creditBalance, setCreditBalance] = useState(0)
  // ใบเครดิตรายใบของลูกค้า (ระบบแยกก้อนตามใบเติม 2026-11-03) — โหลดเมื่อเลือกลูกค้า
  const [buckets, setBuckets] = useState<TopupBucket[]>([])
  // การแบ่งใบที่พนักงานแก้เอง: null = อัตโนมัติ (ใกล้หมดอายุก่อน) · map topupId→ยอดที่พิมพ์
  const [manualSplit, setManualSplit] = useState<Record<string, string> | null>(null)
  // เริ่ม "0" เสมอ — ไม่ auto-fill เพดานเครดิตให้แล้ว (สเปก 2026-08-01) พนักงานต้องกดปุ่ม "ใช้เครดิต" เอง
  const [creditUseInput, setCreditUseInput] = useState("0")
  // บรรทัดแบ่งจ่ายเพิ่มเติม (บรรทัดแรกคือปุ่มช่องทางหลักเดิม ยอด = ที่เหลือหลังหักบรรทัดเสริม)
  const [extraPayments, setExtraPayments] = useState<{ method: string; amount: string }[]>([])
  // ยอดบรรทัดหลัก: null = auto (ยอดที่เหลือเป๊ะ) · พนักงานพิมพ์เอง = ตั้งใจรับน้อยกว่า (ค้างรับ) — หนีบไม่ให้เกินยอดที่เหลือ
  // รีเซ็ตกลับ auto ทุกครั้งที่ฐานคำนวณ (ลูกค้า/เมนู/เครดิต) เปลี่ยน กันเลขค้างซากจากบิลก่อนหน้า
  const [primaryInput, setPrimaryInput] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // วันที่ของบิลใบนี้ = วันของการ์ดคิวที่เปิดฟอร์มมา (createSale ก็อ่าน queue_date ของการ์ดเดียวกัน)
  // ขายสดที่ไม่ผ่านคิวจะไม่มี initial → วันนี้คือวันที่ของบิลอยู่แล้ว พฤติกรรมเดิมไม่เปลี่ยน
  // ใช้ตัดสินว่าเครดิตของลูกค้าหมดอายุ "ณ วันของบิล" หรือยัง ให้ตรงกับด่านฝั่ง server
  const billDate = initial?.queueDate || todayInShopTz()

  // โหลดใบเครดิตทุกครั้งที่เปลี่ยนลูกค้า — ล้างลูกค้าก็ล้างใบด้วย
  useEffect(() => {
    let cancelled = false
    setManualSplit(null)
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

  const service = useMemo(
    () => services.find((s) => s.id === serviceId),
    [services, serviceId]
  )

  const isGowabi = paymentMethod === GOWABI_METHOD

  // เลือกโปรที่ตั้ง % หรือ Happy Hour → คืนส่วนลดเป็นบาทเต็ม (null = ไม่ต้องแตะช่อง)
  // ใช้ร่วมกันทั้งรายการหลักและรายการเพิ่มเติม
  // creditInUse ส่งเข้ามาจากจุดเรียก (ไม่อ่านสเตตเครดิตตรงๆ เพราะประกาศทีหลังในไฟล์นี้
  // — React Compiler จะเลิก memo ทั้งคอมโพเนนต์ถ้าอ้างถึงค่าที่ยังไม่ประกาศ)
  function computedPromoDiscount(
    promoName: string,
    svcId: string,
    creditInUse: boolean
  ): string | null {
    const svc = services.find((s) => s.id === svcId)
    const promo = promotions.find((p) => p.name === promoName)
    if (!svc || !promo) return null
    // โปรที่ห้ามใช้คู่กับเครดิตสมาชิก (ธงในตารางโปร ตอนนี้มี Happy Hours ตัวเดียว)
    // บอกตั้งแต่ตอนเลือกโปร ไม่ต้องรอกดบันทึก — และไม่เติมส่วนลดให้ด้วย
    const blocked = creditPromoBlockError({
      blocksMemberCredit: promo.blocks_member_credit,
      promoName: promo.name,
      isMemberCredit: creditInUse,
    })
    if (blocked) {
      toast.error(blocked)
      return null
    }
    // Happy Hour: เมนูนวด 90 นาที จ่ายราคา 60 — ส่วนลดคือส่วนต่างของสองราคา
    if (promoKey(promo.name) === HAPPY_HOUR_KEY) {
      const hh = happyHourDiscountBaht(svc, services)
      if (hh != null) {
        toast.info(`Happy Hour: จ่ายราคา 60 นาที (ลด ${hh} ฿) · ใช้ จ–ศ ก่อน 12:00`)
        return String(hh)
      }
      toast.warning("เมนูนี้ไม่เข้าเงื่อนไข Happy Hour — ต้องเป็นเมนูนวด 90 นาที (ทรีตเมนต์/คอบ่าไหล่ไม่ร่วม)")
      return null
    }
    if (promo.discount_pct) return String(promoDiscountBaht(svc.price, promo.discount_pct))
    return null
  }

  function applyPromoDiscount(promoName: string, svcId: string, creditInUse: boolean) {
    if (customPromo) return
    const d = computedPromoDiscount(promoName, svcId, creditInUse)
    if (d != null) setDiscount(d)
  }

  function setExtra(i: number, patch: Partial<ExtraItem>) {
    setExtras((arr) => arr.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  }

  async function applyCoupon() {
    setCheckingCoupon(true)
    const r = await checkPointCoupon(couponCode)
    if (!r.ok) {
      toast.error(r.error)
      setCheckingCoupon(false)
      return
    }
    setCouponInfo(r)
    setCustomerId(r.customerId)
    setCustomerName(r.customerName)
    setCustomerPhone(r.customerPhone)
    setCustomPromo(true)
    setCouponPromo("แลกแต้ม")
    const svcId = r.serviceId ?? serviceId
    if (r.serviceId) setServiceId(r.serviceId)
    const svc = services.find((s) => s.id === svcId)
    if (svc) setDiscount(String(svc.price))
    toast.success(
      `คูปอง ${r.rewardName} ของ ${r.customerName || "ลูกค้า"} — บิลนี้เก็บ 0 บาท` +
        (r.serviceId ? "" : " (เลือกเมนูแล้วส่วนลดจะเต็มราคาให้เอง)")
    )
    setCheckingCoupon(false)
  }

  function clearCoupon() {
    setCouponInfo(null)
    setCouponCode("")
    setCouponPromo("")
    setCustomPromo(false)
    setDiscount("")
  }

  function extraNet(x: ExtraItem): number {
    const svc = services.find((s) => s.id === x.serviceId)
    if (!svc) return 0
    return (
      Math.max(0, svc.price - (Number(x.discount) || 0)) +
      (x.privateRoom ? PRIVATE_ROOM_FEE : 0)
    )
  }

  const netAmount = useMemo(() => {
    if (!service) return 0
    // ค่าห้องสปาลูกค้าจ่ายจริง บวกทับทุกวิธีจ่าย (สูตรเดียวกับ server)
    const room = privateRoom ? PRIVATE_ROOM_FEE : 0
    if (isGowabi) return Math.max(0, Number(gowabiNet) || 0) + room
    return Math.max(0, service.price - (Number(discount) || 0)) + room
  }, [service, discount, gowabiNet, isGowabi, privateRoom])

  const isKol = paymentMethod === "KOL"

  // ยอดบิลรวมทั้งหมด (รายการหลัก + รายการเพิ่มเติม) — เพดานเครดิตและฐานคำนวณ "ต้องเก็บเพิ่ม"
  // (สูตรเดียวกับที่การ์ดสรุปยอดด้านล่างใช้โชว์)
  const billTotalNet = netAmount + extras.reduce((s, x) => s + extraNet(x), 0)

  // ช่องใช้เครดิตสมาชิกแบ่งชำระ — โชว์เฉพาะเลือกลูกค้าแล้ว + มีเครดิต + ไม่ใช่ Gowabi/KOL
  // + ไม่ใช่บิลคูปองแลกแต้ม (บิลนั้นเก็บ 0 บาทอยู่แล้ว ไม่มีอะไรให้แบ่ง)
  // ตัวกันจริงอยู่ฝั่ง server (createSale) ตรงนี้กันไม่ให้พนักงานเสียเวลากรอกเครดิตที่หมดอายุแล้ว
  // ยอดที่ตัดได้จริง = รวมเฉพาะใบที่ยังไม่หมดอายุ ณ วันบิล (ใบแช่แข็งไม่นับ แม้ยอดรวมจะมี)
  const usableCredit = useMemo(() => usableCreditOn(buckets, billDate), [buckets, billDate])
  const canUseCredit =
    Boolean(customerId) &&
    usableCredit > 0 &&
    !isGowabi &&
    !isKol &&
    !couponInfo
  const creditCap = Math.min(usableCredit, billTotalNet)
  const creditUse = canUseCredit
    ? Math.min(Math.max(0, Number(creditUseInput) || 0), creditCap)
    : 0
  const cashDue = Math.round((billTotalNet - creditUse) * 100) / 100

  // แบ่งจ่ายหลายวิธี: บรรทัดแรก (ปุ่มช่องทางหลัก) ปกติกินยอดที่เหลือหลังหักบรรทัดเสริมทั้งหมดอัตโนมัติ
  const extraTotal = extraPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const primaryRemainder = Math.max(0, Math.round((cashDue - extraTotal) * 100) / 100)
  // primaryInput = null → ใช้ยอดที่เหลือเป๊ะ (พฤติกรรมเดิม) · พนักงานพิมพ์เอง → รับได้น้อยกว่ายอดที่เหลือ
  // (ตั้งใจปล่อยค้างรับ) แต่พิมพ์เกินยอดที่เหลือไม่ได้ (หนีบไว้ที่ primaryRemainder กันเก็บเกิน)
  const primaryAmount =
    primaryInput === null
      ? primaryRemainder
      : Math.min(primaryRemainder, Math.max(0, Number(primaryInput) || 0))

  // เครดิตใช้บางส่วนแล้วยังไม่ครบบิล — ต้องเก็บเงินจริงส่วนที่เหลือ ช่องทางที่ตัดเครดิตซ้ำ
  // (Member Credit) หรือรับเงินไม่ตรงจากลูกค้า (Gowabi/KOL) เลือกไม่ได้ตอนนี้ (server ก็ปฏิเสธเหมือนกัน)
  const partialCreditActive = canUseCredit && creditUse > 0 && cashDue > 0

  // แผนแบ่งใบอัตโนมัติ (ใกล้หมดอายุก่อน) — สูตรเดียวกับ server เป๊ะ
  const autoSplit = useMemo(
    () => (creditUse > 0 ? planCreditSplit({ buckets, amount: creditUse, onDate: billDate }) : null),
    [buckets, creditUse, billDate]
  )
  // การแบ่งที่จะส่งจริง: แก้เอง (บิลรายการเดียวเท่านั้น) หรืออัตโนมัติ
  // บิลชุด (มี extras) เครดิตถูกเฉลี่ยลงหลายรายการ — ให้ระบบแบ่งใบอัตโนมัติรายบิลเสมอ
  const manualAllowed = extras.length === 0 && creditUse > 0 && buckets.length > 1
  const manualParts: SplitPart[] | null =
    manualAllowed && manualSplit
      ? Object.entries(manualSplit)
          .map(([topupId, v]) => ({ topupId, amount: Number(v) || 0 }))
          .filter((x) => x.amount > 0)
      : null
  const manualSum = manualParts
    ? Math.round(manualParts.reduce((a, x) => a + x.amount, 0) * 100) / 100
    : 0
  const manualError =
    manualParts !== null && manualSum !== Math.round(creditUse * 100) / 100
      ? `ยอดแบ่งรวม ${manualSum.toLocaleString()} ไม่เท่ายอดเครดิตที่ใช้ ${creditUse.toLocaleString()}`
      : null

  // เครดิตครอบคลุมทั้งบิลพอดี → ช่องทางที่ "จริงๆ" ใช้ต้องเป็น Member Credit เสมอ (บังคับ ไม่ใช่แค่ default)
  // คำนวณระหว่าง render แทนการ setState ใน effect กัน setPaymentMethod ชนของที่ผู้ใช้กดเอง
  //
  // หมายเหตุ: ตั้งแต่ปุ่ม Member Credit กลายเป็นปุ่มสลับใช้เครดิต (UX แบบ ThaiHand 1/8/2569)
  // paymentMethod ไม่มีทางเป็น "Member Credit" อีก — MC เกิดจาก fullCredit ทางเดียวเท่านั้น
  // (guard mcSelectionBlocked เดิมจึงถูกถอดออก · ถ้าวันหน้ามีโค้ด setPaymentMethod(MC) กลับมา
  // ต้องคิดเรื่องเครดิตไม่พอ + ปุ่มค้าง selected ใหม่ด้วย — ดู git log ของบรรทัดนี้)
  const isMemberCredit = canUseCredit && creditUse > 0 && cashDue === 0
  // บิลนี้แตะเครดิตสมาชิกอยู่ไหม (เต็มบิลหรือแบ่งจ่าย) — ใช้ตัดสินว่าเลือก Happy Hour ได้หรือไม่
  const creditInUse = isMemberCredit || creditUse > 0
  const effectivePaymentMethod = isMemberCredit ? MEMBER_CREDIT_METHOD : paymentMethod

  // เครดิตครอบคลุมทั้งบิล → ไม่มีเงินจริงให้ track เป็นบรรทัดชำระ (เหมือน Gowabi/KOL — server ก็ไม่รับ field payments)
  const fullCredit = isMemberCredit

  // บรรทัดชำระที่จะส่งจริง — undefined = ไม่ส่ง field "payments" เลย (Gowabi/KOL/เครดิตเต็มบิล คงพฤติกรรม
  // untracked เดิม) · บิลเงินจริงปกติส่งเสมอแม้บรรทัดเดียว เพื่อให้บิลนี้เข้า tracked (payments_tracked=true)
  const paymentLines: { method: string; amount: number }[] | undefined =
    isGowabi || isKol || fullCredit
      ? undefined
      : [
          { method: effectivePaymentMethod, amount: primaryAmount },
          ...extraPayments.map((p) => ({ method: p.method, amount: Number(p.amount) || 0 })),
        ].filter((l) => l.amount > 0)

  // ค้างรับ ณ ตอนนี้ (ถ้าพนักงานลบ/ลดบรรทัดจนรวม < ต้องเก็บ) — ใช้ทั้งโชว์สดในฟอร์มและเช็คก่อน submit
  const dueNow = paymentLines ? dueAmount(cashDue, paymentLines) : 0

  // F1: server เขียน payment_method ของ "แถวแรก" ของบิลชุดเป็น primaryMethod(lines) เสมอ (sale-actions.ts
  // linePrimary) แต่แถวที่ 2 เป็นต้นไปส่ง payments="[]" (ไม่มีบรรทัดให้ derive) จึง fallback ไปใช้ค่าดิบที่
  // ฟอร์มส่งมา — ถ้าปุ่มที่กดไม่ตรงกับ "วิธีที่ยอดสูงสุด" ในบรรทัดแบ่งจ่าย (เช่น กดเงินสดแต่บรรทัดเสริมบัตร
  // เครดิตยอดสูงกว่า) แถวแรกกับแถวอื่นจะได้ payment_method คนละค่า → recon FAIL (bill_overpaid/mismatch)
  // ต้องคำนวณค่าเดียวกับที่ server จะเขียนที่แถวแรกไว้ล่วงหน้า แล้วส่งค่านี้ให้ทุกแถวของบิลชุด
  const submittedPaymentMethod = paymentLines
    ? primaryMethod(paymentLines) ?? effectivePaymentMethod
    : effectivePaymentMethod

  function resetForm() {
    setTherapistId("")
    setServiceId("")
    setPaymentMethod("")
    setDiscount("")
    setGowabiNet("")
    setIsRequest(false)
    setPrivateRoom(false)
    setCustomerId("")
    setCustomerName("")
    setCustomerPhone("")
    setSource("walk_in")
    setBookingChannel("")
    setBedId("")
    setNotes("")
    setServiceTime(nowTimeInShopTz())
    setCouponPromo("")
    setCustomPromo(false)
    setExtras([])
    setCouponInfo(null)
    setCouponCode("")
    setCreditBalance(0)
    setCreditUseInput("0")
    setExtraPayments([])
    setPrimaryInput(null)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)

    if (isGowabi && extras.length > 0) {
      toast.error("บิล Gowabi เพิ่มหลายรายการไม่ได้ — ลบรายการเพิ่มเติมก่อน")
      return
    }
    for (const [i, x] of extras.entries()) {
      if (!x.serviceId || !x.therapistId) {
        toast.error(
          `รายการที่ ${i + 2} ยังไม่ได้เลือก${!x.serviceId ? "เมนูบริการ" : "หมอนวด"}`
        )
        return
      }
    }

    // แบ่งชำระ: เฉลี่ยเครดิตลงแต่ละรายการตามสัดส่วนยอดสุทธิ (allocateCredit การันตีผลรวม = creditUse เป๊ะ)
    // Member Credit = เครดิตเต็มบิล ไม่ผ่านช่องแบ่งจ่ายนี้ — server หักเต็มบิลของมันเอง
    const nets = [netAmount, ...extras.map((x) => extraNet(x))]
    const perItemCredit = allocateCredit(nets, isMemberCredit ? 0 : creditUse)
    formData.set("credit_requested", String(perItemCredit[0]))

    // เครดิตสมาชิกใช้ร่วมกับ Happy Hour ไม่ได้ (กติกาเจ้าของร้าน 15/12/2569)
    // ตรวจรายรายการ เพราะบิลชุดเฉลี่ยเครดิตลงทีละรายการ และแต่ละรายการเลือกโปรเองได้
    for (const [i, item] of [couponPromo, ...extras.map((x) => x.couponPromo)].entries()) {
      const err = creditPromoBlockError({
        blocksMemberCredit: promotions.find((p) => p.name === item)?.blocks_member_credit,
        promoName: item,
        creditUsed: perItemCredit[i],
        isMemberCredit,
      })
      if (err) {
        toast.error(extras.length > 0 ? `รายการที่ ${i + 1}: ${err}` : err)
        return
      }
    }

    // F2: บิลชุด (billId) เพดาน server เป็น Infinity โดยตั้งใจ (ดูคอมเมนต์ mustCollect ใน sale-actions.ts)
    // เพราะแถวแรกยังไม่รู้ยอดรวมของรายการเสริมที่ยังไม่ insert — ฝั่ง client จึงต้องกันเก็บเกินเอง ก่อนยิง network
    if (dueNow < -0.005) {
      toast.error("ยอดรับรวมเกินยอดบิล — ตรวจบรรทัดแบ่งจ่าย")
      return
    }

    // บิลเงินจริง (ไม่ใช่ Gowabi/KOL/เครดิตเต็มบิล) → ส่ง field "payments" เสมอ (แม้บรรทัดเดียว) ให้เข้า tracked
    if (paymentLines) formData.set("payments", JSON.stringify(paymentLines))

    // ค้างรับ > 0 (พนักงานลบ/ลดบรรทัดจนรวมไม่ครบ) — ยืนยันก่อนบันทึกว่าตั้งใจปล่อยค้าง
    // (โปรเจกต์นี้ยังไม่มี confirm dialog component กลาง — window.confirm พอสำหรับรอบแรก)
    if (dueNow > 0 && !window.confirm(`บันทึกแบบค้างรับ ${dueNow} ฿? ลูกค้าจะจ่ายส่วนนี้ทีหลัง`)) {
      return
    }

    startTransition(async () => {
      // บิลชุด: ทุกรายการแชร์ bill_id เดียว — สร้างฝั่ง client เพราะต้องใส่ตั้งแต่แถวแรก
      if (extras.length > 0) formData.set("bill_id", crypto.randomUUID())
      const result = await createSale(formData)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      if (result.warning) toast.warning(result.warning)

      let okCount = 1
      let creditAfter = result.creditAfter
      const failedItems: number[] = []
      for (const [i, x] of extras.entries()) {
        const fd = new FormData()
        // ข้อมูลร่วมของบิล (ลูกค้า/เวลา/วิธีจ่าย/ที่มา) ใช้ค่าเดียวกับรายการหลัก
        for (const key of [
          "bill_id",
          "sale_time",
          "customer_id",
          "customer_name",
          "customer_phone",
          // บิลชุด = ลูกค้าคนเดิมทำหลายคอร์ส → ที่นั่งต้องเป็นคนเดิมทุกรายการ ไม่ใช่คนใหม่
          "guest_seat",
          "payment_method",
          "source",
          "booking_channel",
          "bed_id",
          "notes",
        ]) {
          const v = formData.get(key)
          if (v != null) fd.set(key, v)
        }
        fd.set("therapist_id", x.therapistId)
        fd.set("service_id", x.serviceId)
        fd.set("discount", x.discount || "0")
        fd.set("coupon_promo", x.couponPromo)
        fd.set("credit_requested", String(perItemCredit[i + 1]))
        if (x.isRequest) {
          fd.set("is_request", "on")
          fd.set("request_fee", String(REQUEST_FEE))
        }
        if (x.privateRoom) fd.set("private_room", "on")
        // บิลนี้ track บรรทัดชำระ (payments ถูกส่งที่รายการหลักแล้ว) — รายการเสริมต้อง tracked ด้วย
        // ไม่งั้น v_bill_due จะไม่นับ net_amount ของรายการนี้เข้ายอดบิล (query กรอง payments_tracked)
        // ส่ง "[]" ไม่ใช่บรรทัดจริง เพราะบรรทัดชำระของทั้งบิลถูกเขียนครั้งเดียวที่รายการแรกแล้ว (ดู sale-actions.ts)
        if (paymentLines) fd.set("payments", "[]")
        const r = await createSale(fd)
        if (r.ok) {
          okCount++
          if (r.creditAfter !== null) creditAfter = r.creditAfter
          if (r.warning) toast.warning(r.warning)
        } else {
          failedItems.push(i + 2)
          toast.error(`รายการที่ ${i + 2}: ${r.error}`)
        }
      }

      if (failedItems.length > 0) {
        // รายการหลักบันทึกไปแล้ว — ห้ามให้กดซ้ำทั้งฟอร์ม (จะได้บิลซ้อน)
        // แจ้งชัดว่าตัวไหนตกหล่น ให้คีย์เพิ่มเป็นบิลแยก
        toast.warning(
          `บันทึกได้ ${okCount} รายการ (ใบเสร็จ ${result.receiptNo}) · รายการที่ ${failedItems.join(", ")} ไม่สำเร็จ — กรุณาคีย์รายการนั้นใหม่แยกบิล`,
          { duration: 15000 }
        )
        resetForm()
        return
      }

      toast.success(
        (extras.length > 0
          ? `บันทึกบิลชุดแล้ว — ใบเสร็จ ${result.receiptNo} (${okCount} รายการ)`
          : `บันทึกแล้ว — ใบเสร็จ ${result.receiptNo}`) +
          (creditAfter !== null
            ? ` · เครดิตคงเหลือ ${formatBaht(creditAfter)} ฿`
            : ""),
        // มีเลขเครดิตให้พนักงานอ่านแจ้งลูกค้า — ค้างไว้นานกว่าปกติ
        creditAfter !== null ? { duration: 8000 } : undefined
      )
      resetForm()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-4">
      {/* มาจากการ์ดคิว — บันทึกเสร็จ createSale จะปิดคิวเป็นชำระแล้ว */}
      {initial && (
        <input type="hidden" name="queue_entry_id" value={initial.queueEntryId} />
      )}
      {/* หมอนวด — ปุ่มกดเร็วกว่า dropdown */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">หมอนวด</legend>
        <input type="hidden" name="therapist_id" value={therapistId} />
        <div className="grid grid-cols-3 gap-2">
          {therapists.map((t) => (
            <Button
              key={t.id}
              type="button"
              variant={therapistId === t.id ? "default" : "outline"}
              className="h-12"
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
        <Label htmlFor="service_id">เมนูบริการ</Label>
        <ServiceCombobox
          id="service_id"
          name="service_id"
          services={services}
          value={serviceId}
          onChange={(id) => {
            setServiceId(id)
            // เปลี่ยนเมนู → ยอดที่เหลือ (cashDue) เปลี่ยน เลิกใช้ตัวเลขบรรทัดหลักที่แก้เองของเมนูก่อน กลับไป auto
            setPrimaryInput(null)
            if (couponInfo) {
              // บิลแลกแต้ม: ส่วนลดต้องเต็มราคาเมนูที่เลือกเสมอ (เก็บ 0 บาท)
              const svc = services.find((s) => s.id === id)
              if (svc) setDiscount(String(svc.price))
            } else {
              applyPromoDiscount(couponPromo, id, creditInUse)
            }
          }}
        />
        {service && (
          <p className="text-sm text-slate-600">
            ราคาปกติ {formatBaht(service.price)} บาท · ค่ามือหมอ{" "}
            {formatBaht(service.commission)} บาท
          </p>
        )}
      </div>

      {/* เวลาใช้บริการ ≠ เวลาบันทึก — บิลมักถูกคีย์หลังนวดเสร็จ
          เวลาบันทึกระบบประทับให้เองเสมอ ช่องนี้คือเวลาที่ลูกค้าเริ่มใช้บริการจริง */}
      <div className="space-y-2">
        <Label>เวลาที่ใช้บริการ (24 ชม.)</Label>
        <input type="hidden" name="sale_time" value={serviceTime} />
        <Time24Field
          value={serviceTime}
          onChange={setServiceTime}
          startHour={10}
          endHour={23}
          ariaLabel="เวลาที่ใช้บริการ"
        />
        <p className="text-xs text-slate-500">
          {initial
            ? "ดึงเวลาเริ่มนวดจากคิวมาให้แล้ว แก้ได้ถ้าไม่ตรง"
            : "ปรับย้อนได้ถ้าคีย์บิลช้ากว่าเวลานวดจริง — เวลาบันทึกระบบเก็บให้อัตโนมัติ"}
        </p>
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
          // เปลี่ยนลูกค้า → เพดานเครดิต/ยอดที่เหลือเปลี่ยน เลิกใช้ตัวเลขที่แก้เองของลูกค้าคนก่อน กลับไป auto
          setCreditUseInput("0")
          setPrimaryInput(null)
        }}
        onNameChange={(name) => {
          setCustomerName(name)
          setCustomerId("")
          setCreditUseInput("0")
          setPrimaryInput(null)
        }}
        onPhoneChange={setCustomerPhone}
        onBalanceChange={setCreditBalance}
        billDate={billDate}
        requireMember={isMemberCredit}
      />

      {/* ใครมานวดในบิลนี้ (สเปก 11/12/2569)
          คู่/ครอบครัวที่มาด้วยกันแต่จ่ายรวมในนามคนเดียว ต้องแยก "ที่นั่ง" ไม่งั้นจำนวนลูกค้า
          ของร้านต่ำกว่าหัวคนจริง (10/12/2569 ต่ำไป 7 คนในวันเดียว) — คนที่มาด้วยไม่ต้องมี
          ชื่อหรือเบอร์ และไม่สร้างระเบียนลูกค้าใหม่ เงินยังผูกคนจ่ายคนเดิมทุกบาท */}
      <div className="space-y-1">
        <Label htmlFor="guest_seat">ใครมานวด</Label>
        <select
          id="guest_seat"
          name="guest_seat"
          value={guestSeat}
          className="h-10 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none"
          onChange={(e) => setGuestSeat(Number(e.target.value))}
        >
          <option value={OWNER_SEAT}>เจ้าของบิล (คนที่ชื่ออยู่ด้านบน)</option>
          {seatOptions(guestSeat)
            .filter((n) => n > OWNER_SEAT)
            .map((n) => (
              <option key={n} value={n}>
                {seatLabel(n)} ที่มาด้วยกัน (ไม่ต้องมีชื่อ)
              </option>
            ))}
        </select>
        <p className="text-xs text-slate-500">
          มาด้วยกันหลายคนแต่จ่ายรวมในนามคนเดียว → คนที่สองขึ้นไปเลือก &quot;คนที่ 2/3/4&quot;
          ชื่อลูกค้าใช้ชื่อคนจ่ายได้เลย ระบบจะนับหัวคนให้ถูกเอง
        </p>
      </div>

      {Boolean(customerId) && usableCredit <= 0 && creditBalance > 0 && (
        <p className="text-sm text-amber-700">
          เครดิตที่ใช้ได้หมดแล้ว — ยอด {formatBaht(creditBalance)} ฿
          อยู่ในใบที่หมดอายุ/ปิดใช้งาน (ผู้จัดการยืดอายุใบได้จากหน้าลูกค้า
          หรือซื้อแพ็กเกจใหม่)
        </p>
      )}

      {/* กล่องแก้ยอดเครดิตบางส่วน — โผล่หลังกดปุ่ม "เครดิต" ในแถวช่องทาง (แบบ ThaiHand)
          ลูกค้าขอเก็บเครดิตไว้บางส่วน → แก้ตัวเลขตรงนี้ */}
      {canUseCredit && creditUse > 0 && (
        <div className="rounded-lg border bg-amber-50/50 p-3 space-y-1">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="credit_use">ยอดเครดิตที่ใช้ (แก้ได้)</Label>
            <Input
              id="credit_use"
              inputMode="numeric"
              className="w-28 text-right"
              value={creditUseInput}
              onChange={(e) => {
                setCreditUseInput(e.target.value)
                // เครดิตเปลี่ยน → cashDue เปลี่ยน เลิกใช้ตัวเลขบรรทัดหลักที่แก้เองไว้ก่อนหน้า กลับไป auto
                setPrimaryInput(null)
              }}
            />
          </div>
          <p className="text-sm font-medium">
            {cashDue > 0 ? (
              <>
                เครดิต {creditUse.toLocaleString()} · ต้องเก็บเพิ่ม{" "}
                <span className="text-red-600">{cashDue.toLocaleString()} บาท</span>
              </>
            ) : (
              <>เครดิตครอบคลุมทั้งบิล — ช่องทางชำระเป็น Member Credit อัตโนมัติ</>
            )}
          </p>

          {/* แบ่งตัดจากใบไหนบ้าง (ระบบแยกก้อนตามใบเติม) — อัตโนมัติใบใกล้หมดอายุก่อน · แก้เองได้ */}
          {manualSplit === null && autoSplit?.ok && autoSplit.parts.length > 0 && (
            <div className="space-y-0.5 text-xs text-slate-600">
              {autoSplit.parts.map((part) => {
                const b = buckets.find((x) => x.topupId === part.topupId)
                return (
                  <p key={part.topupId}>
                    ▸ {b?.tier ?? "ใบเติม"} (หมดอายุ {b?.expiryDate ? formatThaiDate(b.expiryDate) : "-"}) ตัด{" "}
                    <span className="font-semibold">{part.amount.toLocaleString()} ฿</span>{" "}
                    <span className="text-slate-400">เหลือ {(Math.round(((b?.remaining ?? 0) - part.amount) * 100) / 100).toLocaleString()}</span>
                  </p>
                )
              })}
              {manualAllowed && (
                <button
                  type="button"
                  className="text-violet-700 underline"
                  onClick={() => {
                    const init: Record<string, string> = {}
                    for (const part of autoSplit.parts) init[part.topupId] = String(part.amount)
                    setManualSplit(init)
                  }}
                >
                  เลือกใบที่จะตัดเอง
                </button>
              )}
            </div>
          )}
          {manualSplit !== null && manualAllowed && (
            <div className="space-y-1 text-xs">
              {buckets
                .filter((b) => b.isActive && b.remaining > 0 && b.expiryDate >= billDate && b.topupDate <= billDate)
                .map((b) => (
                  <div key={b.topupId} className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">
                      {b.tier} · หมดอายุ {formatThaiDate(b.expiryDate)} · เหลือ {b.remaining.toLocaleString()}
                    </span>
                    <Input
                      inputMode="numeric"
                      className="h-8 w-24 text-right"
                      value={manualSplit[b.topupId] ?? ""}
                      onChange={(e) =>
                        setManualSplit({ ...manualSplit, [b.topupId]: e.target.value })
                      }
                      aria-label={`ยอดตัดจากใบ ${b.tier} หมดอายุ ${b.expiryDate}`}
                    />
                  </div>
                ))}
              {manualError ? (
                <p className="font-medium text-red-600">{manualError}</p>
              ) : (
                <p className="text-emerald-700">แบ่งครบ {creditUse.toLocaleString()} บาท ✓</p>
              )}
              <button
                type="button"
                className="text-slate-500 underline"
                onClick={() => setManualSplit(null)}
              >
                กลับไปแบ่งอัตโนมัติ
              </button>
            </div>
          )}
          {manualParts !== null && manualError === null && (
            <input type="hidden" name="credit_split" value={JSON.stringify(manualParts)} />
          )}
        </div>
      )}

      {/* ที่มาลูกค้า — metadata สำหรับวิเคราะห์ช่องทาง ไม่กระทบยอดเงิน */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">ลูกค้ามาจาก</legend>
        <input type="hidden" name="source" value={source} />
        <input type="hidden" name="booking_channel" value={bookingChannel} />
        <div className="grid grid-cols-3 gap-2">
          {CUSTOMER_SOURCES.map((s) => (
            <Button
              key={s}
              type="button"
              variant={source === s ? "default" : "outline"}
              className="h-10"
              onClick={() => {
                setSource(s)
                if (s !== "booking") setBookingChannel("")
              }}
              aria-pressed={source === s}
            >
              {SOURCE_LABEL[s]}
            </Button>
          ))}
        </div>
        {source === "booking" && (
          <div className="flex flex-wrap gap-1 pt-1">
            {BOOKING_CHANNELS.map((c) => (
              <Button
                key={c}
                type="button"
                size="sm"
                variant={bookingChannel === c ? "default" : "outline"}
                onClick={() => setBookingChannel(bookingChannel === c ? "" : c)}
              >
                {CHANNEL_LABEL[c]}
              </Button>
            ))}
          </div>
        )}
      </fieldset>

      {/* เตียง (ไม่บังคับ) */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">
          เตียง <span className="font-normal text-slate-500">(ไม่บังคับ)</span>
        </legend>
        <input type="hidden" name="bed_id" value={bedId} />
        {(() => {
          // เตียงที่คิวใบอื่นครองอยู่คร่อมเวลาของบิลนี้ — ไม่นับการ์ดของบิลนี้เอง
          // ระยะเวลายึดจากเมนู เหมือนที่ server จะมิเรอร์ลงการ์ด (queueMirrorFromSale)
          const busy = busyBedIds(
            dayEntries.filter((e) => e.id !== initial?.queueEntryId),
            timeToMin(/^\d{2}:\d{2}$/.test(serviceTime) ? serviceTime : "10:00"),
            services.find((s) => s.id === serviceId)?.duration_min ?? 60
          )
          return [...new Set(beds.map((b) => b.room))].map((room) => (
            <div key={room}>
              <p className="text-xs text-slate-500">{room}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {beds
                  .filter((b) => b.room === room)
                  .map((b) => {
                    const unavailable = busy.has(b.id) && bedId !== b.id
                    return (
                      <Button
                        key={b.id}
                        type="button"
                        size="sm"
                        variant={bedId === b.id ? "default" : "outline"}
                        className={unavailable ? "opacity-40 line-through" : ""}
                        // เตียงมีจำกัด — ไม่ว่างคือกดไม่ได้ (server เตือนซ้ำอีกชั้นถ้าหลุดมา)
                        disabled={unavailable}
                        onClick={() => setBedId(bedId === b.id ? "" : b.id)}
                      >
                        {b.name}
                        {busy.has(b.id) ? " · ไม่ว่าง" : ""}
                      </Button>
                    )
                  })}
              </div>
            </div>
          ))
        })()}
      </fieldset>

      {/* ช่องทางชำระเงิน */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">ช่องทางชำระเงิน</legend>
        {/* F1: ส่งค่าที่ server จะเขียนจริงที่แถวแรกของบิลชุด (ดูคอมเมนต์ submittedPaymentMethod ด้านบน)
            แถวรายการเสริม (extras loop ด้านล่าง) copy field นี้จาก formData ตรงๆ จึงได้ค่าเดียวกันอัตโนมัติ */}
        <input type="hidden" name="payment_method" value={submittedPaymentMethod} />
        <div className="grid grid-cols-3 gap-2">
          {PAYMENT_METHODS.map((m) => {
            // ปุ่ม Member Credit = ปุ่ม "ใช้เครดิต" แบบ ThaiHand (แพ็กเกจเป็นตัวเลือกหนึ่งในแถว
            // เดียวกัน) — กดสลับใช้/ไม่ใช้เครดิต ไม่ใช่เลือกเป็นช่องทางตรงๆ · เครดิตพอทั้งบิล
            // ระบบตั้งช่องทางจริงเป็น Member Credit ให้เอง (fullCredit เดิม)
            const isCreditToggle = m === MEMBER_CREDIT_METHOD
            const creditActive = isCreditToggle && creditUse > 0
            const selected = isCreditToggle ? creditActive : effectivePaymentMethod === m
            return (
              <Button
                key={m}
                type="button"
                variant="outline"
                className={cn(
                  "h-12 text-xs sm:text-sm",
                  selected && (PAY_SELECTED[m] ?? PAY_SELECTED_DEFAULT)
                )}
                // ปุ่มเครดิต: กดได้เฉพาะสมาชิกที่มีเครดิต · Gowabi/KOL: ห้ามกดตอนเครดิตบางส่วน
                // ค้างอยู่ — เดิมเคยกดแล้วล้างเครดิตเงียบๆ พนักงานตกใจ (ต้องลดเครดิตเป็น 0 เองก่อน)
                disabled={
                  isCreditToggle
                    ? !canUseCredit
                    : partialCreditActive && (m === GOWABI_METHOD || m === "KOL")
                }
                onClick={() => {
                  if (isCreditToggle) {
                    // สลับใช้เครดิต: กดครั้งแรกเติมเต็มเพดาน · กดซ้ำเลิกใช้ (แก้ยอดบางส่วนได้ในกล่องด้านล่าง)
                    setCreditUseInput(creditActive ? "0" : String(creditCap))
                    setPrimaryInput(null)
                    return
                  }
                  // ช่องนี้เปลี่ยนความหมายระหว่าง "รหัสจอง Gowabi" กับ "ชื่อโปรโมชั่น"
                  // ถ้าไม่ล้างค่าเดิม ค่าที่ค้างจะถูกบันทึกข้ามประเภทกันโดยไม่มีอะไรเตือน
                  if ((m === GOWABI_METHOD) !== isGowabi) {
                    setCouponPromo("")
                    setCustomPromo(false)
                  }
                  // Gowabi/KOL ใช้ร่วมกับเครดิตสมาชิกไม่ได้ (server ปฏิเสธ) — ล้างเครดิตที่กรอกไว้ทิ้ง
                  // และเลิก track บรรทัดชำระ (server ไม่รับ field payments กับสองช่องทางนี้) — ล้างบรรทัดเสริมด้วย
                  if (m === GOWABI_METHOD || m === "KOL") {
                    setCreditUseInput("0")
                    setExtraPayments([])
                    setPrimaryInput(null)
                  }
                  setPaymentMethod(m)
                }}
                aria-pressed={selected}
              >
                <span
                  className={cn(
                    "mr-1 inline-block h-2 w-2 shrink-0 rounded-full",
                    selected ? "bg-white/80" : (PAY_DOT[m] ?? PAY_DOT_DEFAULT)
                  )}
                />
                {isCreditToggle
                  ? canUseCredit
                    ? `เครดิต (${formatBaht(usableCredit)})`
                    : "เครดิตสมาชิก"
                  : m}
              </Button>
            )
          })}
        </div>
      </fieldset>

      {/* แบ่งจ่ายหลายวิธีในบิลเดียว — บรรทัดแรกคือปุ่มช่องทางข้างบน (ยอด = ที่เหลือหลังหักบรรทัดเสริม)
          ไม่โชว์กับ Gowabi/KOL/เครดิตเต็มบิล เพราะบิลพวกนี้ไม่ track บรรทัดชำระ (server ไม่รับ field payments) */}
      {!isGowabi && !isKol && !fullCredit && (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-medium">แบ่งจ่ายหลายวิธี (ไม่บังคับ)</p>
          {extraPayments.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <select
                value={p.method}
                aria-label={`วิธีชำระบรรทัดที่ ${i + 2}`}
                className="h-10 flex-1 rounded-md border border-input bg-transparent px-2 text-sm outline-none"
                onChange={(e) =>
                  setExtraPayments((a) =>
                    a.map((x, j) => (j === i ? { ...x, method: e.target.value } : x))
                  )
                }
              >
                {PAYMENT_LINE_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <Input
                inputMode="numeric"
                className="h-10 w-28 text-right"
                aria-label={`ยอดบรรทัดที่ ${i + 2}`}
                value={p.amount}
                onChange={(e) =>
                  setExtraPayments((a) =>
                    a.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x))
                  )
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-red-600"
                onClick={() => setExtraPayments((a) => a.filter((_, j) => j !== i))}
              >
                ✕
              </Button>
            </div>
          ))}
          {extraPayments.length < MAX_PAYMENT_LINES - 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setExtraPayments((a) => [...a, { method: "QR Code", amount: "" }])}
            >
              + แบ่งจ่ายอีกวิธี
            </Button>
          )}
          {/* บรรทัดหลัก — ปกติเป็นยอดที่เหลือ auto พิมพ์เองได้ถ้าตั้งใจรับน้อยกว่า (ค้างรับ) พิมพ์เกินยอดที่เหลือไม่ได้ (หนีบ) */}
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-medium">{effectivePaymentMethod || "—"}</span>
            <Input
              inputMode="numeric"
              className="h-10 w-28 text-right"
              aria-label="ยอดบรรทัดหลัก"
              value={primaryInput ?? String(primaryRemainder)}
              onChange={(e) => setPrimaryInput(e.target.value)}
              onBlur={() => {
                // เศษสตางค์/พิมพ์เกินยอดที่เหลือ — ปัดให้ตรงกับยอดจริงที่จะถูกส่ง (เหมือน discount onBlur)
                if (primaryInput === null) return
                setPrimaryInput(String(primaryAmount))
              }}
            />
          </div>
        </div>
      )}

      {/* สรุปการชำระแบบลิสต์รวม (ตามแบบ ThaiHand) — เห็นทุกก้อนเงินในที่เดียวก่อนกดบันทึก */}
      {!isGowabi && !isKol && billTotalNet > 0 && (
        <div className="space-y-1 rounded-lg border bg-slate-50 p-3 text-sm">
          <div className="flex justify-between font-medium">
            <span>ยอดรวมสุทธิ</span>
            <span>{formatBaht(billTotalNet)} ฿</span>
          </div>
          {creditUse > 0 && (
            <div className="flex items-center justify-between text-amber-800">
              <span className="flex items-center gap-1">
                เครดิตเมมเบอร์
                <button
                  type="button"
                  aria-label="เลิกใช้เครดิต"
                  className="text-red-500"
                  onClick={() => {
                    setCreditUseInput("0")
                    setPrimaryInput(null)
                  }}
                >
                  🗑
                </button>
              </span>
              <span>−{formatBaht(creditUse)} ฿</span>
            </div>
          )}
          {!fullCredit &&
            // พกดัชนีของ extraPayments ติดแต่ละบรรทัดตั้งแต่ก่อน filter — paymentLines ถูกกรอง
            // amount > 0 ออก ตำแหน่งในลิสต์จึงใช้ย้อนหาบรรทัดต้นทางไม่ได้ (บรรทัดหลักเป็น 0
            // เมื่อบรรทัดเสริมกินยอดหมด แล้ว i-1 จะชี้ผิดตัว — ลบบรรทัดที่ตาไม่ได้มอง)
            [
              { method: effectivePaymentMethod, amount: primaryAmount, extraIdx: -1 },
              ...extraPayments.map((x, idx) => ({
                method: x.method,
                amount: Number(x.amount) || 0,
                extraIdx: idx,
              })),
            ]
              .filter((l) => l.amount > 0)
              .map((l, i) => (
                <div
                  key={`${l.extraIdx}-${l.method}`}
                  className="flex items-center justify-between text-slate-600"
                >
                  <span className="flex items-center gap-1">
                    แบ่งจ่ายครั้งที่ {i + 1} ({l.method})
                    {/* บรรทัดเสริมลบได้จากลิสต์เลย (บรรทัดหลักแก้ที่ปุ่ม/ช่องยอดข้างบน) */}
                    {l.extraIdx >= 0 && (
                      <button
                        type="button"
                        aria-label={`ลบแบ่งจ่าย ${l.method} ${formatBaht(l.amount)} บาท`}
                        className="text-red-500"
                        onClick={() =>
                          setExtraPayments((a) => a.filter((_, j) => j !== l.extraIdx))
                        }
                      >
                        🗑
                      </button>
                    )}
                  </span>
                  <span>{formatBaht(l.amount)} ฿</span>
                </div>
              ))}
          <div
            className={cn(
              "flex justify-between border-t pt-1 font-semibold",
              fullCredit || dueNow <= 0 ? "text-emerald-700" : "text-red-600"
            )}
          >
            <span>เหลือยอดที่ต้องชำระ</span>
            <span>
              {fullCredit ? "0 ฿ — ชำระด้วยเครดิตครบแล้ว" : dueNow <= 0 ? "0 ฿ — ครบแล้ว" : `${formatBaht(dueNow)} ฿`}
            </span>
          </div>
        </div>
      )}

      {/* คูปองแลกแต้มจากไลน์ — ลูกค้าโชว์รหัส 6 ตัว */}
      <div className="space-y-2 rounded-lg border border-violet-200 p-3">
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="point_coupon">
              คูปองแลกแต้ม{" "}
              <span className="font-normal text-slate-500">(ถ้าลูกค้าโชว์รหัสจากไลน์)</span>
            </Label>
            <Input
              id="point_coupon"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="รหัส 6 ตัว"
              className="h-11 uppercase tracking-widest"
              disabled={!!couponInfo}
            />
          </div>
          {couponInfo ? (
            <Button type="button" variant="outline" className="h-11" onClick={clearCoupon}>
              ยกเลิกคูปอง
            </Button>
          ) : (
            <Button
              type="button"
              className="h-11"
              onClick={applyCoupon}
              disabled={checkingCoupon || couponCode.trim().length !== 6}
            >
              {checkingCoupon ? "กำลังตรวจ..." : "ตรวจคูปอง"}
            </Button>
          )}
        </div>
        {couponInfo && (
          <>
            <p className="text-sm font-medium text-violet-700">
              🎁 {couponInfo.rewardName} · {couponInfo.customerName || "ลูกค้า"} — บิลนี้เก็บ 0
              บาท (ค่ามือหมอจ่ายปกติ)
            </p>
            <input type="hidden" name="redemption_id" value={couponInfo.redemptionId} />
          </>
        )}
      </div>

      {/* คูปอง/โปรโมชั่น + ส่วนลด */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="coupon_promo">
            {isGowabi ? "รหัส Gowabi" : "คูปอง / โปรโมชั่น"}
          </Label>
          {isGowabi || customPromo ? (
            <Input
              id="coupon_promo"
              name="coupon_promo"
              className="h-12"
              value={couponPromo}
              onChange={(e) => setCouponPromo(e.target.value)}
              placeholder={isGowabi ? "เช่น Gowabi 517620293" : "พิมพ์ชื่อโปรฯ"}
            />
          ) : (
            <select
              id="coupon_promo"
              name="coupon_promo"
              value={couponPromo}
              onChange={(e) => {
                if (e.target.value === "__custom__") {
                  setCustomPromo(true)
                  setCouponPromo("")
                  return
                }
                setCouponPromo(e.target.value)
                applyPromoDiscount(e.target.value, serviceId, creditInUse)
              }}
              className="h-12 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
            <Label htmlFor="net_amount">ยอดที่ Gowabi จ่ายจริง (฿)</Label>
            <Input
              id="net_amount"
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
            <Label htmlFor="discount">ส่วนลด (฿)</Label>
            <Input
              id="discount"
              name="discount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className="h-12"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              onBlur={() => {
                // รับถึงสตางค์ (step=0.01 · นโยบาย 13/10/2569) — ละเอียดกว่านั้นปัดให้ ไม่งั้นเบราว์เซอร์บล็อกปุ่มชำระ
                const n = Number(discount)
                const rounded = Math.round(n * 100) / 100
                if (discount !== "" && Number.isFinite(n) && rounded !== n) {
                  setDiscount(String(rounded))
                }
              }}
              placeholder="0"
            />
          </div>
        )}
      </div>

      {/* รีเควส — ค่าตายตัว ติ๊กแล้วระบบคิดให้เลย ไม่ให้พิมพ์เอง (กันคีย์ผิด) */}
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <Checkbox
          id="is_request"
          name="is_request"
          checked={isRequest}
          onCheckedChange={(v) => setIsRequest(v === true)}
        />
        <Label htmlFor="is_request" className="flex-1 cursor-pointer">
          ลูกค้ารีเควสหมอ{" "}
          <span className="font-normal text-slate-500">
            (หมอได้ +{REQUEST_FEE} ฿ — ร้านจ่าย ไม่บวกเงินลูกค้า)
          </span>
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
          id="private_room"
          name="private_room"
          checked={privateRoom}
          onCheckedChange={(v) => setPrivateRoom(v === true)}
        />
        <Label htmlFor="private_room" className="flex-1 cursor-pointer">
          ห้องสปาส่วนตัว{" "}
          <span className="font-normal text-slate-500">(+{PRIVATE_ROOM_FEE} ฿)</span>
        </Label>
        {privateRoom && (
          <span className="font-semibold text-emerald-700">+{PRIVATE_ROOM_FEE} ฿</span>
        )}
      </div>

      {/* บิลชุด: รายการที่ 2+ ของลูกค้าคนเดิม จ่ายรวมครั้งเดียว (Gowabi ไม่รองรับ) */}
      {!isGowabi && (
        <fieldset className="space-y-3">
          {extras.map((x, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-emerald-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">รายการที่ {i + 2}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-red-600"
                  onClick={() => setExtras((arr) => arr.filter((_, j) => j !== i))}
                >
                  ลบรายการ
                </Button>
              </div>
              <ServiceCombobox
                services={services}
                value={x.serviceId}
                onChange={(id) => {
                  const d = computedPromoDiscount(x.couponPromo, id, creditInUse)
                  setExtra(i, { serviceId: id, ...(d != null ? { discount: d } : {}) })
                }}
                aria-label={`เมนูรายการที่ ${i + 2}`}
                triggerClassName="h-11 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={x.therapistId}
                  onChange={(e) => setExtra(i, { therapistId: e.target.value })}
                  className="h-11 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none"
                  aria-label={`หมอนวดรายการที่ ${i + 2}`}
                >
                  <option value="">— เลือกหมอ —</option>
                  {therapists.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={x.couponPromo}
                  onChange={(e) => {
                    const d = computedPromoDiscount(e.target.value, x.serviceId, creditInUse)
                    setExtra(i, {
                      couponPromo: e.target.value,
                      ...(d != null ? { discount: d } : {}),
                    })
                  }}
                  className="h-11 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none"
                  aria-label={`โปรโมชั่นรายการที่ ${i + 2}`}
                >
                  <option value="">ไม่ใช้โปรฯ</option>
                  {promotions.map((pr) => (
                    <option key={pr.id} value={pr.name}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  placeholder="ส่วนลด (฿)"
                  value={x.discount}
                  onChange={(e) => setExtra(i, { discount: e.target.value })}
                  onBlur={() => {
                    const n = Number(x.discount)
                    const rounded = Math.round(n * 100) / 100
                    if (x.discount !== "" && Number.isFinite(n) && rounded !== n) {
                      setExtra(i, { discount: String(rounded) })
                    }
                  }}
                  className="h-11 w-32"
                  aria-label={`ส่วนลดรายการที่ ${i + 2}`}
                />
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={x.isRequest}
                    onCheckedChange={(v) => setExtra(i, { isRequest: v === true })}
                  />
                  รีเควส (หมอ +{REQUEST_FEE} ฿ ร้านจ่าย)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={x.privateRoom}
                    onCheckedChange={(v) => setExtra(i, { privateRoom: v === true })}
                  />
                  ห้องสปา (+{PRIVATE_ROOM_FEE} ฿)
                </label>
                {x.serviceId && (
                  <span className="ml-auto text-sm font-medium text-slate-700">
                    {formatBaht(extraNet(x))} บาท
                  </span>
                )}
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setExtras((arr) => [...arr, { ...BLANK_EXTRA, therapistId }])}
          >
            + เพิ่มรายการ (ลูกค้าคนเดิม จ่ายรวมบิลเดียว)
          </Button>
        </fieldset>
      )}

      {/* หมายเหตุ (ไม่บังคับ) */}
      <div className="space-y-2">
        <Label htmlFor="pos_notes">
          หมายเหตุ <span className="font-normal text-slate-500">(ไม่บังคับ)</span>
        </Label>
        <Input
          id="pos_notes"
          name="notes"
          className="h-11"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="เช่น Happy Hour · ลูกค้าประจำ"
        />
      </div>

      {/* สรุปยอด — โชว์ที่มาของตัวเลขให้เห็นก่อนกดบันทึก */}
      <Card className="border-emerald-200 bg-emerald-50">
        <CardContent className="space-y-1.5 py-4">
          {service && !isGowabi && Number(discount) > 0 && (
            <>
              <div className="flex items-baseline justify-between text-sm text-slate-600">
                <span>ราคาปกติ</span>
                <span>{formatBaht(service.price)} บาท</span>
              </div>
              <div className="flex items-baseline justify-between text-sm text-red-600">
                <span>ส่วนลด</span>
                <span>-{formatBaht(Math.min(Number(discount) || 0, service.price))} บาท</span>
              </div>
            </>
          )}
          {service && isGowabi && (
            <div className="flex items-baseline justify-between text-sm text-slate-600">
              <span>ราคาปกติ (Gowabi เก็บเงินแทนร้าน)</span>
              <span>{formatBaht(service.price)} บาท</span>
            </div>
          )}
          {extras.length > 0 && (
            <>
              <div className="flex items-baseline justify-between text-sm text-slate-600">
                <span>รายการที่ 1{service ? ` · ${service.name}` : ""}</span>
                <span>{formatBaht(netAmount)} บาท</span>
              </div>
              {extras.map((x, i) => {
                const svc = services.find((s) => s.id === x.serviceId)
                return (
                  <div
                    key={i}
                    className="flex items-baseline justify-between text-sm text-slate-600"
                  >
                    <span>
                      รายการที่ {i + 2}
                      {svc ? ` · ${svc.name}` : " · ยังไม่เลือกเมนู"}
                    </span>
                    <span>{formatBaht(extraNet(x))} บาท</span>
                  </div>
                )
              })}
            </>
          )}
          {/* นโยบายร้าน: ทุกคนสะสมแต้ม — เตือนก่อนบันทึกถ้าบิลนี้จะไม่ได้แต้ม */}
          {!customerId && !customerPhone.trim() && (
            <p className="text-xs font-medium text-amber-700">
              ⚠️ ยังไม่ได้ผูกลูกค้า — บิลนี้จะไม่สะสมแต้ม (เลือกลูกค้า หรือกรอกชื่อ+เบอร์
              ระบบจะผูก/สร้างสมาชิกให้เอง)
            </p>
          )}
          <div className="flex items-baseline justify-between">
            <span className="font-medium">
              {extras.length > 0
                ? `ยอดรวมทั้งบิล (${extras.length + 1} รายการ)`
                : "ยอดรับจริง"}
            </span>
            <span className="text-3xl font-bold text-emerald-800">
              {formatBaht(billTotalNet)} <span className="text-base font-normal">บาท</span>
            </span>
          </div>
        </CardContent>
      </Card>

      <Button
        type="submit"
        className={cn("h-14 w-full text-lg")}
        disabled={
          pending || !therapistId || !serviceId || !effectivePaymentMethod || manualError !== null
        }
      >
        {pending ? "กำลังบันทึก..." : "บันทึกการขาย"}
      </Button>
      {/* บอกให้รู้ว่าปุ่มยังกดไม่ได้เพราะขาดอะไร — ไม่ต้องเดา */}
      {!pending && (!therapistId || !serviceId || !effectivePaymentMethod) && (
        <p className="text-center text-xs text-slate-500">
          ยังไม่ได้เลือก:{" "}
          {[
            !therapistId && "หมอนวด",
            !serviceId && "เมนูบริการ",
            !effectivePaymentMethod && "ช่องทางชำระเงิน",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </form>
  )
}
