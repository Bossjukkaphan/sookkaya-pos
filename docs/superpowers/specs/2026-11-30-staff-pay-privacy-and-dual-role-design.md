# เฟส 1 — ล็อกเงินเดือน + วันละหนึ่งบทบาท + หน้ารายได้รายคน

วันที่ออกแบบ: 30 พ.ย. 2569

## ที่มา

พี่บูมทำได้ทั้งพนักงานต้อนรับและหมอนวด ตอนนี้มีสองระเบียนที่ไม่รู้จักกัน
(`staff_members` ชื่อ "บูม รีเซฟชั่น" กับ `therapists` ชื่อ "บูม พาร์ตไทม์" สร้าง 8 พ.ย. 2569)
ระบบจึงสรุปรายได้รวมของเขาไม่ได้ และไม่มีอะไรกันไม่ให้เขาถูกนับสองบทบาทในวันเดียว

ระหว่างออกแบบพบช่องโหว่ที่ต้องแก้ก่อนเรื่องอื่น: ตาราง `staff_members` ตั้ง RLS ไว้
`qual = true` สำหรับ `authenticated` ทุกคน และหน้า `/team` เปิดถึงระดับ `manager`
ซึ่งเป็นบัญชีที่พนักงานหน้าร้านใช้ร่วมกัน (`admin.sookkaya@gmail.com`)
บนหน้านั้นมีการ์ด "เงินเดือนตั้งต้นพนักงานประจำ" ที่กรอกแก้ได้
→ **นาทีที่เจ้าของร้านกรอกเงินเดือนจริง พนักงานจะเห็นและแก้ของกันเองได้ทันที**

ตอนนี้ยังไม่เป็นเรื่องเพราะพนักงานที่ยังทำงานอยู่ (บูม / กี้ / เค้ก พาทไทม์) เป็น 0 ทั้งสามคน

## ขอบเขต

**อยู่ในเฟสนี้**
1. ย้ายเงินเดือนออกจาก `staff_members` ไปตารางใหม่ที่ล็อกเฉพาะ `admin`
2. ผูกระเบียนพนักงานกับระเบียนหมอของคนเดียวกัน
3. บังคับ "วันละหนึ่งบทบาท" ที่ฐานข้อมูล
4. สูตรเงินเดือนหักวันที่ไปเป็นหมอ
5. หน้ารายได้รายคนรายเดือน

**ไม่อยู่ในเฟสนี้** (เฟส 2 และ 3 มีสเปกของตัวเอง)
- OT — แจ้งเอง/อนุมัติ/100 ฿ ต่อวัน
- คอมมิชชั่น 3% แพ็กเกจสมาชิก

หน้ารายได้รายคนจะถูกออกแบบให้เพิ่มอีกสองบรรทัดได้ในเฟสถัดไปโดยไม่ต้องรื้อ

## การตัดสินใจที่เจ้าของร้านให้ไว้

| เรื่อง | ที่เลือก |
|---|---|
| บทบาทต่อวัน | **หนึ่งบทบาทเท่านั้น** ไม่มี "วันผสม" |
| วันหมอ | ค่ามือเหมือนหมอทุกคน **รวมประกัน 500** · ไม่ได้เงินเดือนวันนั้น |
| วันรีเซป | เงินเดือนปกติ · ไม่ได้ค่ามือ |
| ตัวหารเงินเดือน | **÷ 30 ทุกเดือน** ไม่ว่าเดือนนั้นมีกี่วัน |
| กล่องยืนยันจ่ายเงินเดือน (หน้าค่ามือ) | **admin + manager เห็นยอดรวมก้อนเดียว** ไม่แยกรายคน |
| เงินเดือนรายคน | **admin เท่านั้น** |

## สถาปัตยกรรม

### 1. ตาราง `staff_pay` — เงินเดือนย้ายมาอยู่ที่นี่

```sql
create table public.staff_pay (
  staff_id uuid primary key references public.staff_members(id) on delete cascade,
  base_salary numeric not null default 0 check (base_salary >= 0),
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.staff_pay enable row level security;

create policy staff_pay_admin on public.staff_pay
  for all to authenticated
  using (app_role() = 'admin')
  with check (app_role() = 'admin');
```

