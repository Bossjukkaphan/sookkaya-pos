# เฟส 1 — ล็อกเงินเดือน + วันละหนึ่งบทบาท + หน้ารายได้รายคน (แผนลงมือ)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ย้ายเงินเดือนไปตารางที่อ่านได้เฉพาะเจ้าของร้าน ผูกระเบียนพนักงานกับระเบียนหมอของพี่บูม บังคับวันละหนึ่งบทบาท และสร้างหน้าสรุปรายได้รายคนรายเดือน

**Architecture:** สูตรเงินอยู่ใน view ชั้นเดียว (`v_staff_month_days` → `v_staff_month`) ฝั่ง TypeScript อ่านไปแสดงเฉยๆ ไม่คำนวณซ้ำ · สิทธิ์บังคับที่ RLS ของ `staff_pay` แล้วให้ view ชั้นบนสืบทอดผ่าน `security_invoker` · กติกาวันละหนึ่งบทบาทอยู่ใน trigger ของ `attendance` ไม่ใช่ในหน้าจอ

**Tech Stack:** Next.js 16 App Router · Supabase Postgres (project `jrioyrmicioqammeevgh`) · vitest · Vercel

**Spec:** `docs/superpowers/specs/2026-11-30-staff-pay-privacy-and-dual-role-design.md`

## Global Constraints

- ตัวหารเงินเดือน **÷ 30 ทุกเดือน** ไม่ว่าเดือนนั้นมีกี่วัน · `daily_rate = round(base_salary / 30)`
- `net_salary` ใช้ `greatest(..., 0)` เสมอ ห้ามติดลบ
- **ห้ามแตะ `v_therapist_daily`** และสูตรค่ามือทั้งหมด
- **ห้ามแก้ประวัติเข้างานเดิม ยกเว้นแถวเดียว** — แถวรีเซปของบูมวันที่ `2026-11-08`
  (`attendance.id = cac00d28-9be7-48ba-9ae3-ef8b13868852`) ที่เจ้าของร้านสั่งให้ลบ (Task 2)
- ห้ามสร้าง policy `assistant_readonly` บน `staff_pay`
- view ทั้งสองตัวต้องมี `with (security_invoker = on)`
- สูตรเงินเขียนที่เดียวใน view เท่านั้น ห้ามคำนวณซ้ำใน TypeScript
- ข้อความ error จาก trigger เป็นภาษาไทยที่ผู้ใช้อ่านรู้เรื่อง แอปส่ง `error.message` ขึ้นจอตรงๆ
- ก่อน commit ทุกครั้ง: `export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH"` แล้ว `npx tsc --noEmit && npx eslint src/ && npx vitest run` (เพิ่ม `npm run build` เมื่อแตะ page/route) · ถ้า tsc ฟ้อง LayoutRoutes/validator ให้ `rm -rf .next` ก่อน · eslint มี warning เดิม 2 ข้อใน `payments.test.ts` ปล่อยไว้
- migration ยิงผ่าน MCP `apply_migration` ที่ project `jrioyrmicioqammeevgh` และต้อง commit ไฟล์ใน `supabase/migrations/` ด้วยชื่อเดียวกัน

## Review Focus

จุดที่สเปกบอกเป็นนัยแต่ไม่มี task ไหนทดสอบโดยธรรมชาติ — แต่ละข้อถูกผูกเทสต์ไว้ใน task ที่เป็นเจ้าของโค้ดแล้ว

1. **พนักงานที่ไม่ได้เป็นหมอ (`therapist_id is null`)** — `therapist_days` ต้องเป็น 0 และ `commission` เป็น 0 ไม่ใช่ null หรือ view พัง (Task 3)
2. **`base_salary = 0`** — ซึ่งเป็นสถานะจริงของทุกคนตอนนี้ · `net_salary` = 0 และหน้าต้องขึ้นคำเตือนว่า "ยังไม่ได้ตั้งเงินเดือน" ไม่ใช่โชว์ 0 ให้เข้าใจผิดว่าคำนวณแล้ว (Task 3 + Task 5)
3. **`manager` เปิดหน้ารายได้รายคน** — ต้องเห็นวันทำงานกับค่ามือ ไม่ใช่หน้าว่างเปล่า และต้องไม่เห็นเงินเดือน (Task 5)
4. **เดือนที่คนนั้นไม่ได้มาทำงานเลย** — view ไม่มีแถว หน้าต้องขึ้น "ไม่มีข้อมูลเดือนนี้" ไม่ใช่พังหรือโชว์เดือนอื่น (Task 5)
5. **กดเช็คอินฝั่งที่ถูกล็อก** — ต้องเห็นข้อความไทยจาก trigger ไม่ใช่ error ดิบของ Postgres (Task 2 + Task 6)

---

## โครงไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `supabase/migrations/20261130100000_staff_pay_and_dual_role.sql` | ตาราง `staff_pay` + RLS + ย้ายข้อมูล + `staff_members.therapist_id` + ผูกบูม |
| `supabase/migrations/20261130110000_attendance_one_role_per_day.sql` | trigger กันสองบทบาทในวันเดียว |
| `supabase/migrations/20261130120000_staff_month_views.sql` | `v_staff_month_days`, `v_staff_month`, `staff_salary_expected()` |
| `supabase/migrations/20261130130000_drop_staff_base_salary.sql` | ทิ้งคอลัมน์เก่า (ยิงหลัง deploy โค้ดแล้วเท่านั้น) |
| `src/app/(app)/team/staff-actions.ts` | เขียนเงินเดือนลง `staff_pay` · ด่านสิทธิ์เหลือ `admin` |
| `src/app/(app)/team/staff-salary-card.tsx` | รับ `base_salary` จาก `staff_pay` |
| `src/app/(app)/team/page.tsx` | การ์ดเงินเดือนเฉพาะ admin · ชื่อคนกดได้ |
| `src/app/(app)/team/[id]/page.tsx` | **ใหม่** — หน้ารายได้รายคนรายเดือน |
| `src/app/(app)/team/[id]/month-nav.tsx` | **ใหม่** — เลื่อนเดือนก่อน/ถัดไป |
| `src/lib/staff-month.ts` | **ใหม่** — ตรรกะ TS ล้วน: ช่วงเดือน, ปฏิทินบทบาทรายวัน, การล็อกฝั่งบนหน้าเช็คอิน |
| `src/lib/staff-month.test.ts` | **ใหม่** — เทสต์ของไฟล์ข้างบน |
| `src/app/(app)/commission/payout-amounts.ts` | เรียก `staff_salary_expected()` แทนการบวก `base_salary` เอง |
| `src/app/(app)/checkin/page.tsx` | โหลด `therapist_id` ของพนักงานเพิ่ม |
| `src/app/(app)/checkin/checkin-list.tsx` | ล็อกอีกฝั่งพร้อมเหตุผล |
| `supabase/reconciliation.sql` | ด่านตรวจใหม่ 4 ข้อ |

`src/lib/staff-month.ts` แยกออกมาเพราะเป็นตรรกะเดียวที่ทั้งหน้ารายได้และหน้าเช็คอินใช้ร่วมกัน และเป็นส่วนเดียวในเฟสนี้ที่เทสต์ด้วย vitest ได้จริง (ที่เหลือเป็น SQL ซึ่งตรวจด้วย `reconciliation.sql`)

---

### Task 1: ตาราง `staff_pay` + ผูกตัวตน

**Files:**
- Create: `supabase/migrations/20261130100000_staff_pay_and_dual_role.sql`

**Interfaces:**
- Produces: ตาราง `public.staff_pay(staff_id uuid pk, base_salary numeric, updated_at timestamptz, updated_by text)` · คอลัมน์ `public.staff_members.therapist_id uuid unique` · policy ชื่อ `staff_pay_admin`

- [ ] **Step 1: เขียน migration**

เนื้อหาตามสเปกหัวข้อ "1. ตาราง `staff_pay`" และ "2. ผูกสองตัวตน" — ตาราง + `enable row level security` + policy `staff_pay_admin` (`for all to authenticated using (app_role() = 'admin') with check (app_role() = 'admin')`) + `insert into staff_pay select id, coalesce(base_salary, 0) from staff_members` + `alter table staff_members add column therapist_id uuid unique references therapists(id)`

**ห้ามใส่ `drop column base_salary` ใน migration นี้** — การทิ้งคอลัมน์อยู่ Task 7 หลัง deploy โค้ดแล้ว ถ้าทิ้งตอนนี้หน้า `/commission` บน production จะพังทันที

ผูกบูมด้วยการค้นชื่อ ไม่ใช่ id ฝั่งพนักงาน และต้องไม่ล้มถ้าหาไม่เจอ:

```sql
update public.staff_members
set therapist_id = '04b172e3-e506-43d4-b56c-a4691795ae8b'
where name = 'บูม รีเซฟชั่น';
```

- [ ] **Step 2: ยิง migration ผ่าน MCP `apply_migration`** (project `jrioyrmicioqammeevgh`)

- [ ] **Step 3: ตรวจผลด้วย `execute_sql`**

```sql
select
  (select count(*) from public.staff_pay) as pay_rows,
  (select count(*) from public.staff_members) as staff_rows,
  (select count(*) from public.staff_members where therapist_id is not null) as linked,
  (select therapist_id from public.staff_members where name = 'บูม รีเซฟชั่น') as boom_link;
```

Expected: `pay_rows = staff_rows` · `linked = 1` · `boom_link = 04b172e3-e506-43d4-b56c-a4691795ae8b`

- [ ] **Step 4: ตรวจว่า policy ไม่มี `assistant_readonly`**

```sql
select policyname, roles::text from pg_policies
where schemaname='public' and tablename='staff_pay';
```

