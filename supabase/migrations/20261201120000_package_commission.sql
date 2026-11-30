-- คอมมิชชั่นเชียร์ขายแพ็กเกจสมาชิก 3% — คนเชียร์ สูตร และวิวสรุปรายเดือน
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-package-commission-design.md
--
-- กติกาของเจ้าของร้าน: 3% ของยอดสมาชิกที่ลูกค้าสมัครในเดือนนั้น แบ่งให้คนที่เชียร์ขาย
-- ตามสัดส่วนที่ขายได้ · ขายได้ก่อนนวด = คอมของพนักงานต้อนรับ (หน้าบ้าน) ·
-- ขายได้หลังนวดเสร็จโดยมีหมอมาด้วยที่เคาน์เตอร์ = คอมของหมอคนนั้น (หลังบ้าน)
--
-- "แบ่งตามสัดส่วน" = 3% ของยอดที่ตัวเองขาย (pool × own/total = 0.03 × own)
-- จึงคิดตรงจากยอดของแต่ละคนได้เลย ไม่ต้องรอปิดเดือนเพื่อหาตัวหาร — สำคัญเพราะ
-- เจ้าของร้านดูกลางเดือนได้และตัวเลขของคนที่ขายไปแล้วไม่ขยับเมื่อคนอื่นขายเพิ่ม

-- ═══ 1. ใครเชียร์ขายใบนี้ ═══
--
-- สองคอลัมน์ไม่ใช่ (kind, id) เดียว เพราะอยากได้ FK จริงทั้งสองฝั่ง
-- รูปแบบเดียวกับ attendance.staff_id / attendance.therapist_id ที่ใช้อยู่ทั้งระบบ
--
-- ทั้งคู่ว่าง = "ไม่มีคนเชียร์ / ยังไม่ระบุ" ซึ่งเป็นสถานะที่ถูกต้องตามจริง ไม่ใช่ข้อมูลผิด
-- (ของเก่าทั้ง 154 ใบจะเป็นแบบนี้ตอนเริ่ม — ระบบต้องไม่ฟ้องว่าผิด แค่ทวงให้เห็น)
alter table public.member_topups
  add column if not exists sold_by_staff_id uuid references public.staff_members(id),
  add column if not exists sold_by_therapist_id uuid references public.therapists(id);

comment on column public.member_topups.sold_by_staff_id is
  'คนเชียร์ขายฝั่งหน้าบ้าน (พนักงานต้อนรับ) — ขายได้ก่อนลูกค้ารับบริการนวด';
comment on column public.member_topups.sold_by_therapist_id is
  'คนเชียร์ขายฝั่งหลังบ้าน (หมอนวด) — ขายได้หลังนวดเสร็จที่เคาน์เตอร์';

-- ใบเดียวมีคนเชียร์ได้คนเดียว ไม่งั้นคอม 3% จะถูกจ่ายสองรอบจากใบเดียวกัน
alter table public.member_topups
  drop constraint if exists member_topups_one_seller;
alter table public.member_topups
  add constraint member_topups_one_seller
  check (not (sold_by_staff_id is not null and sold_by_therapist_id is not null));

create index if not exists member_topups_sold_by_staff_idx
  on public.member_topups (sold_by_staff_id) where sold_by_staff_id is not null;
create index if not exists member_topups_sold_by_therapist_idx
  on public.member_topups (sold_by_therapist_id) where sold_by_therapist_id is not null;

