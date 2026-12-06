# ตารางเข้างานจริงรายเดือน + เงินรายคนในหน้าทีมงาน — แผนงาน

**Goal:** เจ้าของร้านเห็น (1) ตารางเดือนเดียวที่บอกว่าใครมาจริงวันไหน วันไหน OT
วันไหนหยุดตามแผน วันไหนขาด และ (2) เงินที่แต่ละคนได้รับของเดือนนั้นในหน้าทีมงาน
ทั้งฝั่งพนักงานและฝั่งหมอ

**Architecture:** กติกา "วันนั้นของคนนั้นเป็นสถานะอะไร" อยู่ในไฟล์เดียว
`src/lib/attendance-grid.ts` เป็นฟังก์ชันบริสุทธิ์ มีเทสต์ · หน้า `/attendance`
เป็น server component ล้วน ไม่มี `"use client"` (เลี่ยงกับดักส่งค่าข้ามเส้น RSC
ที่ทำหน้า /team พัง 3 วัน) · ตัวเลขเงินทุกตัวอ่านจาก view ที่ฐานข้อมูลคิดมาแล้ว
(`v_staff_month`, `v_therapist_daily`) ห้ามคิดสูตรเงินใหม่ฝั่ง TS

**Tech Stack:** Next.js (อ่าน `node_modules/next/dist/docs/` ก่อนเขียน) ·
Supabase JS ฝั่ง server · vitest

## Global Constraints

- ห้ามเขียนสูตรเงินใน TS — เงินเดือน/OT/คอม/ค่ามือคิดใน SQL ที่เดียว
  (`sookkaya-money-formula-one-place`) ฝั่งนี้ `Number()` แล้วแสดง
- ค่ามือจ่ายจริง = `v_therapist_daily.total_income` (รวมประกัน 500/วัน + ค่ารีเควส)
  ห้าม `sum(sales.commission)`
- อ่านไม่สำเร็จ ห้ามกลายเป็น 0 เงียบ ๆ — ต้องขึ้นกรอบแดงบอกว่าอ่านไม่สำเร็จ
- ห้าม export ค่า/ฟังก์ชันจากไฟล์ `"use client"` ไปใช้ฝั่ง server
- `src/lib/nav.ts` ห้ามมี `"use client"`
- หน้าใหม่ต้องมีเมนูใน `nav.ts` หรือใส่เหตุผลใน `NO_MENU_ON_PURPOSE` ของ `nav.test.ts`
- ห้าม deploy จนเจ้าของร้านตรวจ · ห้ามติ๊กยืนยันจ่ายเงินบน production

---

## Task 1: กติกาสถานะรายวัน (ไฟล์เดียว + เทสต์)

**Files:**
- Create: `src/lib/attendance-grid.ts`
- Create: `src/lib/attendance-grid.test.ts`
- Modify: `src/lib/hr.ts` (ย้ายกติกา "ขาดงาน" ออกมาเป็น `absentDates()` แล้วเรียกใช้)

**Interfaces:**
- Produces: `absentDates({workedDates, plannedOffDates, openDays}): string[]` (จาก `hr.ts`)
- Produces: `type CellStatus = "therapist" | "worked" | "off" | "leave" | "absent" | "closed" | "future"`
- Produces: `type OtMark = "none" | "pending" | "approved"`
- Produces: `buildAttendanceGrid({month, daysInMonth, today, people, attendance, plans, overtime, openDays}): GridRow[]`
  โดย `GridRow = { personId, name, kind, role, cells, daysWorked, daysOt, daysOff, daysAbsent }`

**กติกาของช่อง (ลำดับความสำคัญจากบนลงล่าง):**
1. วันที่ยังไม่ถึง (`date > today`) → `future`
2. มีแถวเข้างาน → ลงเป็นหมอ (`therapist_id`) = `therapist` · ลงเป็นพนักงาน = `worked`
3. แผน `leave` → `leave` · แผน `off` → `off`
4. ร้านไม่เปิดวันนั้น (ไม่มีบิล) → `closed`
5. เข้าเกณฑ์ขาดงานตาม `absentDates()` → `absent`
6. ที่เหลือ → `closed` (ไม่มีข้อมูล ไม่กล่าวหาว่าขาด)