Expected: มีแถวเดียวชื่อ `staff_pay_admin` roles `{authenticated}`

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261130100000_staff_pay_and_dual_role.sql && git commit -m "feat(db): staff_pay table locked to admin + link staff to therapist record"
```

---

### Task 2: trigger วันละหนึ่งบทบาท

**Files:**
- Create: `supabase/migrations/20261130110000_attendance_one_role_per_day.sql`

**Interfaces:**
- Consumes: `staff_members.therapist_id` (Task 1)
- Produces: function `public.attendance_one_role_per_day()` + trigger `attendance_one_role` บน `public.attendance` (before insert or update, for each row)

- [ ] **Step 1: เขียน migration — ล้างข้อมูลที่ชนก่อน แล้วค่อยเปิด trigger**

ต้องลบแถวที่ชนออกก่อนในไฟล์เดียวกัน ไม่งั้นข้อมูลเก่าจะค้างผิดกติกาตลอดไป
และด่านตรวจบัญชีจะต้องมีข้อยกเว้นไปเรื่อยๆ

เปิดไฟล์ด้วยคอมเมนต์ที่จดสิ่งที่กำลังจะหายไป ให้ตามรอยได้ใน git:

```sql
-- เจ้าของร้านสั่ง 30 พ.ย. 2569: วันที่ลงสองบทบาทให้เก็บตำแหน่งที่ได้เงินมากกว่าไว้
-- 8 พ.ย. 2569 พี่บูม — ฝั่งหมอได้ค่ามือจริง 600 ฿ (2 เคส) มากกว่าฝั่งรีเซปที่ได้มากสุด
-- 500 ฿ (15,000 ÷ 30) จึงเก็บฝั่งหมอ ลบฝั่งรีเซป
--
-- แถวที่ลบ (จดไว้เพราะไม่มีที่อื่นเก็บแล้ว):
--   id          cac00d28-9be7-48ba-9ae3-ef8b13868852
--   staff_id    eb2ba498-2f60-4316-9a53-4c422669e8bd (บูม รีเซฟชั่น)
--   เข้า 09:37:48 · ออก 21:17:44 (เวลาไทย) · created_by 'ผู้จัดการ'
--
-- ปลอดภัย: ไม่มีตารางไหนมี FK ชี้มาที่ attendance (ตรวจ pg_constraint แล้วว่าง) ·
-- ค่ามือ 600 ฿ ไม่ขยับเพราะอยู่ที่แถวหมอซึ่งยังอยู่ · เงินเดือนทุกคนยังเป็น 0 จึงไม่มี
-- เงินที่จ่ายไปแล้วเปลี่ยนค่า
delete from public.attendance
where id = 'cac00d28-9be7-48ba-9ae3-ef8b13868852';
```

จากนั้นใส่ฟังก์ชันและ trigger ตามสเปกหัวข้อ "3. วันละหนึ่งบทบาท" ทุกบรรทัด รวมถึงข้อความ error ภาษาไทยสองอัน (`'วันนี้ลงเป็นหมอไว้แล้ว เลือกได้วันละหนึ่งบทบาท'` และ `'วันนี้ลงเป็นพนักงานต้อนรับไว้แล้ว เลือกได้วันละหนึ่งบทบาท'`) และ `a.id is distinct from new.id` ที่ทำให้การ update แถวเดิมไม่ชนตัวเอง

- [ ] **Step 2: ยิง migration ผ่าน MCP `apply_migration`**

- [ ] **Step 3: ทดสอบว่า trigger ปัดตกจริง — ต้องได้ error ภาษาไทย**

รันผ่าน `execute_sql` (วันที่อนาคตที่ยังไม่มีข้อมูล จะได้ไม่แตะของจริง):

```sql
begin;
insert into public.attendance (work_date, therapist_id)
values ('2027-01-01', '04b172e3-e506-43d4-b56c-a4691795ae8b');
insert into public.attendance (work_date, staff_id)
select '2027-01-01', id from public.staff_members where name = 'บูม รีเซฟชั่น';
rollback;
```

Expected: คำสั่งที่สองล้มด้วยข้อความ `วันนี้ลงเป็นหมอไว้แล้ว เลือกได้วันละหนึ่งบทบาท`

- [ ] **Step 4: ทดสอบทางกลับ และทดสอบว่าคนที่ไม่ได้ผูกตัวตนไม่โดนขวาง**

```sql
begin;
insert into public.attendance (work_date, staff_id)
select '2027-01-02', id from public.staff_members where name = 'บูม รีเซฟชั่น';
insert into public.attendance (work_date, therapist_id)
values ('2027-01-02', '04b172e3-e506-43d4-b56c-a4691795ae8b');
rollback;

begin;
insert into public.attendance (work_date, staff_id)
select '2027-01-03', id from public.staff_members where name = 'กี้ รีเซฟชั่น';
insert into public.attendance (work_date, therapist_id)
values ('2027-01-03', 'b97f229a-f487-4298-b74c-26fe0f8366d8');
rollback;
```

Expected: ชุดแรกคำสั่งที่สองล้มด้วยข้อความ `วันนี้ลงเป็นพนักงานต้อนรับไว้แล้ว เลือกได้วันละหนึ่งบทบาท` · **ชุดที่สองผ่านทั้งสองคำสั่ง** (กี้ไม่ได้ผูกกับหมอ รันไม่ควรโดนขวาง)

- [ ] **Step 5: ตรวจว่าข้อมูลสะอาดทั้งฐานแล้ว ไม่มีวันไหนชนสองบทบาทเหลืออยู่**

```sql
-- 8 พ.ย. ต้องเหลือเฉพาะแถวหมอของบูม
select a.id, a.therapist_id, a.staff_id
from public.attendance a
join public.staff_members sm on sm.name = 'บูม รีเซฟชั่น'
where a.work_date = '2026-11-08'
  and (a.staff_id = sm.id or a.therapist_id = sm.therapist_id);

-- ทั้งฐานต้องไม่เหลือวันที่ชนเลยสักวัน
select count(*) as violations
from public.attendance a
join public.staff_members sm on sm.id = a.staff_id
join public.attendance t on t.therapist_id = sm.therapist_id
                        and t.work_date = a.work_date