**ตั้งใจไม่ใส่ policy ให้ `assistant_readonly`** — ตารางอื่นในระบบมี policy นี้เพื่อให้
ผู้ช่วย LINE อ่านได้ เงินเดือนต้องไม่อยู่ในนั้น ถ้าวันหลังมีฟีเจอร์ cron ที่ต้องใช้เงินเดือนจริง
ต้องเรียกผ่าน service role อย่างชัดเจน ไม่ใช่เปิด policy เพิ่ม

**ทำไมต้องย้ายตาราง ไม่ใช่แค่ซ่อนการ์ดบนหน้าจอ** — RLS ของ Postgres กันได้ทีละแถว
ไม่ได้กันทีละคอลัมน์ ตราบใดที่ `base_salary` ยังอยู่ใน `staff_members` ซึ่งต้องเปิดให้ทุกคนอ่าน
(หน้าเช็คอินต้องใช้รายชื่อ) การซ่อนบนหน้าจอก็แค่ซ่อน — ใครที่ล็อกอินด้วยบัญชีร้าน
ยังเรียกผ่าน API ของแอปเองได้อยู่ดี กติกาเรื่องเงินต้องอยู่ที่ฐานข้อมูล
(บทเรียนเดิมของโปรเจกต์นี้: กติกาที่เขียนไว้แค่บนหน้าจอ หน้าจออื่นไม่รู้จัก — ดู `bedSegments()`)

**การย้ายข้อมูล** คัดลอกค่าเดิมมาก่อน แล้วค่อยทิ้งคอลัมน์เก่า เพื่อไม่ให้เหลือสองแหล่ง

```sql
insert into public.staff_pay (staff_id, base_salary)
select id, coalesce(base_salary, 0) from public.staff_members;

alter table public.staff_members drop column base_salary;
```

### 2. ผูกสองตัวตน

```sql
alter table public.staff_members
  add column therapist_id uuid unique references public.therapists(id);
```

`unique` กันไม่ให้พนักงานสองคนอ้างระเบียนหมอเดียวกัน · `null` = พนักงานคนนั้นไม่ได้เป็นหมอ

ตั้งค่าเริ่มต้นหนึ่งแถว: "บูม รีเซฟชั่น" → "บูม พาร์ตไทม์"
(`04b172e3-e506-43d4-b56c-a4691795ae8b`) — migration ต้องหาด้วย **ชื่อ** ไม่ใช่ id ของฝั่งพนักงาน
เพราะ id ฝั่งพนักงานอาจต่างกันระหว่างเครื่อง และต้องไม่ล้มถ้าหาไม่เจอ (เขียนเป็น `update ... where name = ...`)

### 3. วันละหนึ่งบทบาท — บังคับที่ฐานข้อมูล

มี partial unique index อยู่แล้วทั้งสองฝั่ง (`attendance_therapist_day`, `attendance_staff_day`)
จึงมีได้คนละหนึ่งแถวต่อวันอยู่แล้ว **สิ่งที่ยังขาดคือกติกาข้ามตัวตน** ซึ่ง index เดียวแสดงไม่ได้
เพราะต้องวิ่งผ่านตารางที่ผูกกัน → ใช้ trigger

```sql
create or replace function public.attendance_one_role_per_day()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_clash int;
begin
  if new.staff_id is not null then
    select count(*) into v_clash
    from public.attendance a
    join public.staff_members sm on sm.id = new.staff_id
    where sm.therapist_id is not null
      and a.therapist_id = sm.therapist_id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นหมอไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  else
    select count(*) into v_clash
    from public.attendance a
    join public.staff_members sm on sm.therapist_id = new.therapist_id
    where a.staff_id = sm.id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นพนักงานต้อนรับไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  end if;
  return new;
end $$;

create trigger attendance_one_role
  before insert or update on public.attendance
  for each row execute function public.attendance_one_role_per_day();
```

**ข้อความ error เป็นภาษาไทยที่อ่านรู้เรื่องตั้งแต่ในฐานข้อมูล** แอปจึงส่ง `error.message`
ขึ้นจอได้ตรงๆ ไม่ต้องไปจับรหัส SQLSTATE ให้พลาด

**ประวัติเดิมมีจุดเดียวที่ต้องแก้ก่อนเปิด trigger** — ตรวจทั้งฐานข้อมูลเมื่อ 30 พ.ย. 2569
พบวันที่ชนสองบทบาท **วันเดียวคือ 8 พ.ย. 2569** (พี่บูมเช็คอินรีเซป 09:37 แล้วเช็คอินเป็นหมอ
14:34 นวด 2 เคส ค่ามือ 600 ฿) ส่วนวันหมออีก 6 วัน (15, 22, 23, 24, 28, 29 พ.ย.) สะอาดอยู่แล้ว