-- ═══ 2. สูตรเงิน — อัตรา 3% อยู่ที่นี่ที่เดียว ═══
--
-- ฐานคิดคือเงินสดที่ลูกค้าจ่ายจริง (cash_received) ไม่ใช่เครดิตที่ได้รับ
-- ซึ่งรวมโบนัสแถม — เจ้าของร้านเลือกเอง 30 พ.ย. 2569
--
-- ปัดเศษ "ต่อใบ" แล้วจึงรวม (ไม่ใช่รวมก่อนปัด) เพราะคอมเป็นของรายใบ
-- คนที่ขายใบเดียวต้องได้ยอดเดียวกันเสมอไม่ว่าเดือนนั้นมีใบอื่นกี่ใบ
--
-- ⚠️ ถ้าวันหนึ่งอัตราเปลี่ยน การแก้ฟังก์ชันนี้จะคิดใหม่ย้อนหลังทั้งหมด
-- ถ้าไม่ต้องการแบบนั้นต้องเพิ่มคอลัมน์ rate ในตารางแล้ว backfill ค่าเดิมก่อนเปลี่ยน
create or replace function public.package_commission(p_cash numeric)
returns numeric
language sql
immutable
as $$
  select round(coalesce(p_cash, 0) * 0.03)
$$;

comment on function public.package_commission(numeric) is
  'คอมเชียร์ขายแพ็กเกจ = 3% ของเงินสดที่ลูกค้าจ่ายจริง — อัตรา 3% อยู่ที่นี่ที่เดียว';

-- ═══ 3. สรุปรายคนรายเดือน ═══
--
-- join ตารางคนแบบธรรมดา (ไม่กรอง is_active/status) โดยเจตนา — คนที่ลาออกไปแล้ว
-- หรือหมอที่ปิดชื่อไปแล้วยังต้องโผล่ในเดือนที่เขาขายได้ ไม่งั้นเงินจะหายจากสรุป
create or replace view public.v_package_commission_month
with (security_invoker = on) as
select
  date_trunc('month', t.topup_date)::date                   as month,
  'reception'::text                                         as seller_kind,
  t.sold_by_staff_id                                        as seller_id,
  sm.name                                                   as seller_name,
  count(*)                                                  as topups,
  sum(t.cash_received)                                      as sold_amount,
  sum(public.package_commission(t.cash_received))           as commission
from public.member_topups t
join public.staff_members sm on sm.id = t.sold_by_staff_id
where t.is_active
group by 1, 2, 3, 4

union all

select
  date_trunc('month', t.topup_date)::date                   as month,
  'therapist'::text                                         as seller_kind,
  t.sold_by_therapist_id                                    as seller_id,
  th.name                                                   as seller_name,
  count(*)                                                  as topups,
  sum(t.cash_received)                                      as sold_amount,
  sum(public.package_commission(t.cash_received))           as commission
from public.member_topups t
join public.therapists th on th.id = t.sold_by_therapist_id
where t.is_active
group by 1, 2, 3, 4;

comment on view public.v_package_commission_month is
  'คอมแพ็กเกจ 3% รายคนรายเดือน แยกหน้าบ้าน/หลังบ้าน — ฝั่ง UI อ่าน commission จากที่นี่ ห้ามคิด % เอง';

-- ═══ 4. ยอดรวมของเดือน + ยอดที่ยังไม่ระบุคนเชียร์ ═══
--
-- ยอดที่ยังไม่ระบุต้อง "มองเห็นได้" ไม่ใช่หายไปจากผลรวม ไม่งั้นเจ้าของร้าน
-- จะไม่มีทางรู้ว่ามีคอมที่ยังไม่ได้จ่ายให้ใครค้างอยู่เท่าไร
create or replace view public.v_package_month_totals
with (security_invoker = on) as
select
  date_trunc('month', t.topup_date)::date                        as month,
  count(*)                                                       as topups,
  sum(t.cash_received)                                           as sold_amount,
  sum(public.package_commission(t.cash_received))                as commission_pool,
  count(*) filter (
    where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
  )                                                              as unassigned_topups,
  coalesce(sum(t.cash_received) filter (
    where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
  ), 0)                                                          as unassigned_amount,
  coalesce(sum(public.package_commission(t.cash_received)) filter (
    where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
  ), 0)                                                          as unassigned_commission
from public.member_topups t
where t.is_active
group by 1;

comment on view public.v_package_month_totals is
  'ยอดแพ็กเกจสมาชิกรายเดือน คอม 3% ทั้งก้อน และส่วนที่ยังไม่ระบุคนเชียร์';