where sm.therapist_id is not null;
```

Expected: คิวรีแรกคืนแถวเดียวที่มี `therapist_id` ไม่ null และ `staff_id` เป็น null ·
คิวรีที่สอง `violations = 0`

- [ ] **Step 6: ตรวจว่าค่ามือของ 8 พ.ย. ไม่ขยับ**

```sql
select total_income from public.v_therapist_daily
where therapist_id = '04b172e3-e506-43d4-b56c-a4691795ae8b' and work_date = '2026-11-08';
```

Expected: `600` — เท่าเดิมเป๊ะ การลบแถวรีเซปต้องไม่แตะเงินที่จ่ายไปแล้ว

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261130110000_attendance_one_role_per_day.sql && git commit -m "feat(db): enforce one role per person per day, keep higher-paying role on 8 Nov"
```

---

### Task 3: view สรุปรายเดือน + ฟังก์ชันยอดรวมเงินเดือน

**Files:**
- Create: `supabase/migrations/20261130120000_staff_month_views.sql`

**Interfaces:**
- Consumes: `staff_pay`, `staff_members.therapist_id` (Task 1) · `public.v_therapist_daily(work_date date, therapist_id uuid, total_income numeric, status text)` ที่มีอยู่เดิม
- Produces:
  - `public.v_staff_month_days(staff_id uuid, name text, role text, therapist_id uuid, month date, reception_days bigint, therapist_days bigint, commission numeric, guarantee_days bigint)` — ทุกคนที่ล็อกอินอ่านได้
  - `public.v_staff_month(... ทุกคอลัมน์ของ v_staff_month_days ..., base_salary numeric, daily_rate numeric, salary_deduction numeric, net_salary numeric, total_income numeric)` — คืนศูนย์แถวให้คนที่ไม่ใช่ admin
  - `public.staff_salary_expected(p_month date) returns numeric` — admin + manager เรียกได้

- [ ] **Step 1: เขียน migration**

ใช้ SQL ของ view ทั้งสองตัวจากสเปกหัวข้อ "4. สูตรเงินเดือน" ทุกบรรทัด (รวม `with (security_invoker = on)` ทั้งสองตัว) และฟังก์ชันจากหัวข้อ "5. ยอดรวมสำหรับกล่องยืนยันการจ่าย" ทุกบรรทัด (รวมด่าน `if app_role() not in ('admin','manager') then raise exception`)

- [ ] **Step 2: ยิง migration ผ่าน MCP `apply_migration`**

- [ ] **Step 3: ตรวจว่า view ตรงกับการนับดิบ — ครอบคลุม Review Focus ข้อ 1**

เทียบ view กับคิวรีดิบแทนการตรึงตัวเลข เพราะเดือน พ.ย. ยังไม่ปิด ตัวเลขขยับได้ทุกวัน
(ณ 30 พ.ย. 2569 พี่บูมลงเป็นหมอไปแล้ว 7 วัน: 8, 15, 22, 23, 24, 28, 29 — เลขนี้ยังโตได้)

```sql
select v.name, v.therapist_days, raw.days as raw_days,
       v.commission, raw.income as raw_income,
       v.therapist_days = raw.days and v.commission = raw.income as matches
from public.v_staff_month_days v
join lateral (
  select count(*) as days,
         coalesce((select sum(d.total_income) from public.v_therapist_daily d
                   where d.therapist_id = v.therapist_id
                     and date_trunc('month', d.work_date)::date = v.month), 0) as income
  from public.attendance a
  where v.therapist_id is not null
    and a.therapist_id = v.therapist_id
    and date_trunc('month', a.work_date)::date = v.month
) raw on true
where v.month = '2026-11-01' and v.name in ('บูม รีเซฟชั่น', 'กี้ รีเซฟชั่น')
order by v.name;
```

Expected: `matches = true` ทั้งสองแถว · `กี้ รีเซฟชั่น` ต้องได้ **`therapist_days = 0` และ `commission = 0`** (ไม่ได้ผูกกับหมอ ต้องเป็นศูนย์ ไม่ใช่ null และ view ต้องไม่พัง)

- [ ] **Step 4: ตรวจชั้นเงินเดือน — `base_salary = 0` และสูตรหักไม่ติดลบ**

```sql
-- สถานะจริงตอนนี้: ทุกคน base_salary = 0
select name, base_salary, daily_rate, salary_deduction, net_salary,
       net_salary = 0 and daily_rate = 0 as zero_ok
from public.v_staff_month where month = '2026-11-01';

-- ตั้งเงินเดือนชั่วคราวเพื่อพิสูจน์สูตร แล้วย้อนกลับ
begin;
update public.staff_pay set base_salary = 15000
  where staff_id = (select id from public.staff_members where name = 'บูม รีเซฟชั่น');
select daily_rate, therapist_days, salary_deduction, net_salary, total_income,
       daily_rate = 500
   and salary_deduction = daily_rate * therapist_days
   and net_salary = greatest(15000 - salary_deduction, 0)
   and total_income = net_salary + commission as formula_ok
from public.v_staff_month where month = '2026-11-01' and name = 'บูม รีเซฟชั่น';
rollback;

-- สูตรต้องไม่ให้ค่าติดลบแม้เงินเดือนน้อยกว่ายอดหัก
begin;
update public.staff_pay set base_salary = 300
  where staff_id = (select id from public.staff_members where name = 'บูม รีเซฟชั่น');
select net_salary from public.v_staff_month
where month = '2026-11-01' and name = 'บูม รีเซฟชั่น';
rollback;
```