เจ้าของร้านสั่งให้เก็บ **ตำแหน่งที่ได้เงินมากกว่า** ไว้ ซึ่งคือฝั่งหมอ: ค่ามือจริง 600 ฿
มากกว่าค่าแรงรีเซปของวันนั้นที่มากสุดได้ 500 ฿ (15,000 ÷ 30) → **ลบแถวรีเซปของ 8 พ.ย. ทิ้ง**

ปลอดภัยเพราะ: ไม่มีตารางไหนอ้างถึง `attendance` เลย (ตรวจ `pg_constraint` แล้วว่างเปล่า) ·
ค่ามือ 600 ฿ ไม่ขยับเพราะมาจากแถวหมอที่ยังอยู่ · เงินเดือนยังไม่ถูกกระทบเพราะทุกคนเป็น 0
→ **ไม่มีเงินที่จ่ายไปแล้วเปลี่ยนค่า** สิ่งที่หายคือประวัติเวลาเข้า-ออกของฝั่งรีเซปวันนั้น
ซึ่งจะถูกจดไว้เป็นคอมเมนต์ในไฟล์ migration ให้ตามรอยได้ใน git

ผลพลอยได้: หลังลบแล้วฐานข้อมูลสะอาดทั้งก้อน ด่านตรวจบัญชีจึงตั้งเป็น **0 ได้ตรงๆ
ไม่ต้องมีข้อยกเว้น** ซึ่งเป็นด่านที่แข็งแรงกว่ามาก

### 4. สูตรเงินเดือน — อยู่ใน view ที่เดียว

ตามกติกาของโปรเจกต์ (`sookkaya-money-formula-one-place`) สูตรเงินห้ามเขียนซ้ำสองที่
เฟสนี้จึงเขียนสูตรไว้ใน view อย่างเดียว ฝั่ง TypeScript อ่านตัวเลขไปแสดงเฉยๆ ไม่คำนวณซ้ำ

```
อัตราต่อวัน      = round(base_salary / 30)
วันหมอ           = จำนวนแถว attendance ที่ therapist_id = staff_members.therapist_id ในเดือนนั้น
วันรีเซป         = จำนวนแถว attendance ที่ staff_id = staff_members.id ในเดือนนั้น
เงินเดือนหักแล้ว  = greatest(base_salary - อัตราต่อวัน * วันหมอ, 0)
ค่ามือ           = ผลรวม total_income จาก v_therapist_daily ของ therapist_id ในเดือนนั้น
รวมรับจริง       = เงินเดือนหักแล้ว + ค่ามือ
```

- `round()` ทำให้ 15,000 ÷ 30 = 500 พอดี ไม่มีเศษสตางค์ลอย
- `greatest(..., 0)` กันกรณีผิดปกติ (เช่นกรอกวันหมอเกิน 30 วัน) ไม่ให้เงินเดือนติดลบ
- **ไม่แตะ `v_therapist_daily` เลยแม้แต่บรรทัดเดียว** — พี่บูมเป็นหมอในนั้นอยู่แล้ว
  ได้ประกัน 500 เหมือนทุกคน และไม่เป็นการจ่ายซ้อนเพราะวันหมอไม่ได้เงินเดือน
  นี่คือจุดที่แบบ "วันผสม" จะพัง และกติกาวันละหนึ่งบทบาทแก้มันได้เอง

แยกเป็น **สอง view** เพราะข้อมูลสองชั้นนี้มีสิทธิ์ต่างกัน ถ้ารวมเป็น view เดียวที่ join
`staff_pay` แล้ว manager จะอ่านไม่ได้เลยสักคอลัมน์ รวมถึงวันทำงานกับค่ามือที่ไม่ใช่ความลับ

**ชั้นที่ 1 — วันทำงานและค่ามือ (ไม่มีเงินเดือน · ใครที่ล็อกอินก็อ่านได้)**

