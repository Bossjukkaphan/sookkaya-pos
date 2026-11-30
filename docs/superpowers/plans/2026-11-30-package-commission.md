# คอมมิชชั่นแพ็กเกจสมาชิก 3% — แผนลงมือ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** รู้ว่าใครเชียร์ขายแพ็กเกจสมาชิกใบไหน แล้วสรุปคอม 3% รายคนรายเดือนได้ พร้อมหน้าตรวจสอบที่เติมย้อนหลังได้

**Architecture:** เพิ่มคอลัมน์คนเชียร์สองฝั่งใน `member_topups` (หน้าบ้าน/หลังบ้าน ตั้งได้ฝั่งเดียว) · อัตรา 3% อยู่ในฟังก์ชัน SQL ที่เดียว · สองวิวสำหรับสรุปรายคนและยอดรวมรายเดือน · ต่อเข้า view รายได้รายคนของเฟส 1–2

**Tech Stack:** Next.js 16 App Router · Supabase Postgres · vitest

**Spec:** `docs/superpowers/specs/2026-11-30-package-commission-design.md`

## Global Constraints

- สูตรเงินอยู่ที่เดียว: ฟังก์ชัน `package_commission` ใน SQL · ฝั่ง TS ห้ามรู้จัก 0.03
- view ต้องมี `with (security_invoker = on)`
- ไม่แก้ policy ของ `member_topups` (เพิ่มคอลัมน์ไม่เปลี่ยนสิทธิ์ระดับแถว)
- ห้ามเดาคนเชียร์จากเวลา/คิว — คนเลือกเท่านั้น
- ระบุคนเชียร์ย้อนหลังได้ไม่จำกัดเดือน (ตรงกับกติกาเดิมของใบเติมเงิน)
- ประตูก่อน commit: `export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH"` แล้ว
  `npx tsc --noEmit && npx eslint src/ && npx vitest run` (+ `npm run build` เมื่อแตะ page/route)
  · eslint มี warning เดิม 2 ตัว ปล่อยไว้

## Review Focus

1. **ใบที่ไม่มีคนเชียร์** ต้องไม่หายจากยอดรวม และต้องไม่ถูกนับเป็นคอมของใคร
2. **คนที่เป็นสองบทบาท (บูม)** ขายฝั่งไหนก็ต้องนับครั้งเดียว ไม่ซ้ำ ไม่หาย
3. **ลบใบเติมเงิน / แก้ยอดเงินสด** คอมต้องขยับตามทันที ไม่มีค่าค้างเก่า
4. **numeric มาเป็นสตริง** การบวกยอดรายคนต้องไม่กลายเป็นการต่อสตริง
5. **ตั้งคนเชียร์เป็นคนที่ลาออกไปแล้ว / หมอที่ปิดไปแล้ว** ต้องยังสรุปได้ ไม่พัง

---

### Task 1: คอลัมน์ สูตร และวิวสรุป

**Files:**
- Create: `supabase/migrations/20261201120000_package_commission.sql`

**Interfaces:**
- Produces: `member_topups.sold_by_staff_id` · `member_topups.sold_by_therapist_id` ·
  `public.package_commission(numeric)` · `public.v_package_commission_month`
  (`month, seller_kind, seller_id, seller_name, topups, sold_amount, commission`) ·
  `public.v_package_month_totals`
  (`month, topups, sold_amount, commission_pool, unassigned_topups, unassigned_amount, unassigned_commission`)

- [ ] **Step 1: เขียน migration ตามสเปกข้อ 3**

คอลัมน์ + check ห้ามสองฝั่ง + index สองตัว · ฟังก์ชัน 3% · สองวิว (`security_invoker = on`)
· `v_package_commission_month` union สองฝั่ง (staff / therapist) โดย join ชื่อจากตารางคน
· `v_package_month_totals` คิดยอดรวมทั้งเดือนและยอดที่ยังไม่ระบุคนเชียร์

- [ ] **Step 2: apply migration ผ่าน MCP `apply_migration`**

Expected: สำเร็จ

