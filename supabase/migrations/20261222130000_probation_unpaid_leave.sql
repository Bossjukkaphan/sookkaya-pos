-- ลาระหว่างทดลองงาน = ไม่ได้ค่าจ้างวันนั้น (เจ้าของร้านสั่ง 22 ธ.ค. 2569)
--
-- กติกาที่เจ้าของร้านเคาะ:
--   • วันหยุดประจำสัปดาห์ (สัปดาห์ละ 1 วัน) ยังได้เงินเหมือนเดิม — ไม่ใช่การลา
--   • วันที่ "ลา" ทุกประเภทระหว่างทดลองงาน ถูกหักออกจากเงินเดือน
--   • คนที่เข้าใหม่ตั้งแต่ 1 ม.ค. 2570 ใช้เงื่อนไขนี้ตั้งแต่วันแรก
--   • ป้าลำดวนรวมอยู่ด้วย (ยังทดลองงานถึง 11 มี.ค. 2570)
--
-- ⚠️ ด่านวันที่เริ่มใช้ 1 ม.ค. 2570: งวด พ.ย. 2569 จ่ายไปแล้วและเจ้าของร้านยืนยันว่า
-- เดือนนั้นป้าลำดวนทำงานเต็ม ไม่มีลาเลย ส่วน ธ.ค. 2569 มีใบลาอยู่ 1 ใบ (11 ธ.ค.)
-- ซึ่งลงไว้ตอนที่ยังไม่มีกติกานี้ จึงไม่ย้อนไปหัก — กติกาใหม่เริ่มนับ 1 ม.ค. 2570
--
-- ⚠️ หักด้วย staff_daily_rate(เงินเดือนเต็ม) ตัวเดียวกับที่หักวันไปยืนหมอ
-- ไม่ใช่เรตของยอดที่หารเดือนแรกแล้ว เหตุผลเดียวกับที่เขียนไว้ใน staff_month_net_salary

-- ═══ 1. อ่านค่าวันที่จากตาราง settings ═══
create or replace function public.setting_date(p_key text, p_default date)
returns date
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select nullif(trim(s.value), '')::date from public.settings s where s.key = p_key),
    p_default
  )
$$;

comment on function public.setting_date(text, date) is
  'อ่านค่าวันที่จากตาราง settings — ไม่มีคีย์หรือค่าว่าง คืนค่า default';

revoke all on function public.setting_date(text, date) from public;
revoke all on function public.setting_date(text, date) from anon;
grant execute on function public.setting_date(text, date) to authenticated, service_role;

insert into public.settings (key, value)
values ('probation_unpaid_leave_from', '2027-01-01')
on conflict (key) do nothing;

-- ═══ 2. นับวันลาที่ไม่ได้ค่าจ้างของเดือนนั้น ═══
--
-- นับเฉพาะ "การลา" ไม่นับ 'off' ซึ่งคือวันหยุดประจำสัปดาห์ตามปกติ
-- ในทางปฏิบัติระหว่างทดลองงานจะเหลือแค่ลาป่วยกับ 'leave' ของเดิม
-- เพราะวันหยุดชดเชยกับลากิจถูกด่านทดลองงานบล็อกไปแล้ว และพักร้อนต้องครบ 1 ปี
create or replace function public.staff_probation_unpaid_leave_days(
  p_staff_id uuid,
  p_month date
)
returns int
language sql
stable
set search_path = public
as $$
  select count(*)::int
    from public.shift_plans p
    join public.staff_members sm on sm.id = p.staff_id
   where p.staff_id = p_staff_id
     and p.plan in ('leave', 'personal', 'sick', 'vacation', 'holiday_comp')
     and date_trunc('month', p.work_date)::date = date_trunc('month', p_month)::date
     and p.work_date >= public.setting_date('probation_unpaid_leave_from', date '2027-01-01')
     and public.staff_probation_until(sm.started_on, sm.confirmed_on) is not null
     and p.work_date < public.staff_probation_until(sm.started_on, sm.confirmed_on)