```sql
create view public.v_staff_month_days
with (security_invoker = on) as
with months as (
  select sm.id as staff_id, date_trunc('month', a.work_date)::date as month
  from public.staff_members sm
  join public.attendance a
    on a.staff_id = sm.id
    or (sm.therapist_id is not null and a.therapist_id = sm.therapist_id)
  group by 1, 2
)
select
  m.staff_id,
  sm.name,
  sm.role,
  sm.therapist_id,
  m.month,
  (select count(*) from public.attendance a
     where a.staff_id = m.staff_id
       and date_trunc('month', a.work_date)::date = m.month)          as reception_days,
  (select count(*) from public.attendance a
     where sm.therapist_id is not null
       and a.therapist_id = sm.therapist_id
       and date_trunc('month', a.work_date)::date = m.month)          as therapist_days,
  (select coalesce(sum(d.total_income), 0) from public.v_therapist_daily d
     where sm.therapist_id is not null
       and d.therapist_id = sm.therapist_id
       and date_trunc('month', d.work_date)::date = m.month)          as commission,
  (select count(*) from public.v_therapist_daily d
     where sm.therapist_id is not null
       and d.therapist_id = sm.therapist_id
       and date_trunc('month', d.work_date)::date = m.month
       and d.status = 'ใช้ประกัน')                                    as guarantee_days
from months m
join public.staff_members sm on sm.id = m.staff_id;
```

**ชั้นที่ 2 — เงินเดือนและยอดรวม (เฉพาะ `admin`)**

```sql
create view public.v_staff_month
with (security_invoker = on) as
select
  d.*,
  sp.base_salary,
  round(sp.base_salary / 30)                                   as daily_rate,
  round(sp.base_salary / 30) * d.therapist_days                as salary_deduction,
  greatest(sp.base_salary - round(sp.base_salary / 30) * d.therapist_days, 0)
                                                               as net_salary,
  greatest(sp.base_salary - round(sp.base_salary / 30) * d.therapist_days, 0)
    + d.commission                                             as total_income
from public.v_staff_month_days d
join public.staff_pay sp on sp.staff_id = d.staff_id;
```

`join staff_pay` ทำให้ view นี้คืนศูนย์แถวให้ manager โดยอัตโนมัติ — ไม่ต้องเขียนด่านซ้ำ

**`security_invoker = on` สำคัญทั้งสองตัว** ถ้าไม่ใส่ view จะรันด้วยสิทธิ์เจ้าของ view
แล้ว RLS ของ `staff_pay` จะไม่ทำงาน → เงินเดือนรั่วผ่าน view ทั้งที่เพิ่งล็อกตารางไป

### 5. ยอดรวมสำหรับกล่องยืนยันการจ่าย

`manager` ต้องเห็น **ยอดรวมก้อนเดียว** แต่ห้ามเห็นรายคน view ข้างบนจึงใช้ไม่ได้
(มันคืนศูนย์แถวให้ manager ตามที่ตั้งใจ) → ใช้ฟังก์ชัน `security definer` ที่คืนเฉพาะผลรวม
และตรวจสิทธิ์ของผู้เรียกไว้ข้างใน

```sql
create or replace function public.staff_salary_expected(p_month date)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v numeric;
begin
  if app_role() not in ('admin', 'manager') then
    raise exception 'ไม่มีสิทธิ์ดูยอดเงินเดือน';
  end if;
  select coalesce(sum(net_salary), 0) into v
  from public.v_staff_month vm
  join public.staff_members sm on sm.id = vm.staff_id
  where vm.month = date_trunc('month', p_month)::date
    and sm.is_active;
  return v;
end $$;
```

> หมายเหตุ: ฟังก์ชันเป็น `security definer` จึงรันในฐานะเจ้าของฟังก์ชัน ซึ่งเป็นเจ้าของตาราง
> `staff_pay` ด้วย RLS จึงไม่ขวาง — ส่วน `app_role()` ยังอ่านสิทธิ์ของ **ผู้เรียกจริง** ได้
> เพราะดูจาก `auth.uid()` ใน JWT ไม่ใช่จาก `current_user` **ด่านบรรทัด `app_role()` ห้ามลบ**
> ไม่งั้นใครก็เรียกฟังก์ชันนี้ดูยอดเงินเดือนได้

`payout-amounts.ts` เปลี่ยนจากการบวก `base_salary` เอง มาเรียกฟังก์ชันนี้แทน
ผลลัพธ์จึง **หักวันหมอให้อัตโนมัติ** ไม่ต้องเขียนเหตุผลด้วยมือทุกเดือนว่าทำไมยอดไม่ตรง