- [ ] **Step 3: พิสูจน์กับข้อมูลจริง (154 ใบ · พ.ย. 28 ใบ 135,360 ฿)**

1. `select * from v_package_month_totals where month = '2026-11-01'`
   Expected: `topups = 28`, `sold_amount = 135360`, `commission_pool = 4061`,
   `unassigned_*` เท่ากับยอดทั้งหมด (ยังไม่มีใครถูกระบุ)
2. `select count(*) from v_package_commission_month`
   Expected: 0 แถว (ยังไม่มีใบไหนมีคนเชียร์)
3. ใน DO block ที่ raise ให้ rollback: ตั้งคนเชียร์ให้ 3 ใบ (หน้าบ้าน 2 / หลังบ้าน 1)
   Expected: `v_package_commission_month` ได้ 2 แถว ยอดคอมรวม = 3% ของยอดสามใบนั้น
   และ `unassigned_amount` ลดลงเท่ากับยอดสามใบนั้นพอดี
4. ใน DO block เดียวกัน: ตั้งทั้งสองฝั่งในใบเดียว
   Expected: ละเมิด check `member_topups_one_seller`

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261201120000_package_commission.sql docs/superpowers/specs/2026-11-30-package-commission-design.md docs/superpowers/plans/2026-11-30-package-commission.md
git commit -m "feat(db): package seller columns, 3% commission formula and monthly views"
```

---

### Task 2: ตรรกะฝั่ง TS (ไม่มีสูตรเงิน)

**Files:**
- Create: `src/lib/package-commission.ts`
- Test: `src/lib/package-commission.test.ts`

**Interfaces:**
- Produces:
  - `export type SellerKind = "reception" | "therapist"`
  - `export type SellerRow = { seller_kind: string; seller_id: string; seller_name: string | null; topups: number; sold_amount: number; commission: number }`
  - `export function sellerLabel(kind: string): string`
  - `export function splitSellers(rows: SellerRow[]): { reception: SellerRow[]; therapist: SellerRow[]; receptionTotal: number; therapistTotal: number }`
  - `export type SellerOption = { kind: SellerKind; id: string; name: string; worked: boolean }`
  - `export function sellerOptions(input: { staff: { id: string; name: string }[]; therapists: { id: string; name: string }[]; workedStaffIds: string[]; workedTherapistIds: string[] }): SellerOption[]`

- [ ] **Step 1: เขียนเทสต์ให้แดงก่อน**

```ts
describe("sellerLabel", () => {
  it("สองฝั่ง + ค่าแปลกหน้า", () => {
    expect(sellerLabel("reception")).toBe("หน้าบ้าน")
    expect(sellerLabel("therapist")).toBe("หลังบ้าน")
    expect(sellerLabel("weird")).toBe("weird")
  })
})

describe("splitSellers", () => {
  const r = (kind: string, id: string, name: string | null, commission: number): SellerRow =>
    ({ seller_kind: kind, seller_id: id, seller_name: name, topups: 1, sold_amount: commission * 100 / 3, commission })
  it("แยกสองกลุ่ม เรียงคอมมากก่อน และรวมยอดแต่ละกลุ่ม", () => {
    const out = splitSellers([
      r("reception", "a", "กี้", 150),
      r("therapist", "t1", "หมอเอ", 300),
      r("reception", "b", "บูม", 450),
    ])
    expect(out.reception.map((x) => x.seller_name)).toEqual(["บูม", "กี้"])
    expect(out.receptionTotal).toBe(600)
    expect(out.therapistTotal).toBe(300)
  })
  it("numeric ที่มาเป็นสตริงต้องบวกเป็นเลข", () => {
    const rows = [
      { seller_kind: "reception", seller_id: "a", seller_name: "กี้", topups: 1, sold_amount: 0, commission: "150" as unknown as number },
      { seller_kind: "reception", seller_id: "b", seller_name: "บูม", topups: 1, sold_amount: 0, commission: "150" as unknown as number },
    ]
    expect(splitSellers(rows).receptionTotal).toBe(300)
  })
  it("ลิสต์ว่าง = ศูนย์ทั้งคู่", () => {
    const out = splitSellers([])
    expect(out).toEqual({ reception: [], therapist: [], receptionTotal: 0, therapistTotal: 0 })
  })
  it("ชื่อหาย = ไม่โชว์ช่องว่าง", () => {
    expect(splitSellers([r("therapist", "t", null, 30)]).therapist[0].seller_name).toBe(null)
  })
})

