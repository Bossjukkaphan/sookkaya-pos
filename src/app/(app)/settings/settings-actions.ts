"use server"

import { revalidatePath, updateTag } from "next/cache"

import { promoKey } from "@/lib/promo"
import { NEW_ROLE_VALUE } from "@/lib/staff-roles"
import { todayInShopTz } from "@/lib/datetime"
import { pushLineMessage } from "@/lib/line"
import {
  parseStaffForm,
  staffAddedLineMessage,
  type StaffFormValue,
} from "@/lib/staff-onboarding"
import { createClient } from "@/lib/supabase/server"
import { getMyProfile } from "@/lib/auth"
import type { TablesInsert } from "@/types/database"

export type ActionResult = { ok: true } | { ok: false; error: string }

function fail(error: unknown): ActionResult {
  const e = error as { code?: string; message?: string }
  if (e?.code === "42501") {
    return { ok: false, error: "คุณไม่มีสิทธิ์แก้ไขข้อมูลส่วนนี้" }
  }
  // ฐานข้อมูลกันชื่อซ้ำไว้สองชั้น (ชื่อตรงตัว และชื่อที่ตัดช่องว่างแล้วเหมือนกัน)
  // ข้อความดิบจาก Postgres เป็นภาษาอังกฤษปนชื่อ constraint พนักงานอ่านไม่รู้เรื่อง
  if (e?.code === "23505") {
    return { ok: false, error: "มีรายการชื่อนี้อยู่แล้ว กรุณาใช้ชื่ออื่น" }
  }
  return { ok: false, error: e?.message ?? "บันทึกไม่สำเร็จ" }
}

function refresh() {
  revalidatePath("/settings")
  revalidatePath("/pos")
  revalidatePath("/commission")
}

/* ---------------- หมอนวด ---------------- */

export async function saveTherapist(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const id = String(formData.get("id") ?? "").trim()
  const name = String(formData.get("name") ?? "").trim()
  const status = String(formData.get("status") ?? "active")

  if (!name) return { ok: false, error: "กรุณากรอกชื่อหมอนวด" }
  if (!["active", "resigned"].includes(status)) {
    return { ok: false, error: "สถานะไม่ถูกต้อง" }
  }

  const { error } = id
    ? await supabase.from("therapists").update({ name, status }).eq("id", id)
    : await supabase.from("therapists").insert({ name, status })

  if (error) return fail(error)
  updateTag("therapists")
  refresh()
  return { ok: true }
}

/* ---------------- ทีมงาน (ไม่ใช่หมอนวด) ---------------- */

/**
 * เพิ่ม/แก้ไขคนเข้าทีม — ฟอร์มเดียวครอบทั้งหมอนวด พนักงาน และคนที่เป็นทั้งสองอย่าง
 *
 * เดิมคนหนึ่งคนต้องกรอกสามที่ (แท็บหมอนวด + แท็บพนักงาน + การ์ดเงินเดือนหน้า /team)
 * และฟอร์มไม่มีช่องวันเริ่มงานเลย ทำให้กี้กับบูมไม่มีวันเริ่มงานอยู่สองเดือน
 * เงินเดือนเดือนแรกจึงคิดเต็มทั้งที่ทำงานวันเดียว และคิดวันพ้นทดลองงานไม่ได้
 *
 * ตอนนี้กดครั้งเดียวสร้างครบทุกแถวที่ต้องมี:
 *   หมอนวด        → therapists
 *   พนักงาน       → staff_members (+ staff_pay จากทริกเกอร์)
 *   ทั้งสองอย่าง   → ทั้งคู่ แล้วผูก staff_members.therapist_id ให้เอง
 *
 * "ลาออกแล้ว" = is_active false ไม่ใช่การลบ — ประวัติเข้างานและแผนวันหยุดยังอยู่ครบ
 * "พาร์ทไทม์" เป็นคนละคำถามกับลาออก: ยังอยู่กับร้านแต่ไม่ได้คาดหวังว่าจะมาทุกวัน
 *
 * ⚠️ เงินเดือนเขียนได้เฉพาะเจ้าของร้าน (นโยบาย staff_pay_update เป็น admin)
 * ผู้จัดการกรอกอย่างอื่นได้หมด ช่องเงินเดือนถูกล็อกไว้ และระบบจะแจ้งไลน์ว่ายังไม่ได้ตั้ง
 */