Expected: ชุดแรก `zero_ok = true` ทุกแถว · ชุดที่สอง `daily_rate = 500` และ `formula_ok = true` · ชุดที่สาม `net_salary = 0` ไม่ใช่ค่าติดลบ (`round(300/30) = 10`, หัก `10 × 7 = 70`, แต่ถ้าวันหมอโตจนเกิน 300 ก็ยังต้องเป็น 0)

- [ ] **Step 5: ตรวจว่าฟังก์ชันกันสิทธิ์จริง**

```sql
select public.staff_salary_expected('2026-11-01');
```

Expected: คืนตัวเลข (รันด้วยสิทธิ์ service role ผ่าน MCP จึงผ่านด่าน) — และโค้ดของฟังก์ชันต้องมีบรรทัด `app_role()` อยู่จริง ตรวจด้วย:

```sql
select pg_get_functiondef(oid) like '%app_role()%' as has_guard
from pg_proc where proname = 'staff_salary_expected';
```

Expected: `has_guard = true`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261130120000_staff_month_views.sql && git commit -m "feat(db): monthly per-staff views + admin/manager salary total function"
```

---

### Task 4: โค้ดเลิกอ่าน `staff_members.base_salary`

**Files:**
- Modify: `src/app/(app)/commission/payout-amounts.ts:65-77`
- Modify: `src/app/(app)/team/staff-actions.ts`
- Modify: `src/app/(app)/team/page.tsx:68,290-296`
- Modify: `src/app/(app)/team/staff-salary-card.tsx:11`

**Interfaces:**
- Consumes: `staff_salary_expected(p_month date)` และ `staff_pay` (Task 3, Task 1)
- Produces: `updateStaffMember(id: string, input: { baseSalary: number; isActive: boolean })` คงลายเซ็นเดิม แต่เขียน `base_salary` ลง `staff_pay` และ `is_active` ลง `staff_members`

- [ ] **Step 1: `payout-amounts.ts` — เปลี่ยนฝั่ง `computed` ของงวดเงินเดือน**

แทนที่บล็อกที่อ่าน `staff_members.base_salary` ด้วยการเรียก RPC `staff_salary_expected` ส่ง `${month}-01` เป็น `p_month` แล้วใช้ `Number(data)` (ตัวเลขจาก Postgres มาเป็นสตริง — กติกาเดิมของโปรเจกต์) · โยน error เดิมในรูปแบบ `อ่านเงินเดือนตั้งต้นไม่สำเร็จ: ${error.message}` เมื่อเรียกไม่สำเร็จ

- [ ] **Step 2: `staff-actions.ts` — เขียนลงตารางใหม่ และปิดสิทธิ์ manager**

ด่านสิทธิ์เปลี่ยนจาก `["admin", "manager"].includes(me.role)` เป็น `me.role === "admin"` ข้อความ error เป็น `"เฉพาะเจ้าของร้านเท่านั้น"` · เขียนสองที่: `upsert` ลง `staff_pay` (`{ staff_id: id, base_salary, updated_at: new Date().toISOString(), updated_by: me.full_name ?? me.email ?? null }` onConflict `staff_id`) และ `update` `is_active` ลง `staff_members` · ยังคง `revalidatePath("/team")` และ `revalidatePath("/commission")` เหมือนเดิม

- [ ] **Step 3: `team/page.tsx` — เลิก select คอลัมน์เก่า และกั้นการ์ด**

`select("id, name, role, base_salary, is_active")` เปลี่ยนเป็น `select("id, name, role, is_active")` · ดึงเงินเดือนจาก `staff_pay` แยกอีกคิวรี (`select("staff_id, base_salary")`) ซึ่งจะคืนศูนย์แถวให้ manager โดยอัตโนมัติ · `<StaffSalaryCard>` แสดงเมื่อ `me.role === "admin"` เท่านั้น · map `base_salary` จากผลของ `staff_pay` โดย default เป็น 0 เมื่อไม่พบ

- [ ] **Step 4: รันเกต**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build
```

Expected: ผ่านทั้งหมด (eslint เหลือ warning เดิม 2 ข้อใน `payments.test.ts`)

- [ ] **Step 5: Commit**

```bash
git add src/ && git commit -m "refactor: read salary from staff_pay, restrict salary card to admin"
```

---

### Task 5: หน้ารายได้รายคนรายเดือน

**Files:**
- Create: `src/lib/staff-month.ts`
- Create: `src/lib/staff-month.test.ts`
- Create: `src/app/(app)/team/[id]/page.tsx`
- Create: `src/app/(app)/team/[id]/month-nav.tsx`
- Modify: `src/app/(app)/team/team-table.tsx`
- Modify: `src/app/(app)/team/page.tsx`

**Interfaces:**
- Consumes: `v_staff_month`, `v_staff_month_days` (Task 3) · `getMyProfile()` จาก `@/lib/auth`
- Produces:
  - `monthKeyOf(iso: string): string` — คืน `"YYYY-MM-01"` ของเดือนที่ `iso` อยู่
  - `shiftMonthKey(monthKey: string, delta: number): string`
  - `type DayRole = "therapist" | "reception" | "off"`
  - `buildRoleCalendar(monthKey: string, therapistDates: string[], receptionDates: string[]): { date: string; role: DayRole }[]` — คืนทุกวันของเดือนเรียงจากวันที่ 1

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

`src/lib/staff-month.test.ts`:

