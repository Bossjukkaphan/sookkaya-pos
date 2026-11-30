-- เงินเดือนย้ายออกจาก staff_members มาอยู่ที่นี่ เพื่อล็อกให้เฉพาะเจ้าของร้านอ่านได้
--
-- เหตุ: staff_members ตั้ง RLS ไว้ qual = true ให้ authenticated ทุกคน (จำเป็น เพราะหน้า
-- เช็คอินต้องใช้รายชื่อ) และหน้า /team เปิดถึงระดับ manager ซึ่งเป็นบัญชีที่พนักงานหน้าร้าน
-- ใช้ร่วมกัน → นาทีที่เจ้าของร้านกรอกเงินเดือนจริง พนักงานจะเห็นและแก้ของกันเองได้ทันที
--
-- RLS ของ Postgres กันได้ทีละแถว ไม่ได้กันทีละคอลัมน์ การซ่อนการ์ดบนหน้าจอจึงไม่พอ
-- ต้องย้ายคอลัมน์ออกมาไว้ในตารางที่มี policy ของตัวเอง
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-staff-pay-privacy-and-dual-role-design.md

create table if not exists public.staff_pay (
  staff_id uuid primary key references public.staff_members(id) on delete cascade,
  base_salary numeric not null default 0 check (base_salary >= 0),
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.staff_pay enable row level security;

-- ตั้งใจมี policy เดียว และตั้งใจ *ไม่* ใส่ policy ให้ role assistant_readonly
-- ตารางอื่นในระบบมี assistant_readonly_select เพื่อให้ผู้ช่วย LINE อ่านได้
-- เงินเดือนต้องไม่อยู่ในนั้น ถ้าวันหลังมี cron ที่ต้องใช้เงินเดือนจริง ให้เรียกผ่าน
-- service role อย่างชัดเจน ไม่ใช่เปิด policy เพิ่มที่นี่
create policy staff_pay_admin on public.staff_pay
  for all to authenticated
  using (app_role() = 'admin')
  with check (app_role() = 'admin');

-- ย้ายค่าเดิมมาให้ครบทุกคน (รวมคนที่ลาออกแล้ว ประวัติจะได้ไม่ขาด)
insert into public.staff_pay (staff_id, base_salary)
select id, coalesce(base_salary, 0)
from public.staff_members
on conflict (staff_id) do nothing;

-- คอลัมน์ base_salary เดิมยัง *ไม่* ถูกทิ้งในไฟล์นี้ — ทิ้งใน migration แยก
-- หลัง deploy โค้ดที่เลิกอ่านมันแล้วเท่านั้น ไม่งั้นหน้า /commission บน production
-- จะพังทันทีในช่วงรอยต่อ (payout-amounts.ts ยังอ่านคอลัมน์นี้อยู่)

-- ผูกระเบียนพนักงานกับระเบียนหมอของคนเดียวกัน (พี่บูมเป็นได้ทั้งสองอย่าง)
-- unique กันไม่ให้พนักงานสองคนอ้างระเบียนหมอเดียวกัน · null = คนนั้นไม่ได้เป็นหมอ
alter table public.staff_members
  add column if not exists therapist_id uuid unique references public.therapists(id);

comment on column public.staff_members.therapist_id is
  'ระเบียนหมอของคนเดียวกัน (null = ไม่ได้เป็นหมอ) — ใช้บังคับกติกาวันละหนึ่งบทบาท';

-- ค้นด้วยชื่อฝั่งพนักงาน ไม่ใช่ id เพราะ id ฝั่งพนักงานอาจต่างกันระหว่างเครื่อง
-- ถ้าหาไม่เจอ update จะไม่แตะอะไรและไม่ล้ม
update public.staff_members
set therapist_id = '04b172e3-e506-43d4-b56c-a4691795ae8b'  -- บูม พาร์ตไทม์
where name = 'บูม รีเซฟชั่น';