### 6. หน้าจอ

**ก) `/team` — การ์ดเงินเดือน** แสดงเฉพาะเมื่อ `role === 'admin'` และ `updateStaffMember`
เปลี่ยนไปเขียน `staff_pay` พร้อมเปลี่ยนด่านสิทธิ์จาก `['admin','manager']` เป็น `['admin']`
(ตอนนี้ action ยอมให้ manager แก้เงินเดือนได้ — ต้องปิด)

**ข) `/team` — ชื่อคนกดได้** ทั้งตารางหมอและตารางพนักงาน ลิงก์ไป `/team/[id]`
ส่งเดือนที่กำลังดูไปด้วย

**ค) `/team/[id]` — หน้าใหม่ รายได้รายคนรายเดือน**

เลือก **ทีละเดือนเต็มเท่านั้น** (ต่างจาก `/team` ที่เลือกช่วงวันได้) เพราะเงินเดือนเป็นก้อนรายเดือน
ถ้าเลือกครึ่งเดือนตัวเลขเงินเดือนจะไม่มีความหมาย — ตั้งใจให้ต่าง และเขียนกำกับไว้บนหน้า

แสดง:
- หัวเรื่อง: ชื่อ · ตำแหน่ง · เดือน (เลื่อนเดือนก่อน/ถัดไปได้)
- แถบสรุป: **วันหมอ X วัน · วันรีเซป Y วัน**
- ปฏิทินของเดือน ระบายสีว่าวันไหนเป็นวันอะไร (หมอ / รีเซป / ไม่ได้มา)
- ค่ามือรวม พร้อมบรรทัดเล็ก "ใช้ประกัน 500 ไป N วัน"
- เงินเดือน: ตั้งต้น − (อัตราต่อวัน × วันหมอ) = หลังหัก (โชว์ตัวหารให้เห็น)
- **รวมรับจริงเดือนนี้** ตัวใหญ่
- ตารางรายวัน: วันที่ · บทบาท · บิล · ค่ามือ — กดวันไปดูบิลจริงได้

**แหล่งข้อมูลของหน้านี้ขึ้นกับสิทธิ์** — `admin` อ่าน `v_staff_month` (ได้ครบทุกบรรทัด)
ส่วน `manager` อ่าน `v_staff_month_days` (ได้วันทำงานกับค่ามือ ไม่มีเงินเดือนและยอดรวม)
หน้าเลือก view ตาม `role` ที่ได้จาก `getMyProfile()` → `manager` เข้าหน้านี้ได้แต่เห็นไม่ครบ
ไม่ใช่ปิดทั้งหน้า และไม่ใช่เห็นหน้าว่างเปล่า
(หน้า `/commission` เปิดค่ามือให้ทุกคนอยู่แล้วแต่เดิม จึงไม่ใช่ข้อมูลใหม่ที่รั่ว)

**ง) `/checkin` — ล็อกอีกฝั่ง** เมื่อคนที่ผูกตัวตนไว้ถูกติ๊กฝั่งหนึ่ง อีกฝั่งต้องขึ้นว่าถูกล็อก
พร้อมเหตุผล ("วันนี้ลงเป็นหมอแล้ว") และกดสลับได้ในคลิกเดียว (ถอนฝั่งเดิม → ติ๊กฝั่งใหม่)
หน้าต้องโหลด `staff_members.therapist_id` เพิ่มเพื่อรู้ว่าใครคู่กับใคร

## การทดสอบ

**vitest** — ตรรกะ TypeScript ล้วนเท่านั้น (ไม่ทดสอบสูตรเงินซ้ำกับ view)
- การตัดสินใจว่าฝั่งไหนถูกล็อกบนหน้าเช็คอิน จากรายชื่อ + แถวเข้างาน + การผูกตัวตน
- การสร้างช่วงเดือนและลิงก์ของหน้า `/team/[id]`