$$;

comment on function public.staff_probation_unpaid_leave_days(uuid, date) is
  'จำนวนวันลาที่ไม่ได้ค่าจ้างของเดือนนั้น — เฉพาะวันที่ลาจริงระหว่างทดลองงาน ไม่นับวันหยุดประจำสัปดาห์';

revoke all on function public.staff_probation_unpaid_leave_days(uuid, date) from public;
revoke all on function public.staff_probation_unpaid_leave_days(uuid, date) from anon;
grant execute on function public.staff_probation_unpaid_leave_days(uuid, date) to authenticated, service_role;

-- ═══ 3. เงินเดือนสุทธิ: หักวันหมอ + วันลาระหว่างทดลองงาน ═══
--
-- drop ตัวเดิม 4 อาร์กิวเมนต์ก่อน ไม่ใช้ default เพราะจะกลายเป็นสองตัวที่เรียกได้เหมือนกัน
-- แล้ว Postgres จะไม่รู้ว่าจะเรียกตัวไหน
drop view if exists public.v_staff_month;
drop function if exists public.staff_month_net_salary(numeric, date, date, int);

create function public.staff_month_net_salary(
  p_base numeric,
  p_started_on date,
  p_month date,
  p_therapist_days int,
  p_unpaid_leave_days int
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select greatest(
    public.staff_month_base_salary(p_base, p_started_on, p_month)
      - public.staff_daily_rate(p_base)
        * (coalesce(p_therapist_days, 0) + coalesce(p_unpaid_leave_days, 0)),
    0
  )
$$;

comment on function public.staff_month_net_salary(numeric, date, date, int, int) is
  'เงินเดือนของเดือนนั้นหลังหักวันที่ไปเป็นหมอและวันลาที่ไม่ได้ค่าจ้าง — ไม่ติดลบ · สูตรเงินเดือนรายเดือนอยู่ที่นี่ที่เดียว';

revoke all on function public.staff_month_net_salary(numeric, date, date, int, int) from public;
revoke all on function public.staff_month_net_salary(numeric, date, date, int, int) from anon;
grant execute on function public.staff_month_net_salary(numeric, date, date, int, int) to authenticated, service_role;

-- ═══ 4. เพิ่มวันลาที่ไม่ได้ค่าจ้างเข้า view รายวัน ═══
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
  union
  -- เดือนที่ "เป็นลูกจ้างอยู่" แม้ไม่มีใครติ๊กเข้างานให้เลย — เงินเดือนไม่ได้ขึ้นกับการติ๊ก
  -- (ของจริง: ป้าลำดวนเริ่ม 12 พ.ย. แต่ไม่มีแถวเข้างานเดือน พ.ย. เลยสักวัน
  --  ถ้าไม่มีท่อนนี้ หน้ารายได้รายคนจะว่างทั้งเดือน ขณะที่ยอดงวดบวกเงินเดือนแกไปแล้ว)
  select sm.id, m::date
  from public.staff_members sm
  cross join lateral generate_series(
    date_trunc('month', sm.started_on),
    date_trunc('month', (now() at time zone 'Asia/Bangkok')::date),
    interval '1 month'
  ) m
  where sm.is_active
    and sm.started_on is not null
)
select
  m.staff_id,
  sm.name,
  sm.role,
  sm.therapist_id,
  sm.shares_package_pool,
  sm.started_on,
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
       and date_trunc('month', t.topup_date)::date = m.month)         as package_topups,
  public.staff_probation_unpaid_leave_days(m.staff_id, m.month)       as unpaid_leave_days
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ วัน OT ใบที่เชียร์ขายได้ และวันลาที่ไม่ได้ค่าจ้าง รายคนรายเดือน — ไม่มียอดเงินเดือน/OT/คอม';

