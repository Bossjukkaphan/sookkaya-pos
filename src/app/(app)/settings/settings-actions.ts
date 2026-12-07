"use server"

import { revalidatePath, updateTag } from "next/cache"

import { promoKey } from "@/lib/promo"
import { NEW_ROLE_VALUE } from "@/lib/staff-roles"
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
 * เพิ่ม/แก้ไขทีมงาน — ชื่อ ตำแหน่ง และสถานะลาออก
 *
 * ตำแหน่งเก็บเป็นข้อความอิสระ ร้านตั้งชื่อตำแหน่งใหม่ได้เองโดยไม่ต้องรอแก้โค้ด
 * (staffRoleOptions จะเอาตำแหน่งที่มีอยู่จริงมาเป็นตัวเลือกให้ครั้งต่อไปเอง)
 *
 * "ลาออกแล้ว" = is_active false ไม่ใช่การลบ — ประวัติเข้างานและแผนวันหยุดยังอยู่ครบ
 * ชื่อหายจากรายการติ๊กเช็คอินและตารางจัดวันหยุดเท่านั้น
 *
 * "พาร์ทไทม์" เป็นคนละคำถามกับลาออก: ยังอยู่กับร้าน แต่ไม่ได้คาดหวังว่าจะมาทุกวัน
 * จึงไม่ถูกนับว่าขาดงานในหน้าเข้างาน และไม่ต้องลงวันหยุดล่วงหน้าให้
 */
export async function saveStaffMember(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const id = String(formData.get("id") ?? "").trim()
  const name = String(formData.get("name") ?? "").trim()
  const picked = String(formData.get("role") ?? "").trim()
  const typed = String(formData.get("role_custom") ?? "").trim()
  const role = picked === NEW_ROLE_VALUE ? typed : picked
  const status = String(formData.get("status") ?? "active")
  const isPartTime = formData.get("is_part_time") === "on"

  if (!name) return { ok: false, error: "กรุณากรอกชื่อพนักงาน" }
  if (!role) return { ok: false, error: "กรุณาระบุตำแหน่ง" }
  if (!["active", "resigned"].includes(status)) {
    return { ok: false, error: "สถานะไม่ถูกต้อง" }
  }

  const row = {
    name,
    role,
    is_active: status === "active",
    is_part_time: isPartTime,
  }
  const { error } = id
    ? await supabase.from("staff_members").update(row).eq("id", id)
    : await supabase.from("staff_members").insert(row)

  if (error) return fail(error)
  // หน้าที่โชว์รายชื่อทีมงาน — ต้องเห็นผลทันทีหลังบันทึก ไม่ต้องรอ cache หมดอายุ
  revalidatePath("/checkin")
  revalidatePath("/shifts")
  revalidatePath("/team")
  refresh()
  return { ok: true }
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