**`supabase/reconciliation.sql`** — เพิ่มด่านตรวจใหม่ (ปัจจุบันมี 35 ด่าน)
1. `one_role_per_day_violations` — ต้องได้ 0 ยกเว้น `2026-11-08` ที่ยกเว้นไว้พร้อมเหตุผล
2. `boom_nov_therapist_days` = 2 (8 และ 15 พ.ย. 2569)
3. `staff_pay_rows` = จำนวนแถวใน `staff_members` (ย้ายข้อมูลครบ ไม่ตกหล่น)
4. `salary_expected_matches_view` — ผลของ `staff_salary_expected()` ต้องเท่ากับผลรวม
   `net_salary` ของพนักงานที่ยังทำงานในเดือนเดียวกัน (กันสองทางคำนวณเพี้ยนจากกัน)

**ตรวจสิทธิ์ด้วยมือก่อนปิดงาน** ล็อกอินด้วยบัญชี `manager` แล้วยืนยันว่า:
อ่าน `staff_pay` ไม่ได้ · `v_staff_month` คืนศูนย์แถว · การ์ดเงินเดือนบน `/team` ไม่ขึ้น ·
กล่องยืนยันจ่ายเงินเดือนบน `/commission` ยังเห็นยอดรวมได้

## สิ่งที่ไม่แตะ

- `v_therapist_daily` และสูตรค่ามือทั้งหมด
- หน้า `/commission` ส่วนค่ามือหมอ (ยังเปิดถึง manager เหมือนเดิม)
- `attendance` โครงเดิม (เพิ่มแค่ trigger)
- ประวัติเข้างานเดิมทั้งหมด **ยกเว้นแถวรีเซปของบูมวันที่ 8 พ.ย. 2569 แถวเดียว**
  ที่เจ้าของร้านสั่งให้ลบ (เหตุผลและผลกระทบอยู่ในหัวข้อ 3)

## ความเสี่ยงที่รู้อยู่

1. **เงินเดือนยังเป็น 0 ทั้งสามคน** ตัวเลขบนหน้ารายได้จะเป็น 0 จนกว่าเจ้าของร้านจะกรอก
   หน้าต้องขึ้นข้อความเตือนเมื่อ `base_salary = 0` ว่ายังไม่ได้ตั้งค่า ไม่ใช่โชว์ 0 เฉยๆ
   ให้เข้าใจผิดว่าคำนวณแล้ว
2. **`src/types/database.ts` เป็นไฟล์ที่ generate มา** การทิ้งคอลัมน์ `base_salary`
   ต้อง generate ใหม่ ไม่ใช่แก้มือ
3. **migration กับโค้ดต้องขึ้นพร้อมกัน** ถ้า migration ขึ้นก่อน `payout-amounts.ts`
   หน้า `/commission` จะพังทันทีเพราะอ่านคอลัมน์ที่ไม่มีแล้ว
4. **`manager` คือบัญชีที่พนักงานหน้าร้านใช้ร่วมกัน** การให้ manager เห็นยอดรวมเงินเดือน
   แปลว่าพนักงานเห็นยอดรวมทั้งร้าน (ไม่เห็นรายคน) — เจ้าของร้านรับทราบและเลือกแบบนี้
   ถ้าวันหลังแยกบัญชีผู้จัดการออกจากบัญชีหน้าร้าน ข้อนี้จะถูกต้องสมบูรณ์เอง
5. **วันหมอที่ไม่มีลูกค้าเลย = ได้ 0 และโดนหักเงินเดือนวันนั้น** เพราะ `v_therapist_daily`
   สร้างแถวจากบิล ไม่มีบิลก็ไม่มีแถว ประกัน 500 จึงไม่ทำงาน ซึ่ง**ตรงกับหมอคนอื่นทุกคน**
   (หมอประจำที่มาแล้วไม่มีลูกค้าก็ได้ 0 เหมือนกัน) แต่สำหรับพี่บูมมันแปลว่าวันนั้นแย่กว่า
   อยู่เคาน์เตอร์เฉยๆ — เป็นผลที่ตั้งใจตามกติกา "เหมือนหมอคนอื่น" ไม่ใช่บั๊ก
   ถ้าเจ้าของร้านอยากให้ต่างออกไป ค่อยแก้เป็นเรื่องแยก ไม่ใช่ในเฟสนี้
6. **`staff_salary_expected()` ยังไม่รวม OT** เฟส 2 จะเพิ่มเข้าไปในฟังก์ชันเดียวกันนี้
   ไม่ใช่สร้างทางคำนวณใหม่

---

## แก้สเปก 1 ธ.ค. 2569 — ผู้จัดการอ่านเงินเดือนได้แล้ว