describe("sellerOptions", () => {
  it("คนที่เข้างานวันนั้นขึ้นก่อน และไม่ซ้ำกับลิสต์ท้าย", () => {
    const out = sellerOptions({
      staff: [{ id: "s1", name: "กี้" }, { id: "s2", name: "เค้ก" }],
      therapists: [{ id: "t1", name: "หมอเอ" }],
      workedStaffIds: ["s2"],
      workedTherapistIds: ["t1"],
    })
    expect(out.filter((o) => o.worked).map((o) => o.id)).toEqual(["s2", "t1"])
    expect(out.map((o) => o.id)).toEqual(["s2", "t1", "s1"])
  })
  it("ไม่มีใครเข้างาน = คืนทุกคนตามลำดับเดิม", () => {
    const out = sellerOptions({ staff: [{ id: "s1", name: "กี้" }], therapists: [], workedStaffIds: [], workedTherapistIds: [] })
    expect(out).toEqual([{ kind: "reception", id: "s1", name: "กี้", worked: false }])
  })
})
```

- [ ] **Step 2: รันให้เห็นแดง**

Run: `npx vitest run src/lib/package-commission.test.ts`
Expected: FAIL — หาไฟล์ไม่เจอ

- [ ] **Step 3: เขียน `src/lib/package-commission.ts` ให้ผ่าน** (ห้ามมี 0.03)

- [ ] **Step 4: รันให้เขียว**

Run: `npx vitest run src/lib/package-commission.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/package-commission.ts src/lib/package-commission.test.ts
git commit -m "feat: package seller grouping and option ordering with tests"
```

---

### Task 3: หน้าตรวจสอบ `/packages`

**Files:**
- Create: `src/app/(app)/packages/page.tsx`
- Create: `src/app/(app)/packages/seller-actions.ts`
- Create: `src/app/(app)/packages/seller-picker.tsx`
- Modify: `src/lib/nav.ts` (+ `/packages` หมวด "ผู้บริหาร" `minRole: "manager"`)
- Modify: `src/types/database.ts` (regenerate ด้วย MCP)

**Interfaces:**
- Consumes: วิวทั้งสองจาก Task 1 · `splitSellers`/`sellerLabel`/`sellerOptions` จาก Task 2
- Produces: `setTopupSeller(topupId: string, seller: { kind: "reception" | "therapist"; id: string } | null): Promise<Result>`

- [ ] **Step 1: อ่านคู่มือ Next ที่เกี่ยวข้อง**

อ่าน `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md`
ส่วน search params
Expected: ยืนยัน `searchParams` เป็น Promise ต้อง await

- [ ] **Step 2: เขียน `setTopupSeller`**

ด่าน `admin`/`manager` → ไม่ใช่: `'ไม่มีสิทธิ์แก้คนเชียร์ขาย'` ·
`null` = ล้างทั้งสองคอลัมน์ · ตั้งฝั่งหนึ่งต้องล้างอีกฝั่งในคำสั่งเดียวกัน
(ไม่งั้นจะชน check ถ้าใบนั้นเคยตั้งอีกฝั่งไว้) · บันทึก `edited_by`/`edited_at` ·
`.select("id")` แล้วถ้า 0 แถว → `'แก้ไม่สำเร็จ — สิทธิ์ไม่พอหรือใบนี้ถูกลบไปแล้ว'` ·
revalidate `/packages` `/members` `/team`

- [ ] **Step 3: เขียนหน้า + ตัวเลือกคนเชียร์**

`minRole` manager (ไม่ใช่ → `redirect("/")`) · pager เดือน · สี่ตัวเลขตามสเปก 6.1
(ยอดที่ยังไม่ระบุ > 0 → การ์ดสีเหลือง) · ตารางหน้าบ้าน/หลังบ้าน ·
รายการใบทุกใบของเดือนพร้อม `SellerPicker` (client component) ที่เสนอคนเข้างานวันนั้นก่อน
· อ่าน `attendance` ของเดือนนั้นครั้งเดียวแล้วแจกให้แต่ละแถว (ไม่ยิงต่อแถว)

- [ ] **Step 4: ประตูครบ**

Run: `npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build`
Expected: ผ่านหมด

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: monthly package commission audit page with retroactive seller assignment"
```

