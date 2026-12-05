-- วันเริ่มงาน + เงินเดือนเดือนแรกคิดตามวันตามปฏิทิน (เจ้าของร้านสั่ง 5 ธ.ค. 2569)
--
-- ปัญหา: `staff_pay` มีเงินเดือนค่าเดียว ไม่มีวันที่เริ่มมีผล · พอตั้งเงินเดือน
-- ป้าลำดวน 12,000 ฿ ยอดคาดหวังของ **ทุกเดือนย้อนหลัง** ก็บวก 12,000 ตามไปด้วย
-- ทั้งที่แกเพิ่งเริ่มงาน 12 พ.ย. 2569 · ยอดงวด พ.ย. จึงเด้งจาก 31,561 เป็น 43,561
--
-- กติกาที่เจ้าของร้านเลือก: **เดือนแรกหารตามวันตามปฏิทิน**
--   เงินเดือน ÷ 30 × จำนวนวันนับจากวันเริ่มงานถึงสิ้นเดือน (ไม่เกินเงินเดือนเต็ม)
--   ป้าลำดวน พ.ย.: 12,000 ÷ 30 = 400 ฿/วัน × 19 วัน (12–30 พ.ย.) = 7,600 ฿
-- ไม่ใช่ "จ่ายตามวันที่มาจริง" เพราะปกติพนักงานเงินเดือนได้เต็มเดือนอยู่แล้ว
-- ไม่ว่าจะหยุดสัปดาห์ละวัน — เดือนแรกจึงควรหารด้วยหลักเดียวกัน
--
-- เดือนก่อนวันเริ่มงาน = 0 · เดือนหลังจากนั้น = เต็มเดือนตามปกติ
-- คนเก่าที่ไม่ได้กรอกวันเริ่มงาน (null) = เต็มเดือนทุกเดือนเหมือนเดิม ไม่กระทบ

-- ═══ 1. ช่องวันเริ่มงาน ═══
alter table public.staff_members
  add column if not exists started_on date;

comment on column public.staff_members.started_on is
  'วันแรกที่เริ่มทำงาน — ใช้หารเงินเดือนเดือนแรก · null = ทำงานมาก่อนระบบ คิดเต็มเดือนทุกเดือน';

update public.staff_members
   set started_on = date '2026-11-12'
 where id = 'e293f64a-3749-4acf-b173-f8be632040a3'
   and name = 'ป้าลำดวน'
   and started_on is null;

-- ═══ 2. เงินเดือนของเดือนนั้น (หลังคิดวันเริ่มงาน แต่ยังไม่หักวันหมอ) ═══
--
-- least(...) กันเดือนที่มี 31 วัน: เริ่มวันที่ 1 จะได้ 400 × 31 = 12,400 เกินเงินเดือนเต็ม
create or replace function public.staff_month_base_salary(
  p_base numeric,
  p_started_on date,
  p_month date
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_base, 0) <= 0 then 0
    when p_started_on is null
      or p_started_on <= date_trunc('month', p_month)::date then coalesce(p_base, 0)
    when p_started_on
       > (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date then 0
    else least(
      public.staff_daily_rate(p_base)
        * ((date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date
           - p_started_on + 1),
      p_base
    )
  end
$$;

comment on function public.staff_month_base_salary(numeric, date, date) is
  'เงินเดือนที่ควรได้ของเดือนนั้นตามวันเริ่มงาน — เดือนแรกหารตามวันตามปฏิทิน (เงินเดือน ÷ 30 × วันที่เหลือของเดือน) · ก่อนเริ่มงาน = 0';

-- ═══ 3. เงินเดือนสุทธิของเดือน = เงินเดือนของเดือนนั้น − วันที่ไปเป็นหมอ ═══
--
-- ⚠️ ตัวหักยังใช้ `staff_daily_rate(เงินเดือนเต็ม)` ไม่ใช่ของยอดที่หารแล้ว
-- ส่งยอดที่หารแล้วเข้า staff_net_salary ตรง ๆ ไม่ได้ เพราะมันคิดเรตรายวัน
-- จากตัวเลขที่รับเข้าไป (7,600 ÷ 30 = 253) ซึ่งจะหักวันหมอน้อยกว่าที่ควร
create or replace function public.staff_month_net_salary(
  p_base numeric,
  p_started_on date,
  p_month date,
  p_therapist_days int
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select greatest(
    public.staff_month_base_salary(p_base, p_started_on, p_month)
      - public.staff_daily_rate(p_base) * coalesce(p_therapist_days, 0),
    0
  )
$$;

comment on function public.staff_month_net_salary(numeric, date, date, int) is
  'เงินเดือนของเดือนนั้นหลังหักวันที่ไปเป็นหมอ — ไม่ติดลบ · สูตรเงินเดือนรายเดือนอยู่ที่นี่ที่เดียว';

-- ═══ 4. view รายคนรายเดือน ═══
--
-- drop แล้วสร้างใหม่เพราะต้องแทรกคอลัมน์ใหม่กลางลำดับ (create or replace ต่อท้ายได้อย่างเดียว)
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
       and date_trunc('month', t.topup_date)::date = m.month)         as package_topups
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ขายได้ รายคนรายเดือน — ไม่มียอดเงินเดือน/OT/คอม · เดือนมาจากวันเข้างาน ใบที่ขายได้ และเดือนที่เป็นลูกจ้างอยู่';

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
  sp.base_salary,
  -- เงินเดือนที่ควรได้ของเดือนนี้ (เดือนแรกหารตามวันเริ่มงาน) — ฐานของทุกบรรทัดด้านล่าง
  public.staff_month_base_salary(sp.base_salary, d.started_on, d.month) as month_base_salary,
  public.staff_daily_rate(sp.base_salary)                            as daily_rate,
  public.staff_daily_rate(sp.base_salary) * d.therapist_days         as salary_deduction,
  public.staff_month_net_salary(sp.base_salary, d.started_on, d.month, d.therapist_days::int)
                                                                     as net_salary,
  ot.amount                                                          as ot_amount,
  pkg.share                                                          as package_commission,
  d.shares_package_pool                                              as shares_package_pool,
  public.staff_month_net_salary(sp.base_salary, d.started_on, d.month, d.therapist_days::int)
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
  select coalesce(sum(s.share), 0) as share
  from public.v_package_pool_share s
  where s.staff_id = d.staff_id
    and s.month = d.month
) pkg on true;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนของเดือนนั้นหลังหักวันหมอ + ค่ามือ + OT + ส่วนแบ่งคอมกองต้อนรับ) — RLS ของ staff_pay เป็นด่าน';

-- ═══ 5. ยอดคาดหวังของงวดเงินเดือน — ใช้สูตรเดียวกัน ═══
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
           public.staff_month_net_salary(sp.base_salary, sm.started_on, p_month, td.days)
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

comment on function public.staff_salary_expected(date) is
  'ยอดรวมเงินเดือน (คิดวันเริ่มงานแล้ว) + OT ของคนที่ยังทำงานอยู่ + กองคอมแพ็กเกจที่แบ่งแล้วทั้งก้อน — admin + manager เท่านั้น';

revoke all on function public.staff_salary_expected(date) from public;
revoke all on function public.staff_salary_expected(date) from anon;
grant execute on function public.staff_salary_expected(date) to authenticated, service_role;

-- ═══ 6. สิทธิ์อ่าน view (drop ทำให้ grant เดิมหาย ต้องให้ใหม่ทุกตัว) ═══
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