**OT:** ติดบนช่องของวันนั้น จาก `v_overtime` เฉพาะ `staff_id` (OT มีแค่ฝั่งพนักงาน)
`approved` = เข้ม · `pending` = โปร่ง · สถานะอื่นไม่ติด

- [ ] Step 1: เขียนเทสต์ล้ม `src/lib/attendance-grid.test.ts` — 6 เคส: วันอนาคต ·
  วันลงหมอกับวันลงพนักงานของคนเดียวกัน · หยุด/ลาตามแผน · ร้านปิด · ขาดงาน ·
  OT approved/pending และเคสที่ 7 "ตัวเลขขาดงานต้องเท่ากับ `summarizeWorkdays`"
- [ ] Step 2: รัน `npx vitest run src/lib/attendance-grid.test.ts` → FAIL (ไม่มีโมดูล)
- [ ] Step 3: ย้ายกติกาขาดงานใน `hr.ts` ออกเป็น `absentDates()` แล้วให้
  `summarizeWorkdays` เรียกใช้ (พฤติกรรมเดิมไม่เปลี่ยน) + เขียน `attendance-grid.ts`
- [ ] Step 4: รัน `npx vitest run src/lib/attendance-grid.test.ts src/lib/hr.test.ts` → PASS
- [ ] Step 5: commit

## Task 2: หน้า `/attendance` — ตารางเดือนของทุกคน

**Files:**
- Create: `src/app/(app)/attendance/page.tsx` (server component ล้วน)
- Modify: `src/lib/nav.ts` (เมนู "ตารางเข้างาน" หมวดผู้บริหาร `minRole: "manager"`)
- Modify: `src/app/(app)/shifts/page.tsx` + `src/app/(app)/checkin/page.tsx` (ปุ่มลิงก์ไปหน้าใหม่)

**ใครอยู่ในตาราง:** หมอที่ active ∪ พนักงานที่ active ∪ ใครก็ตามที่มีแถวเข้างาน
ในเดือนนั้น (เดือนย้อนหลังจะไม่ขาดคนที่ลาออกไปแล้ว)

**คิวรี:** `attendance` · `shift_plans` · `v_overtime` · `sales(sale_date)` สำหรับวันร้านเปิด
(ขอ `count: "exact"` มาเทียบกันโดนตัด) · `therapists` · `staff_members`

- [ ] Step 1: ด่านสิทธิ์ `getMyProfile()` + `redirect("/")` ถ้าไม่ใช่ admin/manager
- [ ] Step 2: ตารางคน × วันที่ คอลัมน์ชื่อ sticky ซ้าย · ท้ายแถวสรุป มา/OT/หยุด/ขาด
- [ ] Step 3: คำอธิบายสัญลักษณ์ + กรอบแดงเมื่ออ่านไม่สำเร็จ + แถบเลื่อนเดือน
- [ ] Step 4: เติมเมนูใน `nav.ts` แล้วรัน `npx vitest run src/lib/nav.test.ts` → PASS
- [ ] Step 5: `npx tsc --noEmit` + `npm run lint` + `npm run build` ผ่าน
- [ ] Step 6: commit

## Task 3: หน้าทีมงาน — เงินรายคนของพนักงาน + กดชื่อหมอได้

**Files:**
- Modify: `src/app/(app)/team/page.tsx`
- Modify: `src/app/(app)/team/team-table.tsx`

- [ ] Step 1: อ่าน `v_staff_month` ของเดือนนั้นในหน้า `/team` **เฉพาะเมื่อช่วงที่ดู
  เป็นเดือนเต็ม** (`isMonthView`) เพราะเงินเดือนเป็นก้อนรายเดือน ครึ่งเดือนไม่มีความหมาย
- [ ] Step 2: `TeamTable` รับ prop ใหม่ `incomeOf?: Record<string, number>` (ค่าที่
  ซีเรียลไลซ์ได้เท่านั้น ห้ามส่งฟังก์ชัน) เพิ่มคอลัมน์ "รวมรับจริง" ในตารางพนักงาน
  · ช่วงที่ไม่ใช่เดือนเต็มขึ้น "—" พร้อมคำอธิบายใต้หัวตาราง