```ts
describe("monthKeyOf", () => {
  it("คืนวันที่ 1 ของเดือนนั้น", () => {
    expect(monthKeyOf("2026-11-15")).toBe("2026-11-01")
  })
})

describe("shiftMonthKey", () => {
  it("ถอยข้ามปีได้", () => {
    expect(shiftMonthKey("2026-01-01", -1)).toBe("2025-12-01")
  })
  it("เดินหน้าข้ามปีได้", () => {
    expect(shiftMonthKey("2026-12-01", 1)).toBe("2027-01-01")
  })
})

describe("buildRoleCalendar", () => {
  it("กางครบทุกวันของเดือน และติดป้ายบทบาทถูกวัน", () => {
    const cal = buildRoleCalendar("2026-11-01", ["2026-11-08", "2026-11-15"], ["2026-11-02"])
    expect(cal).toHaveLength(30)
    expect(cal[7]).toEqual({ date: "2026-11-08", role: "therapist" })
    expect(cal[1]).toEqual({ date: "2026-11-02", role: "reception" })
    expect(cal[0]).toEqual({ date: "2026-11-01", role: "off" })
  })
  it("วันหมอชนะเมื่อมีทั้งสองฝั่ง (ข้อมูลเก่าก่อนมีกติกา)", () => {
    const cal = buildRoleCalendar("2026-11-01", ["2026-11-08"], ["2026-11-08"])
    expect(cal[7].role).toBe("therapist")
  })
  it("เดือนกุมภาพันธ์ปีอธิกสุรทินได้ 29 วัน", () => {
    expect(buildRoleCalendar("2028-02-01", [], [])).toHaveLength(29)
  })
})
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx vitest run src/lib/staff-month.test.ts
```

Expected: FAIL — หาโมดูลไม่เจอ

- [ ] **Step 3: เขียน `src/lib/staff-month.ts`**

ทั้งสามฟังก์ชันตามลายเซ็นในบล็อก Interfaces · คำนวณวันด้วยสตริง ISO และ `Date.UTC` เท่านั้น ห้ามพึ่ง timezone ของเครื่อง (แบบเดียวกับ `monthRange`/`shiftMonth` ที่มีอยู่ใน `team/page.tsx`) · `buildRoleCalendar` ให้ `"therapist"` ชนะเมื่อวันนั้นอยู่ในทั้งสองรายการ

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx vitest run src/lib/staff-month.test.ts
```

Expected: PASS ทั้ง 6 ข้อ

- [ ] **Step 5: สร้างหน้า `/team/[id]`**

`params` และ `searchParams` เป็น Promise ต้อง `await` (Next.js 16) · รับ `?month=YYYY-MM-01` ไม่มีก็ใช้เดือนของ `todayInShopTz()`

อ่านข้อมูลตามสิทธิ์: `me.role === "admin"` อ่าน `v_staff_month` · นอกนั้นอ่าน `v_staff_month_days` — **ครอบคลุม Review Focus ข้อ 3**

ดึงวันทำงานรายวันจาก `attendance` ของเดือนนั้น (ทั้ง `staff_id` และ `therapist_id` ของคนนี้) ส่งเข้า `buildRoleCalendar`

แสดงตามสเปกหัวข้อ "6.ค": หัวเรื่องชื่อ+ตำแหน่ง+เดือน · แถบ `วันหมอ X วัน · วันรีเซป Y วัน` · ปฏิทินบทบาท · ค่ามือรวมพร้อมบรรทัด `ใช้ประกัน 500 ไป N วัน` (จาก `guarantee_days`) · บล็อกเงินเดือนที่โชว์ `ตั้งต้น − (อัตราต่อวัน × วันหมอ) = หลังหัก` · `รวมรับจริงเดือนนี้` ตัวใหญ่ · ตารางรายวันที่ลิงก์ไป `/history?date=<วันที่>`

**สองกรณีที่ต้องขึ้นข้อความ ไม่ใช่โชว์ศูนย์เฉยๆ:**
- ไม่มีแถวของเดือนนั้นเลย → `"ไม่มีข้อมูลเดือนนี้"` (Review Focus ข้อ 4)
- `base_salary === 0` → `"ยังไม่ได้ตั้งเงินเดือนของคนนี้ ตัวเลขเงินเดือนจึงเป็น 0"` (Review Focus ข้อ 2)

- [ ] **Step 6: สร้าง `month-nav.tsx` และทำให้ชื่อใน `/team` กดได้**

`month-nav.tsx` เป็น server component ล้วน ใช้ `<PagerLink>` ที่มีอยู่แล้ว ลิงก์ไป `?month=` ของเดือนก่อน/ถัดไปจาก `shiftMonthKey`

`team-table.tsx` รับ prop ใหม่ `hrefOf?: (personId: string) => string` — มีก็ห่อชื่อด้วย `<Link>` ไม่มีก็แสดงข้อความเหมือนเดิม · `team/page.tsx` ส่ง `hrefOf` ให้ตารางพนักงานโดยชี้ไป `/team/${id}?month=${monthKeyOf(from)}`

ตารางหมอไม่ต้องส่ง `hrefOf` — หน้านี้ผูกกับ `staff_members.id` ไม่ใช่ `therapists.id` การให้หมอทุกคนกดได้อยู่นอกขอบเขตเฟสนี้

- [ ] **Step 7: รันเกต**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build
```

Expected: ผ่านทั้งหมด

- [ ] **Step 8: Commit**

