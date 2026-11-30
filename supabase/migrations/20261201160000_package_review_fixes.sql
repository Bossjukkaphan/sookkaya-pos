-- แก้ตามผลรีวิวทั้งสาขาของคอมแพ็กเกจ 3% (30 พ.ย. 2569) — ฝั่งฐานข้อมูล 2 ข้อ
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-package-commission-design.md

-- ═══ 1 คอมรายใบบนหน้าตรวจสอบ (สเปกข้อ 6.1 ขอไว้แต่รอบแรกทำตกไป) ═══
--
-- หน้า /packages แสดง วัน · ลูกค้า · แพ็กเกจ · เงินสด แต่ไม่มีคอมรายใบ
-- เพราะฝั่ง TS คิด 3% เองไม่ได้ (สูตรเงินอยู่ที่เดียว) และไม่มี view ไหนให้ค่ารายใบ
-- → เจ้าของร้านต้องคิดเลขในหัวบนหน้าที่สร้างมาเพื่อตรวจสอบ
--
-- view นี้แก้ให้ถูกทาง: ให้ SQL เป็นคนคิดแล้วส่งตัวเลขรายใบขึ้นหน้าจอ
create or replace view public.v_package_topups
with (security_invoker = true) as
select
  t.id,
  t.topup_date,
  date_trunc('month', t.topup_date)::date          as month,
  t.customer_id,
  c.name                                           as customer_name,
  c.nickname                                       as customer_nickname,
  t.tier,
  t.cash_received,
  public.package_commission(t.cash_received)       as commission,
  t.sold_by_staff_id,
  t.sold_by_therapist_id
from public.member_topups t
left join public.customers c on c.id = t.customer_id
where t.is_active;

comment on view public.v_package_topups is
  'ใบเติมเงินพร้อมคอม 3% รายใบสำหรับหน้าตรวจสอบ — ฝั่ง UI อ่าน commission จากที่นี่ ห้ามคิด % เอง';

-- ═══ 2 เดือนที่มีแต่คอม (ไม่ได้เข้างานเลย) ของคนที่ลาออกไปแล้ว ไม่ควรโชว์เงินเดือนเต็มเดือน ═══
--
-- migration 20261201130000 เพิ่ม union ใน months CTE เพื่อไม่ให้คอมของคนที่ขายได้
-- ในเดือนที่ร้านลืมติ๊กเข้างานหายไปจากหน้ารายได้รายคน — ถูกต้องสำหรับคนที่ยังทำงานอยู่
--
-- แต่กับ "คนที่ลาออกไปแล้ว" มันสร้างแถวเดือนที่ไม่เคยมี แล้ว v_staff_month คิด
-- net_salary = เงินเดือนเต็ม (เพราะวันหมอ = 0 จึงไม่มีอะไรให้หัก) — สามคนที่ปิดชื่อไปแล้ว
-- ยังมีเงินเดือนค้างในตาราง staff_pay (20,000 / 15,000 / 12,000) ถ้าวันหนึ่งมีใครระบุ
-- ให้เขาเป็นคนเชียร์ของเดือนหลังลาออก หน้า /team/<คนนั้น> จะขึ้น "รวมรับจริงเดือนนี้ 20,000 ฿"
-- ซึ่งไม่จริงสักบาท (ยังไม่ถึงกับจ่ายผิด เพราะ staff_salary_expected กรอง is_active อยู่แล้ว
-- และไม่มีหน้าไหนรวม v_staff_month ข้ามคน — แต่มันโกหกบนหน้าจอ)
--
-- แก้ที่แคบที่สุด: union เฉพาะคนที่ยังทำงานอยู่ · คอมของคนที่ลาออกยังเห็นครบที่ /packages
-- ซึ่งเป็นหน้าที่ใช้ตรวจสอบและจ่ายจริงอยู่แล้ว
drop view if exists public.v_staff_month;
drop view if exists public.v_staff_month_days;

create view public.v_staff_month_days
with (security_invoker = true) as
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
    and sm.is_active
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
  (select count(*) from public.member_topups t
     where t.is_active
       and (t.sold_by_staff_id = m.staff_id
            or (sm.therapist_id is not null and t.sold_by_therapist_id = sm.therapist_id))
       and date_trunc('month', t.topup_date)::date = m.month)         as package_topups
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ขายได้ รายคนรายเดือน — ไม่มียอดเงินเดือน/OT/คอม จึงเปิดให้ทุกคนที่ล็อกอินอ่านได้';

create view public.v_staff_month
with (security_invoker = true) as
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