---

### Task 4: ต่อเข้าฟอร์มเติมเงินและหน้ารายได้รายคน

**Files:**
- Create: `supabase/migrations/20261201130000_package_commission_into_staff_month.sql`
- Modify: `src/app/(app)/members/member-actions.ts` (รับคนเชียร์ตอนสร้างใบ)
- Modify: `src/app/(app)/members/topup-form.tsx` (ช่องเลือกคนเชียร์)
- Modify: `src/app/(app)/members/page.tsx` (ส่งลิสต์คน + คนเข้างานวันนี้)
- Modify: `src/app/(app)/team/[id]/page.tsx` (StatCard + บรรทัดคอมแพ็กเกจ)

**Interfaces:**
- Produces: `v_staff_month_days.package_days` · `v_staff_month.package_commission`
  (รวมอยู่ใน `total_income`)

- [ ] **Step 1: เขียน migration (drop + create สองวิว เหมือนเฟส 2)**

`package_days` / `package_commission` คิดจากทั้งสองฝั่งของคนคนเดียวตามสเปก 3.4
· `staff_salary_expected` **ไม่แตะ**

- [ ] **Step 2: apply + พิสูจน์**

ใน DO block ที่ rollback: ตั้งคนเชียร์ให้ใบของบูมฝั่งหมอหนึ่งใบ และฝั่งพนักงานหนึ่งใบ
Expected: `v_staff_month.package_days = 2` และ `package_commission` = 3% ของสองใบรวมกัน
(นับครั้งเดียวต่อใบ) · `total_income` เพิ่มขึ้นเท่ากับ `package_commission` พอดี
· `staff_salary_expected` ของเดือนนั้น **ไม่เปลี่ยน**

- [ ] **Step 3: regenerate types แล้วต่อหน้าจอ**

ฟอร์มเติมเงิน: `<select name="sold_by">` ค่าเป็น `"reception:<id>"` / `"therapist:<id>"` / `""`
· `createTopup` แปลงค่านั้นเป็นคอลัมน์ที่ถูกฝั่ง (ค่าที่พาร์สไม่ได้ = ไม่ระบุ ไม่ใช่ error)
· `/team/[id]` เพิ่ม StatCard + บรรทัดในการ์ดเงินเดือน

- [ ] **Step 4: ประตูครบ**

Run: `npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build`
Expected: ผ่านหมด

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: record who sold a package at top-up time and show it in per-person income"
```

---

### Task 5: ด่านกระทบยอดและขึ้น production

**Files:**
- Modify: `supabase/reconciliation.sql`

- [ ] **Step 1: เพิ่มสี่ check ตามสเปกข้อ 7**

- [ ] **Step 2: รันทั้งสี่กับฐานข้อมูลจริง**

Expected: ทุกตัวได้ 0

- [ ] **Step 3: พิสูจน์ว่าด่านมีฟัน**

กลายพันธุ์ `package_month_totals_mismatch` (เช่นตัดยอดที่ยังไม่ระบุออกจากสมการ)
Expected: นับได้ > 0 แล้วเปลี่ยนกลับ

- [ ] **Step 4: Commit + deploy**

```bash
git add supabase/reconciliation.sql && git commit -m "test(db): reconciliation checks for package commission"
npx vercel deploy --prod --yes
```
(รัน deploy แบบ background — เกิน 120 วินาที)
Expected: deploy สำเร็จ · `/packages` `/overtime` `/members` `/team` ตอบ 307 ไม่ใช่ 500