```bash
git add src/ && git commit -m "feat(team): per-person monthly income page with role calendar"
```

---

### Task 6: ล็อกอีกฝั่งบนหน้าเช็คอิน

**Files:**
- Modify: `src/app/(app)/checkin/page.tsx:40-45`
- Modify: `src/app/(app)/checkin/checkin-list.tsx`
- Modify: `src/lib/staff-month.ts`
- Modify: `src/lib/staff-month.test.ts`

**Interfaces:**
- Consumes: `staff_members.therapist_id` (Task 1)
- Produces: `lockedReason(args: { kind: "therapist" | "staff"; personId: string; links: { staffId: string; therapistId: string }[]; checkedInTherapistIds: string[]; checkedInStaffIds: string[] }): string | null`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน** (ต่อท้าย `staff-month.test.ts`)

```ts
describe("lockedReason", () => {
  const links = [{ staffId: "s-boom", therapistId: "t-boom" }]

  it("ล็อกฝั่งพนักงานเมื่อลงเป็นหมอไปแล้ว", () => {
    expect(lockedReason({ kind: "staff", personId: "s-boom", links,
      checkedInTherapistIds: ["t-boom"], checkedInStaffIds: [] }))
      .toBe("วันนี้ลงเป็นหมอแล้ว")
  })
  it("ล็อกฝั่งหมอเมื่อลงเป็นพนักงานต้อนรับไปแล้ว", () => {
    expect(lockedReason({ kind: "therapist", personId: "t-boom", links,
      checkedInTherapistIds: [], checkedInStaffIds: ["s-boom"] }))
      .toBe("วันนี้ลงเป็นพนักงานต้อนรับแล้ว")
  })
  it("ไม่ล็อกฝั่งที่ตัวเองเช็คอินอยู่ เพื่อให้กดยกเลิกได้", () => {
    expect(lockedReason({ kind: "therapist", personId: "t-boom", links,
      checkedInTherapistIds: ["t-boom"], checkedInStaffIds: [] })).toBeNull()
  })
  it("ไม่ล็อกคนที่ไม่ได้ผูกตัวตน", () => {
    expect(lockedReason({ kind: "staff", personId: "s-kie", links,
      checkedInTherapistIds: ["t-run"], checkedInStaffIds: [] })).toBeNull()
  })
})
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx vitest run src/lib/staff-month.test.ts
```

Expected: FAIL — `lockedReason` ยังไม่ถูก export

- [ ] **Step 3: เขียน `lockedReason` ใน `staff-month.ts`**

ตามลายเซ็นในบล็อก Interfaces · คืน `null` เมื่อคนนั้นไม่มีคู่ใน `links` หรือเมื่อตัวเขาเองเช็คอินฝั่งนี้อยู่แล้ว

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Expected: PASS ทั้ง 10 ข้อในไฟล์

- [ ] **Step 5: ต่อเข้าหน้าเช็คอิน**

`checkin/page.tsx` เพิ่ม `therapist_id` ใน select ของ `staff_members` และส่ง `links` ลงไปที่ `<CheckinList>`

`checkin-list.tsx` รับ prop ใหม่ `links: { staffId: string; therapistId: string }[]` (default `[]`) · ใน `renderRow` เรียก `lockedReason` ถ้าได้ข้อความกลับมาให้ปุ่ม `เช็คอิน` เป็น `disabled` และแสดงข้อความนั้นแทนบรรทัด `ยังไม่เช็คอิน` · วงแหวนใช้สี `border-slate-300` เหมือนกรณีหยุดตามแผน

`toggle()` ที่มีอยู่แล้วแสดง `toast.error(r.error)` เมื่อ action ล้ม — **ไม่ต้องแก้** นี่คือทางที่ข้อความไทยจาก trigger จะขึ้นจอถ้ามีใครกดจากเครื่องอื่นพร้อมกัน (Review Focus ข้อ 5)

- [ ] **Step 6: รันเกต**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build
```

- [ ] **Step 7: Commit**

```bash
git add src/ && git commit -m "feat(checkin): lock the other role when a linked person is already checked in"
```

---

### Task 7: ด่านตรวจบัญชี + ทิ้งคอลัมน์เก่า + ขึ้น production

**Files:**
- Modify: `supabase/reconciliation.sql`
- Create: `supabase/migrations/20261130130000_drop_staff_base_salary.sql`

**Interfaces:**
- Consumes: ทุกอย่างจาก Task 1–6

- [ ] **Step 1: เพิ่มด่านตรวจ 4 ข้อใน `reconciliation.sql`**

เพิ่มใน CTE `expected` พร้อมคอมเมนต์เหตุผล และเพิ่มคิวรีคู่กันใน CTE `actual`:

ห้าข้อนี้เป็น **ค่าคงที่เชิงโครงสร้าง ไม่ใช่สแนปช็อต** จงใจไม่ตรึงยอดค่ามือหรือจำนวนวันของบูมไว้
เพราะเขายังลงเป็นหมอเพิ่มทุกสัปดาห์ (7 วันแล้วในเดือน พ.ย. และยังโตได้) ถ้าตรึงไว้ ด่านจะ FAIL
ทุกครั้งที่เขาทำงาน ซึ่งเป็นกับดักเดิมที่ไฟล์นี้เคยเจอกับ `net_revenue_2026_07_partial`

| `check_name` | `expected_value` | ความหมาย |
|---|---|---|
| `one_role_per_day_violations` | `0` | วันที่คนเดียวถูกนับสองบทบาท — **ไม่มีข้อยกเว้น** เพราะ Task 2 ล้าง 8 พ.ย. ไปแล้ว |
| `staff_pay_rows_missing` | `0` | พนักงานที่ไม่มีแถวใน `staff_pay` |
| `staff_month_deduction_mismatch` | `0` | แถวที่ `salary_deduction <> daily_rate * therapist_days` — พิสูจน์สูตรโดยไม่ต้องตรึงตัวเลข |
| `staff_month_negative_salary` | `0` | แถวที่ `net_salary < 0` |
| `salary_expected_mismatch` | `0` | `staff_salary_expected()` ของเดือนปัจจุบัน ต้องเท่ากับผลรวม `net_salary` ของพนักงานที่ `is_active` เดือนเดียวกัน (กันสองทางคำนวณเพี้ยนจากกัน) |

- [ ] **Step 2: รันทั้งไฟล์ผ่าน `execute_sql`**

Expected: คอลัมน์ `result` เป็น `PASS` ทุกแถว ทั้งของเดิมและ 4 ข้อใหม่ (รวม 35 ข้อ) — ถ้ามี FAIL แม้ข้อเดียว **หยุด** อย่าทำขั้นต่อไป

- [ ] **Step 3: Commit แล้ว deploy โค้ดขึ้น production ก่อน**

```bash
git add supabase/reconciliation.sql && git commit -m "test(db): reconciliation checks for staff pay and one-role-per-day"
```

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx vercel deploy --prod --yes
```