export async function saveStaffMember(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const profile = await getMyProfile()
  const canEditSalary = profile?.role === "admin"

  const parsed = parseStaffForm(
    {
      id: String(formData.get("id") ?? ""),
      kind: String(formData.get("kind") ?? ""),
      name: String(formData.get("name") ?? ""),
      role:
        String(formData.get("role") ?? "") === NEW_ROLE_VALUE
          ? ""
          : String(formData.get("role") ?? ""),
      roleCustom: String(formData.get("role_custom") ?? ""),
      startedOn: String(formData.get("started_on") ?? ""),
      confirmedOn: String(formData.get("confirmed_on") ?? ""),
      baseSalary: String(formData.get("base_salary") ?? ""),
      status: String(formData.get("status") ?? "active"),
      isPartTime: formData.get("is_part_time") === "on",
      sharesPackagePool: formData.get("shares_package_pool") === "on",
    },
    todayInShopTz(),
    canEditSalary
  )
  if (!parsed.ok) return { ok: false, error: parsed.error }
  const v = parsed.value

  // ── คนที่มีอยู่แล้ว: อ่านของเดิมมาก่อน เพื่อรู้ว่าผูกหมอไว้หรือยัง ──
  let existing: { therapist_id: string | null } | null = null
  if (v.id) {
    const { data, error } = await supabase
      .from("staff_members")
      .select("therapist_id")
      .eq("id", v.id)
      .maybeSingle()
    if (error) return fail(error)
    if (!data) return { ok: false, error: "ไม่พบพนักงานคนนี้" }
    existing = data
    // ปลดสถานะหมอออกจากคนที่เคยเป็นไม่ได้ เพราะบิลและค่ามือเดิมอ้างแถวหมออยู่
    if (v.kind === "staff" && data.therapist_id) {
      return {
        ok: false,
        error: "คนนี้เป็นหมอนวดอยู่แล้ว ปลดออกไม่ได้ (บิลเดิมอ้างถึงอยู่) — ใช้ \"ลาออกแล้ว\" แทน",
      }
    }
  }

  const therapistStatus = v.isActive ? "active" : "resigned"
  let therapistId = existing?.therapist_id ?? null
  // จำไว้ว่าแถวหมอเกิดจากการกดครั้งนี้ ถ้าขั้นต่อไปพัง จะได้เก็บกวาดคืน
  let createdTherapistHere = false

  if (v.kind !== "staff") {
    if (therapistId) {
      // ชื่อต้องไม่หลุดจากกัน ไม่งั้นหน้าคิวเรียกชื่อหนึ่ง หน้าเงินอีกชื่อหนึ่ง
      const { error } = await supabase
        .from("therapists")
        .update({ name: v.name, status: therapistStatus, started_on: v.startedOn })
        .eq("id", therapistId)
      if (error) return fail(error)
    } else {
      const { data, error } = await supabase
        .from("therapists")
        .insert({ name: v.name, status: therapistStatus, started_on: v.startedOn })
        .select("id")
        .single()
      if (error) return fail(error)
      therapistId = data.id
      createdTherapistHere = true
    }
  }

  // หมอนวดล้วน: จบแค่แถว therapists ไม่มีแถวพนักงาน ไม่มีเงินเดือน
  if (v.kind === "therapist") {
    updateTag("therapists")
    refreshStaff()
    if (!v.id) await notifyStaffAdded(supabase, v, profile, false)
    return { ok: true }
  }

  const row = {
    name: v.name,
    role: v.role,
    is_active: v.isActive,
    is_part_time: v.isPartTime,
    started_on: v.startedOn,
    confirmed_on: v.confirmedOn,
    shares_package_pool: v.sharesPackagePool,
    ...(therapistId ? { therapist_id: therapistId } : {}),
  }

  const saved = v.id
    ? await supabase.from("staff_members").update(row).eq("id", v.id).select("id").single()
    : await supabase.from("staff_members").insert(row).select("id").single()

  if (saved.error) {
    // เก็บกวาดแถวหมอที่เพิ่งสร้างค้างไว้ ไม่งั้นจะมีหมอผีโผล่ในหน้าขายของ
    if (createdTherapistHere && therapistId) {
      await supabase.from("therapists").delete().eq("id", therapistId)
    }
    return fail(saved.error)
  }

  // เงินเดือน: แถว staff_pay มีอยู่แล้วเสมอจากทริกเกอร์ staff_members_pay_row
  if (v.baseSalary !== null) {
    const { error } = await supabase
      .from("staff_pay")
      .update({ base_salary: v.baseSalary })
      .eq("staff_id", saved.data.id)
    if (error) return fail(error)
  }

  if (v.kind !== "staff") updateTag("therapists")
  refreshStaff()
  if (!v.id) await notifyStaffAdded(supabase, v, profile, v.baseSalary !== null)
  return { ok: true }
}