เหตุผลเดิมที่ล็อก `staff_pay` ไว้เฉพาะ admin คือ "บัญชี manager เป็นบัญชีที่พนักงาน
หน้าร้านใช้ร่วมกัน" · เจ้าของร้านยกเลิกเหตุผลนั้นเองวันที่ 1 ธ.ค. 2569 เพราะพนักงาน
ต้อนรับสองคนที่เหลือรู้เงินเดือนกันอยู่แล้ว และต้องทำเงินเดือนให้ทุกคนของร้านเอง

- `staff_pay` แยกสิทธิ์: `select` = admin + manager · `insert/update/delete` = admin
  (migration `20261201210000_staff_pay_manager_read.sql`) — การ "ตั้ง" เงินเดือน
  ยังเป็นการตัดสินใจของเจ้าของร้าน ไม่ใช่งานทำเงินเดือน
- `v_staff_month` จึงคืนแถวให้ผู้จัดการแล้ว หน้า `/team/{คน}` เปิดถึง manager ตามเดิม
  การ์ด "เงินเดือนตั้งต้นพนักงานประจำ" ที่หน้า `/team` ยังเป็นการ์ด "แก้" จึงยังเฉพาะ admin
- การยืนยันการจ่าย (ทั้งงวดค่ามือและงวดเงินเดือน) ยังเปิดถึง manager ตามเดิม
  เจ้าของร้านยืนยันอีกชั้นด้วยการ endorse

---

## แก้สเปก 5 ธ.ค. 2569 — วันที่ลงเป็นหมอ ก็คือวันที่มาทำงาน

เจ้าของร้านสั่งให้ชัดว่า: พี่บูมอยู่สองตำแหน่ง วันที่ลงเป็นหมอก็ต้องนับเป็นวันที่
มาทำงานของพี่บูมด้วย · ส่วนเงินที่ขายเมมได้ยังเข้ากองกลางฝั่งต้อนรับเหมือนเดิมทุกใบ
(กติกาข้อหลังไม่ได้เปลี่ยน ยังอยู่ที่ `package_topup_is_pooled` ที่เดียว)

**ที่แก้:** `v_package_pool_share` เคยนับวันจาก `attendance.staff_id` อย่างเดียว
แต่กติกา "วันละหนึ่งบทบาท" ทำให้วันที่ลงเป็นหมอเก็บแถวด้วย `therapist_id`
และปล่อย `staff_id` ว่าง วันนั้นจึงหลุดจากตัวหารของกอง · ตอนนี้ใช้เงื่อนไขเดียวกับ
`v_staff_month_days` (`a.staff_id = sm.id or a.therapist_id = sm.therapist_id`)
นับแบบ `count(distinct work_date)` · migration `20261205120000_pool_days_count_dual_role.sql`

**ของจริง ธ.ค. 2569 ตอนเจอ:** พี่บูมเข้างาน 4 วัน (2·4 ต้อนรับ · 3·5 หมอ) แต่กอง
หารด้วย 2 → กี้ 200 ฿ / บูม 100 ฿ · หลังแก้วันรวม 8 → **กี้ 150 ฿ / บูม 150 ฿**
ด่านกระทบยอดฝั่งแพ็กเกจ 10 ข้อ PASS (ด่าน `package_pool_member_not_eligible`
ที่คำนวณวันเองก็แก้ให้ตรงกติกาใหม่แล้ว ไม่ได้ยืมสูตรจาก view)

**ไม่กระทบเงินเดือน:** การหักเงินเดือนตามวันที่ไปเป็นหมอ (`staff_net_salary`)
ยังใช้ `therapist_days` เหมือนเดิม ตั้งใจให้ต่าง — วันนั้นเขารับเป็นค่ามือแทนเงินเดือน
แต่ "มาทำงาน" ก็คือมาทำงาน จึงยังร่วมแบ่งกอง

**ข้อควรระวังเรื่องคำ:** โปรไฟล์หมอของพี่บูมชื่อ "บูม พาร์ตไทม์" ขณะที่ประกาศถึง
พนักงานเขียนว่า "พาร์ทไทม์ ... ไม่ร่วมแบ่งกอง" — คนละความหมาย (ประกาศหมายถึง
ตำแหน่งพนักงาน ไม่ใช่ชื่อโปรไฟล์หมอ) ถ้ามีใครถาม ให้ตอบว่าพี่บูมร่วมแบ่งกอง