-- ═══ 5. view รายได้รวมรายเดือน ═══
create view public.v_staff_month
with (security_invoker = true) as
select
  d.staff_id,
  d.name,
  d.role,
  d.therapist_id,
  d.month,
  d.started_on,
  d.reception_days,
  d.therapist_days,
  d.commission,
  d.guarantee_days,
  d.ot_days,
  d.package_topups,
  d.unpaid_leave_days,
  sp.base_salary,
  public.staff_month_base_salary(sp.base_salary, d.started_on, d.month) as month_base_salary,
  public.staff_daily_rate(sp.base_salary)                            as daily_rate,
  public.staff_daily_rate(sp.base_salary) * d.therapist_days         as salary_deduction,
  public.staff_daily_rate(sp.base_salary) * d.unpaid_leave_days      as unpaid_leave_deduction,
  public.staff_month_net_salary(sp.base_salary, d.started_on, d.month,
                                d.therapist_days::int, d.unpaid_leave_days::int)
                                                                     as net_salary,
  ot.amount                                                          as ot_amount,
  pkg.share                                                          as package_commission,
  d.shares_package_pool                                              as shares_package_pool,
  public.staff_month_net_salary(sp.base_salary, d.started_on, d.month,
                                d.therapist_days::int, d.unpaid_leave_days::int)
    + d.commission
    + ot.amount
    + pkg.share                                                      as total_income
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
  select coalesce(s.share, 0) as share
  from public.v_package_pool_share s
  where s.staff_id = d.staff_id
    and s.month = d.month
) pkg on true;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนของเดือนนั้นหลังหักวันหมอและวันลาทดลองงาน + ค่ามือ + OT + ส่วนแบ่งคอมกองต้อนรับ) — RLS ของ staff_pay เป็นด่าน';

-- ═══ 6. ยอดคาดหวังของงวดเงินเดือน — ต้องใช้สูตรเดียวกัน ═══
--
-- ถ้าลืมแก้ตรงนี้ ยอดคาดหวังจะไม่ตรงกับ view แล้วเช็กกระทบยอดจะ FAIL
create or replace function public.staff_salary_expected(p_month date)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_salary numeric;
  v_pool   numeric;
begin
  if coalesce(app_role(), '') not in ('admin', 'manager') then
    raise exception 'ไม่มีสิทธิ์ดูยอดเงินเดือน';
  end if;

  select coalesce(sum(
           public.staff_month_net_salary(
             sp.base_salary, sm.started_on, p_month, td.days,
             public.staff_probation_unpaid_leave_days(sm.id, p_month))
           + ot.amount
         ), 0)
    into v_salary
  from public.staff_members sm
  join public.staff_pay sp on sp.staff_id = sm.id
  left join lateral (
    select count(*)::int as days
    from public.attendance a
    where sm.therapist_id is not null
      and a.therapist_id = sm.therapist_id
      and date_trunc('month', a.work_date)::date = date_trunc('month', p_month)::date
  ) td on true
  left join lateral (
    select coalesce(sum(public.ot_amount(o.hours, o.rate_per_hour)), 0) as amount
    from public.overtime_requests o
    where o.staff_id = sm.id
      and o.status = 'approved'
      and date_trunc('month', o.work_date)::date = date_trunc('month', p_month)::date
  ) ot on true
  where sm.is_active;

  select coalesce(sum(s.share), 0)
    into v_pool
  from public.v_package_pool_share s
  where s.month = date_trunc('month', p_month)::date;

  return v_salary + v_pool;
end;
$$;

-- ═══ 7. สิทธิ์อ่าน view (drop ทำให้ grant เดิมหาย ต้องให้ใหม่ทุกตัว) ═══
revoke all on public.v_staff_month from anon;
revoke all on public.v_staff_month_days from anon;
grant select on public.v_staff_month to authenticated, service_role;
grant select on public.v_staff_month_days to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'assistant_readonly') then
    grant select on public.v_staff_month, public.v_staff_month_days to assistant_readonly;
  end if;
end $$;