/** หน้าที่ต้องเห็นชื่อใหม่ทันที ไม่ต้องรอ cache หมดอายุ */
function refreshStaff() {
  revalidatePath("/checkin")
  revalidatePath("/shifts")
  revalidatePath("/team")
  revalidatePath("/attendance")
  refresh()
}

/**
 * แจ้งเจ้าของร้านทางไลน์ว่ามีคนใหม่ — ส่งเฉพาะตอนเพิ่มคน ไม่ส่งทุกการแก้ไข
 *
 * ช่องทางผู้ช่วยมีโควตาเดือนละ 300 ข้อความและนับรายผู้รับ จึงส่งเท่าที่จำเป็น
 * ⚠️ ส่งไม่สำเร็จต้องไม่ทำให้การบันทึกล้ม — คนถูกเพิ่มเข้าระบบไปแล้ว
 */
async function notifyStaffAdded(
  supabase: Awaited<ReturnType<typeof createClient>>,
  v: StaffFormValue,
  profile: { full_name?: string | null; email?: string | null } | null,
  hasSalary: boolean
): Promise<void> {
  try {
    const { data } = await supabase
      .from("settings")
      .select("value")
      .eq("key", "staff_change_notify_line_ids")
      .maybeSingle()
    const ids = (data?.value ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    if (ids.length === 0) return

    const text = staffAddedLineMessage({
      name: v.name,
      kind: v.kind,
      role: v.role,
      startedOn: v.startedOn,
      confirmedOn: v.confirmedOn,
      hasSalary,
      savedBy: profile?.full_name || profile?.email || "ทีมงาน",
    })
    await Promise.all(ids.map((id) => pushLineMessage(id, text)))
  } catch (e) {
    console.error("แจ้งไลน์เรื่องพนักงานใหม่ไม่สำเร็จ", e)
  }
}

/* ---------------- เมนูบริการ ---------------- */

export async function saveService(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const id = String(formData.get("id") ?? "").trim()
  const name = String(formData.get("name") ?? "").trim()
  const price = Number(formData.get("price"))
  const commission = Number(formData.get("commission"))
  const isActive = formData.get("is_active") === "on"

  if (!name) return { ok: false, error: "กรุณากรอกชื่อเมนู" }
  if (!Number.isFinite(price) || price < 0) {
    return { ok: false, error: "ราคาไม่ถูกต้อง" }
  }
  if (!Number.isFinite(commission) || commission < 0) {
    return { ok: false, error: "ค่ามือไม่ถูกต้อง" }
  }
  if (commission > price) {
    return { ok: false, error: "ค่ามือมากกว่าราคาขาย กรุณาตรวจสอบอีกครั้ง" }
  }

  // เก็บราคาเดิมไว้ก่อนทับ เผื่อต้องย้อนดูว่าปรับราคาจากเท่าไหร่
  const payload: TablesInsert<"services"> = {
    name,
    price,
    commission,
    is_active: isActive,
  }

  if (id) {
    const { data: current } = await supabase
      .from("services")
      .select("price, commission")
      .eq("id", id)
      .single()

    if (current && (current.price !== price || current.commission !== commission)) {
      payload.price_old = current.price
      payload.commission_old = current.commission
    }
  }

  const { error } = id
    ? await supabase.from("services").update(payload).eq("id", id)
    : await supabase.from("services").insert(payload)

  if (error) return fail(error)
  updateTag("services")
  refresh()
  return { ok: true }
}

/* ---------------- ผู้ใช้ที่อนุญาต ---------------- */

export async function saveAllowedUser(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  const role = String(formData.get("role") ?? "staff")
  const fullName = String(formData.get("full_name") ?? "").trim()

  if (!email || !email.includes("@")) {
    return { ok: false, error: "กรุณากรอกอีเมลให้ถูกต้อง" }
  }
  if (!["admin", "manager", "staff"].includes(role)) {
    return { ok: false, error: "สิทธิ์ไม่ถูกต้อง" }
  }

  const { error } = await supabase
    .from("allowed_users")
    .upsert({ email, role, full_name: fullName || null }, { onConflict: "email" })

  if (error) return fail(error)

  // ถ้าคนนี้สมัครไว้แล้ว ให้ปรับ role ใน profile ตามด้วย
  await supabase.from("profiles").update({ role }).eq("email", email)

  revalidatePath("/settings")
  return { ok: true }
}

export async function removeAllowedUser(email: string): Promise<ActionResult> {
  const supabase = await createClient()

  // ต้องกรอง id เอง — admin เห็นทุกโปรไฟล์ ถ้า .single() เฉยๆ จะเจอหลายแถวแล้ว error
  const me = await getMyProfile()
  if (me?.email?.toLowerCase() === email.toLowerCase()) {
    return { ok: false, error: "ลบสิทธิ์ของตัวเองไม่ได้" }
  }

  const { error } = await supabase.from("allowed_users").delete().eq("email", email)
  if (error) return fail(error)

  revalidatePath("/settings")
  return { ok: true }
}

/* ---------------- จัดกลุ่มต้นทุน ---------------- */

const COST_TYPES = ["fixed", "variable", "onetime"] as const

export async function saveCategoryType(
  category: string,
  costType: string
): Promise<ActionResult> {
  if (!COST_TYPES.includes(costType as (typeof COST_TYPES)[number])) {
    return { ok: false, error: "ประเภทต้นทุนไม่ถูกต้อง" }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("expense_category_types")
    .upsert({ category, cost_type: costType }, { onConflict: "category" })

  if (error) return fail(error)

  revalidatePath("/settings")
  revalidatePath("/finance")
  revalidatePath("/finance/unit-economics")
  return { ok: true }
}

export async function saveExpenseCostType(
  id: string,
  costType: string
): Promise<ActionResult> {
  if (!COST_TYPES.includes(costType as (typeof COST_TYPES)[number])) {
    return { ok: false, error: "ประเภทต้นทุนไม่ถูกต้อง" }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("expenses")
    .update({ cost_type: costType })
    .eq("id", id)

  if (error) return fail(error)

  revalidatePath("/settings")
  revalidatePath("/finance")
  revalidatePath("/finance/unit-economics")
  return { ok: true }
}

/* ---------------- ตั้งค่าทั่วไป ---------------- */

/**
 * ช่องตั้งค่าที่ view ใน SQL เอาไป cast เป็นตัวเลข — ต้องกันค่าขยะที่นี่
 *
 * saveSetting เขียนลงตาราง settings ตรง ๆ โดยไม่เคยตรวจอะไรเลย ถ้าพิมพ์ผิดเป็นข้อความ
 * `value::numeric` ใน view จะพังทั้ง view:
 *   · credit_card_fee_pct → v_card_fee_daily → v_monthly_pl → หน้า /finance ล่มทั้งหน้า
 *   · min_commission_guarantee → v_therapist_daily → ค่ามือหมอทั้งระบบล่ม
 * ทั้งสอง view มีตัวกันของตัวเอง (หรือควรจะมี) แต่ตัวกันทำให้เลขเงียบ ๆ กลับไปเป็นค่าตั้งต้น
 * ซึ่งไม่ใช่เลขที่คนกรอกเห็น — จึงต้องไม่ให้ค่าขยะเข้าไปตั้งแต่แรก
 *
 * ว่างก็ไม่ให้ผ่าน: ของเดิมว่างแล้ว view พัง ไม่ใช่ "ไม่กำหนด"
 */
const NUMERIC_SETTINGS: Record<string, { label: string; max: number }> = {
  credit_card_fee_pct: { label: "ค่าธรรมเนียมบัตรเครดิต (%)", max: 100 },
  min_commission_guarantee: { label: "ประกันค่ามือขั้นต่ำ (บาท/วัน)", max: 100000 },
}

export async function saveSetting(key: string, value: string): Promise<ActionResult> {
  const rule = NUMERIC_SETTINGS[key]
  const text = value.trim()
  if (rule) {
    // regex ชุดเดียวกับที่ view ใช้ — ตัวเลขล้วน ทศนิยมได้ ติดลบไม่ได้
    if (!/^\d+(\.\d+)?$/.test(text)) {
      return { ok: false, error: `${rule.label} ต้องเป็นตัวเลขไม่ติดลบ` }
    }
    if (Number(text) > rule.max) {
      return { ok: false, error: `${rule.label} ต้องไม่เกิน ${rule.max}` }
    }
  }
  // ช่องตัวเลขเก็บแบบตัดช่องว่างแล้ว ช่องอื่นเก็บตามที่พิมพ์ (เช่น ชื่อร้านมีช่องว่างได้)
  const toSave = rule ? text : value

  const supabase = await createClient()
  const { error } = await supabase
    .from("settings")
    .upsert({ key, value: toSave }, { onConflict: "key" })

  if (error) return fail(error)
  updateTag("settings")
  refresh()
  // อัตราค่าธรรมเนียมบัตรเปลี่ยน กำไรทุกเดือนในหน้าการเงินเปลี่ยนตามทันที
  revalidatePath("/finance")
  revalidatePath("/finance/unit-economics")
  revalidatePath("/reports")
  return { ok: true }
}

/* ---------------- โปรโมชั่น ---------------- */

const PROMO_KINDS = ["promotion", "channel", "giveaway", "internal"] as const

function refreshPromo() {
  revalidatePath("/settings")
  revalidatePath("/pos")
  revalidatePath("/insights/promotions")
}

export async function savePromotion(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const id = String(formData.get("id") ?? "").trim()
  const name = String(formData.get("name") ?? "").trim()
  const kind = String(formData.get("kind") ?? "promotion")
  const isActive = formData.get("is_active") === "on"
  // % ว่าง = โปรนี้ไม่คิดส่วนลดอัตโนมัติ (เช่น ช่องทางขาย/ให้ฟรี)
  const pctRaw = String(formData.get("discount_pct") ?? "").trim()
  const discountPct = pctRaw === "" ? null : Math.round(Number(pctRaw))

  if (!name) return { ok: false, error: "กรุณากรอกชื่อโปรโมชั่น" }
  if (discountPct !== null && (!Number.isFinite(discountPct) || discountPct < 1 || discountPct > 100)) {
    return { ok: false, error: "ส่วนลด % ต้องเป็นตัวเลข 1-100" }
  }
  if (!PROMO_KINDS.includes(kind as (typeof PROMO_KINDS)[number])) {
    return { ok: false, error: "ประเภทโปรโมชั่นไม่ถูกต้อง" }
  }

  // ชื่อสองชื่อที่ต่างกันแค่ช่องว่างหรือตัวพิมพ์ (เช่น "ลด 15%" กับ "ลด15%") ให้คีย์เดียวกัน
  // ถ้าปล่อยผ่าน การจับคู่เดิมจะถูกแย่งไปเงียบๆ แล้วยอดเก่าทั้งก้อนจะย้ายไปโปรฯ ใหม่
  const key = promoKey(name)
  const { data: clash } = await supabase
    .from("promotion_aliases")
    .select("promotion_id")
    .eq("raw_key", key)
    .maybeSingle()

  if (clash?.promotion_id && clash.promotion_id !== id) {
    const { data: owner } = await supabase
      .from("promotions")
      .select("name")
      .eq("id", clash.promotion_id)
      .maybeSingle()

    return {
      ok: false,
      error: `ชื่อนี้ซ้ำกับ "${owner?.name ?? "โปรโมชั่นที่มีอยู่"}" เมื่อตัดช่องว่างและตัวพิมพ์ใหญ่-เล็กออก กรุณาใช้ชื่ออื่น`,
    }
  }

  const { data: saved, error } = id
    ? await supabase
        .from("promotions")
        .update({ name, kind, is_active: isActive, discount_pct: discountPct })
        .eq("id", id)
        .select("id")
        .single()
    : await supabase
        .from("promotions")
        .insert({ name, kind, is_active: isActive, discount_pct: discountPct })
        .select("id")
        .single()

  if (error) return fail(error)
  if (!saved) return { ok: false, error: "บันทึกไม่สำเร็จ" }

  // ชื่อมาตรฐานต้องจับคู่กับตัวเองเสมอ ไม่งั้นรายการที่บันทึกผ่าน dropdown
  // จะกลายเป็น "ยังไม่จับคู่" ทันทีที่บันทึก
  const { error: aliasError } = await supabase
    .from("promotion_aliases")
    .upsert(
      { raw_key: key, promotion_id: saved.id, sample_text: name },
      { onConflict: "raw_key" }
    )

  if (aliasError) return fail(aliasError)

  refreshPromo()
  return { ok: true }
}

/** `promotionId` = null แปลว่า "ตรวจแล้ว ข้อความนี้ไม่ใช่โปรโมชั่น" */
export async function saveAlias(
  rawKey: string,
  promotionId: string | null,
  sampleText: string
): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from("promotion_aliases")
    .upsert(
      {
        raw_key: rawKey,
        promotion_id: promotionId,
        sample_text: sampleText,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "raw_key" }
    )

  if (error) return fail(error)
  refreshPromo()
  return { ok: true }
}

/** เพิ่มของรางวัลแลกแต้ม */
export async function saveReward(input: {
  name: string
  pointsCost: number
  serviceId: string | null
}): Promise<ActionResult> {
  const supabase = await createClient()
  const name = input.name.trim()
  const pointsCost = Math.round(input.pointsCost)
  if (!name) return { ok: false, error: "กรุณากรอกชื่อรางวัล" }
  if (!Number.isFinite(pointsCost) || pointsCost < 1) {
    return { ok: false, error: "แต้มที่ใช้แลกต้องเป็นเลขมากกว่า 0" }
  }
  const { error } = await supabase.from("point_rewards").insert({
    name,
    points_cost: pointsCost,
    service_id: input.serviceId,
  })
  if (error) return fail(error)
  revalidatePath("/settings")
  return { ok: true }
}

/** เปิด/ปิดรับแลกของรางวัล */
export async function toggleReward(id: string, isActive: boolean): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from("point_rewards")
    .update({ is_active: isActive })
    .eq("id", id)
  if (error) return fail(error)
  revalidatePath("/settings")
  return { ok: true }
}