- [ ] Step 3: อ่าน `v_staff_month` ไม่สำเร็จ → กรอบแดง ไม่โชว์คอลัมน์เป็น 0
- [ ] Step 4: ตารางหมอ: ชื่อกดได้ · หมอที่มีแถวใน `staff_members` (พี่บูม) ลิงก์ไป
  `/team/{staffId}` · หมอล้วนลิงก์ไป `/team/therapist/{therapistId}` (Task 4)
  ส่งเป็น prop `therapistLinks: Record<string, string>` (สตริงล้วน)
- [ ] Step 5: `npx vitest run src/lib/rsc-boundary.test.ts` + tsc + lint + build ผ่าน
- [ ] Step 6: commit

## Task 4: หน้ารายได้รายคนของหมอ `/team/therapist/[id]`

**Files:**
- Create: `src/app/(app)/team/therapist/[id]/page.tsx`
- Modify: `src/lib/nav.test.ts` (`NO_MENU_ON_PURPOSE` + เหตุผล)

**ข้อมูล:** `therapists` (ชื่อ) · `v_therapist_daily` รายวันของเดือน ·
`attendance` (วันลงเป็นหมอ) · `shift_plans` (วันหยุดตามแผน) ·
`v_package_commission_month` แถว `seller_kind = 'therapist'` และ `goes_to_pool` ไม่จริง
(คอมฝั่งหมอ ขายได้ใครได้คนนั้น เริ่ม 1 ธ.ค. 2569)

- [ ] Step 1: ด่านสิทธิ์เหมือน `/team/[id]` (admin + manager) · ไม่เจอหมอ → `notFound()`
- [ ] Step 2: การ์ด: วันทำงาน · บิล · ค่ามือรวม · ค่ามือ/วัน · ใช้ประกัน 500 กี่วัน ·
  ค่ารีเควส · คอมแพ็กเกจของตัวเอง
- [ ] Step 3: รายการรายวัน (วันที่ · บิล · ค่ามือ) ลิงก์ไป `/history?date=`
  พร้อมป้ายเตือนว่าคอมแพ็กเกจฝั่งหมอเริ่มนับ 1 ธ.ค. 2569
- [ ] Step 4: เติม `NO_MENU_ON_PURPOSE` แล้ว `npx vitest run src/lib/nav.test.ts` → PASS
- [ ] Step 5: tsc + lint + build + `npx vitest run` ทั้งชุด ผ่าน
- [ ] Step 6: commit

## Review Focus (จุดที่เทสต์ไม่ได้ครอบ แต่พังได้จริง)

1. เดือนที่ไม่มีใครติ๊กเข้างานเลย — ตารางต้องขึ้นว่าไม่มีข้อมูล ไม่ใช่กล่าวหาว่าทุกคนขาด
2. พี่บูม (คนเดียว สองบทบาท) ต้องมีแถวเดียวในตาราง ไม่ใช่สองแถว และวันลงเป็นหมอ
   ต้องขึ้น 💆 ไม่ใช่ ❌
3. ป้าลำดวนเริ่มงาน 12 พ.ย. — วันที่ 1–11 พ.ย. ต้องไม่ขึ้นว่าขาด
4. ช่วงที่ไม่ใช่เดือนเต็มในหน้า `/team` — คอลัมน์รวมรับจริงต้องเป็น "—" ไม่ใช่ 0
5. RLS: ถ้าวันหนึ่ง `staff_pay` ปิดสิทธิ์ manager คืน คอลัมน์รวมรับจริงต้องหายไป
   พร้อมคำอธิบาย ไม่ใช่โชว์ 0

## ตรวจก่อน deploy

`npx vitest run` ทั้งชุด · `npx tsc --noEmit` · `npm run lint` · `npm run build` ·
เปิดหน้าจริงทั้ง 3 หน้าด้วยเบราว์เซอร์บน dev server (ไม่ใช่แค่ build ผ่าน) ·
รัน `supabase/reconciliation.sql` ยืนยันไม่มีข้อตรวจใหม่ FAIL ·
`get_runtime_errors` ของ Vercel ทั้งก่อนและหลัง deploy
