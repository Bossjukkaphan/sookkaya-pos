-- ระบบบันทึก OT ของพนักงานที่ไม่ใช่หมอนวด — ตาราง สูตรเงิน สิทธิ์ และกฎ
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-overtime-design.md
--
-- โจทย์: พนักงานแจ้งเองก่อน → เจ้าของร้านกดอนุมัติว่าทำจริง → 100 ฿/วัน (2 ชม. × 50 ฿)
-- บวกเข้ารายได้เดือนนั้นของคนนั้น · เริ่มนับ 1 ธ.ค. 2569
--
-- ทำไมต้องมีขั้นอนุมัติ: นาฬิกาจริงตัดสินแทนไม่ได้ — กะของพนักงานต้อนรับยาว ~11.5 ชม.
-- ทุกวันทั้งวันธรรมดาและวันหยุด (เข้า ~09:30 ออก ~21:15) ถ้าให้ระบบคิดเองจาก
-- checked_in/out ทุกวันจะกลายเป็น OT ซึ่งไม่ใช่เจตนาของเจ้าของร้าน
--
-- และเพราะระบบมีบัญชีผู้จัดการใบเดียวที่พนักงานหน้าร้านใช้ร่วมกัน "พนักงานกรอกเอง"
-- จึงเท่ากับ "กรอกจากเครื่องหน้าร้านโดยระบุชื่อคนที่ทำ" — การอนุมัติของ admin
-- คือชั้นเดียวที่กันการกรอกให้ตัวเอง ห้ามผ่อนด่านนี้

-- ═══ 1. อ่านค่าตั้งต้นจาก settings อย่างปลอดภัย ═══
--
-- settings.value เป็น text และแก้ด้วยมือได้ ค่าว่าง/ขยะ/ภาษาไทยต้องไม่ทำให้ insert ล้ม
-- (ถ้าล้ม = พนักงานแจ้ง OT ไม่ได้ทั้งร้านเพราะคนเผลอพิมพ์ผิดช่องเดียว)
create or replace function public.setting_numeric(p_key text, p_default numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.value::numeric
       from public.settings s
      where s.key = p_key
        and s.value ~ '^[0-9]+(\.[0-9]+)?$'),
    p_default
  )
$$;

comment on function public.setting_numeric(text, numeric) is
  'อ่านค่าตัวเลขจาก settings — ค่าว่าง/ขยะคืน default ไม่ throw';

revoke all on function public.setting_numeric(text, numeric) from public;
revoke all on function public.setting_numeric(text, numeric) from anon;
grant execute on function public.setting_numeric(text, numeric) to authenticated, service_role;

insert into public.settings (key, value) values
  ('ot_rate_per_hour', '50'),
  ('ot_hours_per_day', '2')
on conflict (key) do nothing;

-- ═══ 2. สูตรเงิน OT — อยู่ที่นี่ที่เดียว ═══
-- ฝั่ง TS ห้ามคูณเอง ห้ามรู้จักเลข 50 หรือ 2 (memory sookkaya-money-formula-one-place)
create or replace function public.ot_amount(p_hours numeric, p_rate numeric)
returns numeric
language sql
immutable
as $$
  select round(coalesce(p_hours, 0) * coalesce(p_rate, 0))
$$;

comment on function public.ot_amount(numeric, numeric) is
  'ค่า OT ของหนึ่งวัน = ชั่วโมง × เรตต่อชั่วโมง — สูตรเงิน OT อยู่ที่นี่ที่เดียว';