**ลำดับนี้สำคัญ** — โค้ดที่ไม่อ่าน `base_salary` แล้วต้องขึ้น production ก่อนทิ้งคอลัมน์ ไม่งั้นหน้า `/commission` จะพังในช่วงรอยต่อ

- [ ] **Step 4: ตรวจหน้า production ว่าไม่พัง**

เปิด `https://sookkaya-pos.vercel.app/commission` และ `/team` แล้วเรียก MCP `get_runtime_errors` ของ Vercel (project `prj_aIjCLSIX6A5MoonNtjzMiRno5Md3`, team `team_aIZvGjaXuArkv1Vku7KHeW9C`)

Expected: ไม่มี runtime error ใหม่ · กล่องยืนยันจ่ายเงินเดือนบน `/commission` แสดงยอดได้

- [ ] **Step 5: ทิ้งคอลัมน์เก่า**

`supabase/migrations/20261130130000_drop_staff_base_salary.sql`:

```sql
alter table public.staff_members drop column base_salary;
```

ยิงผ่าน MCP `apply_migration`

- [ ] **Step 6: generate types ใหม่**

ใช้ MCP `generate_typescript_types` แล้วเขียนทับ `src/types/database.ts` — **ห้ามแก้ไฟล์นี้ด้วยมือ**

- [ ] **Step 7: รันเกตแล้ว commit**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx tsc --noEmit && npx eslint src/ && npx vitest run && npm run build
```

```bash
git add supabase/migrations/20261130130000_drop_staff_base_salary.sql src/types/database.ts && git commit -m "chore(db): drop staff_members.base_salary now that staff_pay is live"
```

- [ ] **Step 8: deploy รอบสุดท้ายแล้วตรวจสิทธิ์ด้วยมือ**

```bash
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH" && npx vercel deploy --prod --yes
```

**พิสูจน์ RLS ด้วย SQL ไม่ใช่ด้วยการเดา** — เราไม่มีรหัสผ่านบัญชี manager จึงล็อกอินแทนไม่ได้
ให้สวมสิทธิ์ที่ชั้นฐานข้อมูลแทน ซึ่งตรงกว่าเพราะทดสอบตัว RLS เองไม่ใช่ตัวหน้าจอ:

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"e67929af-dbef-4f8d-be26-8d2f3b2b53db","role":"authenticated"}';
select app_role()                                   as should_be_manager,
       (select count(*) from public.staff_pay)      as pay_rows_should_be_0,
       (select count(*) from public.v_staff_month)  as salary_view_rows_should_be_0,
       (select count(*) from public.v_staff_month_days) as days_view_rows_should_be_gt_0,
       public.staff_salary_expected('2026-11-01')   as total_should_work;
rollback;
```

Expected: `should_be_manager = 'manager'` · `pay_rows_should_be_0 = 0` ·
`salary_view_rows_should_be_0 = 0` · `days_view_rows_should_be_gt_0 > 0` ·
`total_should_work` คืนตัวเลขได้ไม่ error

ถ้าข้อใดข้อหนึ่งไม่ตรง **แปลว่าเงินเดือนยังรั่ว หยุดทันที** อย่าบอกเจ้าของร้านว่าเสร็จ

- [ ] **Step 9: ส่งให้เจ้าของร้านตรวจบนหน้าจอจริง**

สรุปให้เจ้าของร้านเปิดดูเอง: `/team` (การ์ดเงินเดือนขึ้นเฉพาะตอนเขาล็อกอิน) ·
`/team/<id ของบูม>` (วันหมอ 7 วันของเดือน พ.ย. ค่ามือรวม ปฏิทินบทบาท) ·
`/checkin` (ติ๊กบูมฝั่งหมอแล้วฝั่งพนักงานต้องถูกล็อก)

**ห้ามกดยืนยันการจ่ายจริงบน production** — การติ๊กครั้งแรกเป็นของเจ้าของร้าน
