-- คอมแพ็กเกจ 3% ไหลเข้ารายได้รายคน
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-package-commission-design.md
--
-- drop แล้วสร้างใหม่ (เหตุผลเดียวกับ migration 20261201110000: create or replace view
-- ต่อท้ายคอลัมน์ได้เท่านั้น คอลัมน์ใหม่จะไปห้อยหลัง total_income ซึ่งอ่านยาก)
drop view if exists public.v_staff_month;
drop view if exists public.v_staff_month_days;

-- ── ชั้นที่ 1: วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ได้ (ไม่มียอดเงินเดือน/คอม) ──
--
-- เดือนของคนคนหนึ่งมาจากสองทาง: วันที่เขาเข้างาน และเดือนที่เขาเชียร์ขายได้
-- ที่ต้อง union ทางที่สอง: ถ้านับจาก attendance อย่างเดียว คนที่เชียร์ขายได้
-- ในเดือนที่ไม่ได้ลงเข้างานเลย (ร้านลืมติ๊ก) จะไม่มีแถวของเดือนนั้น
-- → คอมของเขาหายจากหน้ารายได้รายคนเงียบ ๆ ทั้งที่หน้า /packages ยังเห็น
create view public.v_staff_month_days
with (security_invoker = on) as
with months as (
  select sm.id as staff_id, date_trunc('month', a.work_date)::date as month
  from public.staff_members sm
  join public.attendance a
    on a.staff_id = sm.id
    or (sm.therapist_id is not null and a.therapist_id = sm.therapist_id)
  union
  select sm.id, date_trunc('month', t.topup_date)::date
  from public.staff_members sm
  join public.member_topups t
    on t.sold_by_staff_id = sm.id
    or (sm.therapist_id is not null and t.sold_by_therapist_id = sm.therapist_id)
  where t.is_active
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
       and d.status = 'ใช้ประกัน')                                    as guarantee_days,
  (select count(*) from public.overtime_requests o
     where o.staff_id = m.staff_id
       and o.status = 'approved'
       and date_trunc('month', o.work_date)::date = m.month)          as ot_days,
  -- นับทั้งสองฝั่งของคนคนเดียว (บูมขายฝั่งหมอก็เป็นของเธอ) — ใบเดียวนับครั้งเดียว
  -- เพราะ check member_topups_one_seller ห้ามตั้งคนเชียร์สองฝั่งในใบเดียว
  (select count(*) from public.member_topups t
     where t.is_active
       and (t.sold_by_staff_id = m.staff_id
            or (sm.therapist_id is not null and t.sold_by_therapist_id = sm.therapist_id))
       and date_trunc('month', t.topup_date)::date = m.month)         as package_topups
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ขายได้ รายคนรายเดือน — ไม่มียอดเงินเดือน/OT/คอม จึงเปิดให้ทุกคนที่ล็อกอินอ่านได้';

-- ── ชั้นที่ 2: เงินทั้งหมด (เฉพาะ admin เพราะ inner join staff_pay) ──
create view public.v_staff_month
with (security_invoker = on) as
select
  d.staff_id,
  d.name,
  d.role,
  d.therapist_id,
  d.month,
  d.reception_days,
  d.therapist_days,
  d.commission,
  d.guarantee_days,
  d.ot_days,
  d.package_topups,
  sp.base_salary,
  public.staff_daily_rate(sp.base_salary)                            as daily_rate,
  public.staff_daily_rate(sp.base_salary) * d.therapist_days         as salary_deduction,
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)     as net_salary,
  ot.amount                                                          as ot_amount,
  pkg.amount                                                         as package_commission,
  -- รวมรับจริงของเดือน = เงินเดือนหลังหักวันหมอ + ค่ามือหมอ + OT ที่อนุมัติแล้ว + คอมแพ็กเกจ
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)
    + d.commission
    + ot.amount
    + pkg.amount                                                     as total_income
from public.v_staff_month_days d
join public.staff_pay sp on sp.staff_id = d.staff_id
left join lateral (
  select coalesce(sum(public.ot_amount(o.hours, o.rate_per_hour)), 0) as amount
  from public.overtime_requests o
  where o.staff_id = d.staff_id
    and o.status = 'approved'
    and date_trunc('month', o.work_date)::date = d.month
) ot on true
left join lateral (
  select coalesce(sum(public.package_commission(t.cash_received)), 0) as amount
  from public.member_topups t
  where t.is_active
    and (t.sold_by_staff_id = d.staff_id
         or (d.therapist_id is not null and t.sold_by_therapist_id = d.therapist_id))
    and date_trunc('month', t.topup_date)::date = d.month
) pkg on true;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนหลังหักวันหมอ + ค่ามือ + OT + คอมแพ็กเกจ 3%) — เฉพาะ admin เพราะ inner join staff_pay';

-- staff_salary_expected ไม่แตะโดยเจตนา: ยอดนั้นคือ "เงินเดือน + OT ที่จ่ายเป็นก้อนเดียว"
-- ส่วนคอมแพ็กเกจยังไม่ได้ตกลงว่าจ่ายไปกับงวดไหน (ของหมอน่าจะไปกับค่ามือ)
-- ถ้าใส่เข้าไปเดา ๆ กล่องยืนยันการจ่ายจะเทียบกับรายจ่ายจริงไม่ตรงทุกเดือน