-- ═══ 3. ตาราง ═══
create table if not exists public.overtime_requests (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff_members(id) on delete cascade,
  work_date date not null,
  -- hours/rate_per_hour ไม่ต้องส่งมาตอน insert — trigger เติมจาก settings ให้
  -- ที่ต้องแช่ค่าไว้ในแถว (ไม่อ่านสดจาก settings ตอนแสดงผล) เพราะวันที่เจ้าของร้าน
  -- เปลี่ยนค่าแรง OT ยอดของเดือนที่จ่ายไปแล้วจะขยับย้อนหลังเงียบ ๆ
  hours numeric not null check (hours > 0 and hours <= 12),
  rate_per_hour numeric not null check (rate_per_hour >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  note text,
  requested_by text,
  requested_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  -- คนละวันละใบ — กดสองเครื่องพร้อมกันได้ใบเดียว เงินจึงไม่นับซ้ำ
  constraint overtime_requests_person_day unique (staff_id, work_date),
  -- เจ้าของร้านสั่งให้เริ่มนับ 1 ธ.ค. 2569 ของเก่าไม่ย้อน
  constraint overtime_requests_start_date check (work_date >= date '2026-12-01')
);

comment on table public.overtime_requests is
  'คำขอ OT รายวันของพนักงานที่ไม่ใช่หมอนวด — พนักงานแจ้ง เจ้าของร้านอนุมัติ';

create index if not exists overtime_requests_status_idx
  on public.overtime_requests (status, work_date);
create index if not exists overtime_requests_month_idx
  on public.overtime_requests (staff_id, work_date);

-- ═══ 4. กฎที่ฐานข้อมูลบังคับ ═══
--
-- ข้อความ error เป็นภาษาไทยอ่านรู้เรื่องโดยเจตนา — หน้าจอเอา error.message ไปโชว์
-- ได้ตรง ๆ ไม่ต้องแมป SQLSTATE (แบบเดียวกับ trigger วันละหนึ่งบทบาทของเฟส 1)
create or replace function public.overtime_requests_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- เติมค่าตั้งต้นให้เมื่อผู้เรียกไม่ได้ส่งมา (ปกติคือทุกครั้ง)
  if new.hours is null then
    new.hours := public.setting_numeric('ot_hours_per_day', 2);
  end if;
  if new.rate_per_hour is null then
    new.rate_per_hour := public.setting_numeric('ot_rate_per_hour', 50);
  end if;

  -- แจ้งล่วงหน้าไม่ได้ — OT คือสิ่งที่เกิดขึ้นแล้ว ไม่ใช่แผน
  if new.work_date > (now() at time zone 'Asia/Bangkok')::date then
    raise exception 'แจ้ง OT ล่วงหน้าไม่ได้';
  end if;

  -- ต้องมีแถวเข้างาน "ฝั่งพนักงาน" ของวันนั้น
  -- กันสองเรื่องด้วยด่านเดียว: แจ้ง OT วันที่ไม่ได้มา และแจ้ง OT ในวันที่ลงเป็นหมอ
  -- (วันที่ลงเป็นหมอจะไม่มีแถวฝั่งพนักงานอยู่แล้วตามกติกาวันละหนึ่งบทบาทของเฟส 1
  --  และวันนั้นได้ค่ามือเต็มไปแล้ว จึงไม่มี OT)
  if not exists (
    select 1 from public.attendance a
    where a.staff_id = new.staff_id
      and a.work_date = new.work_date
  ) then
    raise exception 'ยังไม่ได้ลงเข้างานเป็นพนักงานวันนั้น แจ้ง OT ไม่ได้';
  end if;

  return new;
end;
$$;

comment on function public.overtime_requests_guard() is
  'เติมเรต OT จาก settings + บังคับว่าต้องมีวันเข้างานฝั่งพนักงานจริงและห้ามล่วงหน้า';

drop trigger if exists overtime_requests_guard on public.overtime_requests;
create trigger overtime_requests_guard
  before insert or update on public.overtime_requests
  for each row execute function public.overtime_requests_guard();

-- ═══ 5. สิทธิ์ ═══
--
-- select เปิดให้ทุกคนที่ล็อกอิน: หน้าเข้างานต้องโชว์สถานะให้หน้าร้านเห็นว่าแจ้งไปแล้วหรือยัง
-- และ 100 ฿ ไม่ใช่ความลับ (พนักงานรู้กติกาชั่วโมงละ 50 อยู่แล้ว) — ต่างจากเงินเดือน
-- ที่ต้องซ่อนเพราะบัญชีผู้จัดการเป็นบัญชีร่วม
--
-- ไม่มี policy ให้ assistant_readonly โดยเจตนา — ผู้ช่วยไลน์ไม่ต้องเห็นข้อมูล HR
alter table public.overtime_requests enable row level security;

drop policy if exists overtime_read on public.overtime_requests;
create policy overtime_read on public.overtime_requests
  for select to authenticated
  using (coalesce(public.app_role(), '') in ('admin', 'manager', 'staff'));

-- กรอกได้ แต่ต้องเป็นใบ pending — กรอกแล้วอนุมัติตัวเองในคำสั่งเดียวไม่ได้
drop policy if exists overtime_insert on public.overtime_requests;
create policy overtime_insert on public.overtime_requests
  for insert to authenticated
  with check (
    coalesce(public.app_role(), '') in ('admin', 'manager')
    and status = 'pending'
  );

-- การอนุมัติเป็นของเจ้าของร้านคนเดียวตามที่สั่ง
drop policy if exists overtime_update_admin on public.overtime_requests;
create policy overtime_update_admin on public.overtime_requests
  for update to authenticated
  using (coalesce(public.app_role(), '') = 'admin')
  with check (coalesce(public.app_role(), '') = 'admin');

-- ยกเลิกใบที่กรอกผิดได้ แต่ใบที่ตัดสินแล้วแตะไม่ได้ (เฉพาะ admin ลบได้ทุกใบ)
drop policy if exists overtime_delete on public.overtime_requests;
create policy overtime_delete on public.overtime_requests
  for delete to authenticated
  using (
    coalesce(public.app_role(), '') = 'admin'
    or (coalesce(public.app_role(), '') = 'manager' and status = 'pending')
  );

-- ═══ 6. view ที่หน้าจออ่าน ═══
-- security_invoker = on สำคัญ ไม่ใส่ = view รันด้วยสิทธิ์เจ้าของ RLS ข้างบนจะไม่ทำงาน
create or replace view public.v_overtime
with (security_invoker = on) as
select
  o.id,
  o.staff_id,
  sm.name                                        as staff_name,
  o.work_date,
  o.hours,
  o.rate_per_hour,
  public.ot_amount(o.hours, o.rate_per_hour)     as amount,
  o.status,
  o.note,
  o.requested_by,
  o.requested_at,
  o.decided_by,
  o.decided_at
from public.overtime_requests o
join public.staff_members sm on sm.id = o.staff_id;

comment on view public.v_overtime is
  'คำขอ OT พร้อมยอดเงินที่คิดจากฟังก์ชันกลาง — ฝั่ง UI อ่าน amount จากที่นี่ ห้ามคูณเอง';
