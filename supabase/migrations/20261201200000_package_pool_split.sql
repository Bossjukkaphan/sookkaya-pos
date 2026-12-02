-- คอมแพ็กเกจ 3% ฝั่งต้อนรับเป็น "กองรวม" หารตามจำนวนวันที่มาทำงาน
--
-- เจ้าของร้านทวนกติกาใหม่ 1 ธ.ค. 2569 (แก้จาก migration 20261201120000 ที่คิดรายคน
-- ตามยอดที่ตัวเองขาย):
--
--   • ฝั่งพนักงานต้อนรับ — คอมทุกใบเข้ากองเดียวของเดือน ไม่ว่าใครขาย แล้วหารกัน
--     ในทีมต้อนรับ "ตามจำนวนวันที่มาทำงานในเดือนนั้น" · คนพาร์ทไทม์ไม่ร่วมแบ่ง
--   • ฝั่งหมอนวด — หมอคนไหนขาย คนนั้นได้คนเดียว (เหมือนเดิม) เริ่ม 1 ธ.ค. 2569
--   • พี่บูมที่เป็นได้ทั้งพนักงานและหมอ วันที่ลงเป็นหมอแล้วขายได้ → เข้ากองต้อนรับ
--     ไม่ใช่ของเธอคนเดียว เพราะเธอคือทีมต้อนรับ
--
-- ผลที่ตามมาโดยเจตนา: ใบที่ "ยังไม่ระบุคนเชียร์" ไม่ได้ค้างเงินไว้อีกแล้ว คอมของใบนั้น
-- เข้ากองไปตั้งแต่ต้น (28 ใบของ พ.ย. จึงไม่ต้องตามหาคนขายก่อนจ่าย) · ช่องคนเชียร์
-- ยังมีอยู่และยังควรกรอก แต่มีความหมายใหม่คือ "ผลงานใครขายได้" ไม่ใช่ "เงินของใคร"

-- ═══ 1. ใครร่วมแบ่งกองต้อนรับ ═══
--
-- ต้องเป็นธงชัดเจน ไม่ใช่เดาจากตำแหน่งหรือจาก "มีเงินเดือนไหม" — ตำแหน่งเป็นข้อความ
-- พิมพ์มือ (แม่บ้าน/พ่อบ้าน/อื่นๆ/พนักงานต้อนรับ...) ถ้าเดาจากข้อความ วันหนึ่งใครพิมพ์
-- ตำแหน่งใหม่ที่ไม่มีในลิสต์ คนนั้นจะหลุดหรือเข้ากองเงียบ ๆ โดยไม่มีใครรู้
alter table public.staff_members
  add column if not exists shares_package_pool boolean not null default true;

comment on column public.staff_members.shares_package_pool is
  'ร่วมแบ่งคอมแพ็กเกจกองต้อนรับไหม — ปิดสำหรับพาร์ทไทม์และคนที่ไม่ได้ยืนเคาน์เตอร์ (แม่บ้าน/พ่อบ้าน)';

-- ตั้งค่าเริ่มต้นตามคนที่มีอยู่จริงวันนี้ (เจ้าของร้านแก้ได้เองที่หน้าทีมงาน)
-- where ... in (...) ครั้งเดียวตอน migration ไม่ใช่กติกาถาวร — กติกาถาวรคือคอลัมน์ข้างบน
update public.staff_members
   set shares_package_pool = false
 where role in ('แม่บ้าน', 'พ่อบ้าน', 'อื่นๆ');

-- ═══ 2. ใบนี้เข้ากองต้อนรับ หรือเป็นของหมอคนเดียว ═══
--
-- กติกาอยู่ที่นี่ที่เดียว ทุก view เรียกตัวนี้ ห้ามเขียนเงื่อนไขซ้ำ
--
-- "หมอที่เป็นพนักงานด้วย" (มีแถวใน staff_members ที่ therapist_id ตรงกัน) = คนในทีมต้อนรับ
-- → ใบของเขาเข้ากอง · staff_members.therapist_id มี unique index อยู่แล้ว
-- จึงไม่มีทางที่หมอคนเดียวจะผูกกับพนักงานสองคน
create or replace function public.package_topup_is_pooled(p_sold_by_therapist_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_sold_by_therapist_id is null
      or exists (
           select 1 from public.staff_members sm
           where sm.therapist_id = p_sold_by_therapist_id
         )
$$;

comment on function public.package_topup_is_pooled(uuid) is
  'ใบเติมเงินใบนี้เข้ากองคอมฝั่งต้อนรับไหม — จริงเมื่อไม่ได้ระบุหมอ หรือหมอคนนั้นเป็นพนักงานของร้านด้วย';

-- ═══ 3. กองคอมของเดือน (ฝั่งต้อนรับ) ═══
create or replace view public.v_package_reception_pool
with (security_invoker = on) as
select
  date_trunc('month', t.topup_date)::date            as month,
  count(*)                                           as topups,
  sum(t.cash_received)                               as sold_amount,
  sum(public.package_commission(t.cash_received))    as pool
from public.member_topups t
where t.is_active
  and public.package_topup_is_pooled(t.sold_by_therapist_id)
group by 1;

comment on view public.v_package_reception_pool is
  'กองคอมแพ็กเกจ 3% ฝั่งต้อนรับรายเดือน — ทุกใบที่ไม่ใช่ของหมอล้วน ๆ รวมใบที่ยังไม่ระบุคนเชียร์';

-- ═══ 4. ส่วนแบ่งของแต่ละคน ═══
--
-- ปัดเศษ: floor ของทุกคนก่อน แล้วยกเศษที่เหลือให้คนที่มาทำงานมากที่สุด
-- (เสมอกันตัดสินด้วย staff_id ให้ผลคงที่) เพื่อให้ผลรวมส่วนแบ่ง = กองพอดีทุกบาท
-- ถ้าหารแล้วปัดธรรมดา ผลรวมจะขาดหรือเกินกองได้ แล้วด่านกระทบยอดจะฟ้องทุกเดือน
--
-- เดือนที่มีกองแต่ไม่มีใครเข้าข่าย (เช่น เม.ย.-มิ.ย. 2569 ที่ยังไม่มีระบบติ๊กเข้างาน)
-- จะไม่มีแถวที่นี่เลย — ยอดนั้นไปโผล่เป็น pool_undistributed ใน v_package_month_totals
-- ไม่ใช่หายเงียบ
create or replace view public.v_package_pool_share
with (security_invoker = on) as
with members as (
  select
    date_trunc('month', a.work_date)::date as month,
    a.staff_id,
    count(*)::int                          as days
  from public.attendance a
  join public.staff_members sm on sm.id = a.staff_id
  where a.staff_id is not null
    and sm.shares_package_pool
  group by 1, 2
),
joined as (
  select
    m.month,
    m.staff_id,
    m.days,
    p.pool,
    sum(m.days) over (partition by m.month)                                      as total_days,
    floor(p.pool * m.days / sum(m.days) over (partition by m.month))             as floor_share,
    row_number() over (partition by m.month order by m.days desc, m.staff_id)    as rn
  from members m
  join public.v_package_reception_pool p on p.month = m.month
)
select
  j.month,
  j.staff_id,
  sm.name,
  j.days,
  j.total_days,
  j.pool,
  j.floor_share
    + case
        when j.rn = 1
        then j.pool - sum(j.floor_share) over (partition by j.month)
        else 0
      end                                                                        as share
from joined j
join public.staff_members sm on sm.id = j.staff_id;

comment on view public.v_package_pool_share is
  'ส่วนแบ่งกองคอมแพ็กเกจของแต่ละคนในทีมต้อนรับ — หารตามวันที่มาทำงาน เศษไปที่คนที่มามากสุด · ผลรวม = กองพอดี';

-- ═══ 5. ยอดรวมของเดือน ═══
--
-- เพิ่มสองช่องใหม่: กองต้อนรับที่แบ่งไปแล้ว และส่วนที่ยังไม่มีใครรับ
-- (ยอด "ยังไม่ระบุคนเชียร์" เดิมยังอยู่ แต่ความหมายเปลี่ยนเป็นงานค้างกรอกข้อมูล
--  ไม่ใช่เงินค้างจ่ายแล้ว — เงินก้อนนั้นเข้ากองไปตั้งแต่ต้น)
drop view if exists public.v_package_month_totals;
create view public.v_package_month_totals
with (security_invoker = on) as
with base as (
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
  group by 1
)
select
  b.*,
  coalesce(rp.pool, 0)                                             as reception_pool,
  coalesce(sh.distributed, 0)                                      as pool_distributed,
  coalesce(rp.pool, 0) - coalesce(sh.distributed, 0)               as pool_undistributed,
  b.commission_pool - coalesce(rp.pool, 0)                         as therapist_commission
from base b
left join public.v_package_reception_pool rp on rp.month = b.month
left join lateral (
  select coalesce(sum(s.share), 0) as distributed
  from public.v_package_pool_share s
  where s.month = b.month
) sh on true;

comment on view public.v_package_month_totals is
  'ยอดแพ็กเกจรายเดือน · คอม 3% ทั้งก้อน · กองต้อนรับที่แบ่งแล้ว/ยังไม่มีใครรับ · คอมฝั่งหมอ · ใบที่ยังไม่ระบุคนเชียร์';

-- ═══ 6. รายได้รายคนรายเดือน — คอมของพนักงานคือ "ส่วนแบ่งกอง" ไม่ใช่ยอดที่ตัวเองขาย ═══
--
-- drop แล้วสร้างใหม่ (เหตุผลเดิมจาก 20261201130000: create or replace view
-- ต่อท้ายคอลัมน์ได้เท่านั้น คอลัมน์ใหม่จะไปห้อยหลัง total_income ซึ่งอ่านยาก)
drop view if exists public.v_staff_month;
drop view if exists public.v_staff_month_days;

-- ── ชั้นที่ 1: วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ได้ (ไม่มียอดเงินเดือน/คอม) ──
--
-- เดือนของคนคนหนึ่งมาจากสองทาง: วันที่เขาเข้างาน และเดือนที่เขาเชียร์ขายได้
-- (เหตุผลเดิมจาก 20261201130000 — คนที่เชียร์ขายได้ในเดือนที่ร้านลืมติ๊กเข้างาน
--  ต้องยังมีแถวของเดือนนั้น ไม่งั้นตัวเลขหายจากหน้ารายได้รายคนเงียบ ๆ)
--
-- ⚠️ ส่วนแบ่งกองมาจากวันเข้างานล้วน ๆ คนที่ไม่ได้ติ๊กเข้างานเลยจะได้ส่วนแบ่ง 0
-- ถึงจะเชียร์ขายได้ก็ตาม — นั่นคือกติกา "หารตามจำนวนวันที่มาทำงาน" ตรง ๆ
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
  sm.shares_package_pool,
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
  -- จำนวนใบที่ "ตัวเองเชียร์ขายได้" — ผลงาน ไม่ใช่เงิน (เงินคือส่วนแบ่งกอง)
  (select count(*) from public.member_topups t
     where t.is_active
       and (t.sold_by_staff_id = m.staff_id
            or (sm.therapist_id is not null and t.sold_by_therapist_id = sm.therapist_id))
       and date_trunc('month', t.topup_date)::date = m.month)         as package_topups
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ วัน OT และจำนวนใบที่เชียร์ขายได้ รายคนรายเดือน — ไม่มียอดเงินเดือน/OT/คอม';

-- ── ชั้นที่ 2: เงินทั้งหมด (inner join staff_pay → RLS ของ staff_pay เป็นด่าน) ──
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
  -- คอมของพนักงาน = ส่วนแบ่งกองต้อนรับของเดือนนั้น (ไม่ใช่ 3% ของยอดที่ตัวเองขาย)
  pkg.share                                                          as package_commission,
  d.shares_package_pool                                              as shares_package_pool,
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)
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
  'รายได้รวมรายคนรายเดือน (เงินเดือนหลังหักวันหมอ + ค่ามือ + OT + ส่วนแบ่งคอมกองต้อนรับ) — RLS ของ staff_pay เป็นด่าน';

-- ═══ 7. ยอดคาดหวังของงวดเงินเดือน ═══
--
-- โครงเปลี่ยน: เงินเดือน + OT คิดรายคนของ "คนที่ยังทำงานอยู่" เหมือนเดิม
-- แต่คอมแพ็กเกจเป็น "กองของเดือน" จึงบวกเข้าทั้งก้อนทีเดียว ไม่ใช่ไล่รายคน
--
-- ที่ต้องบวกทั้งก้อน ไม่ใช่เฉพาะคนที่ is_active: ถ้าใครลาออกกลางเดือน ส่วนแบ่งของเขา
-- ยังเป็นเงินที่ร้านต้องจ่ายในงวดนั้นจริง ตัดออกแล้วยอดคาดหวังจะต่ำกว่าที่จ่าย
-- ทุกครั้งที่มีคนออก (เงินเดือนกับ OT ยังตัดคนลาออกออกตามของเดิม — ตั้งใจให้ต่าง
-- เพราะเงินเดือนเป็นก้อนรายเดือนที่คนออกไปแล้วไม่ได้รับ ส่วนกองคอมแบ่งตามวันที่มาจริง)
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

  select coalesce(sum(public.staff_net_salary(sp.base_salary, td.days) + ot.amount), 0)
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
  'ยอดรวมเงินเดือน + OT ของคนที่ยังทำงานอยู่ + กองคอมแพ็กเกจที่แบ่งแล้วทั้งก้อน — admin + manager เท่านั้น';

revoke all on function public.staff_salary_expected(date) from public;
revoke all on function public.staff_salary_expected(date) from anon;
grant execute on function public.staff_salary_expected(date) to authenticated, service_role;

-- ═══ 8. สิทธิ์อ่าน view ═══
--
-- drop view ทำให้ grant เดิมหายไปด้วย ต้องให้ใหม่ทุกตัวที่ drop ไป ไม่ใช่แค่ตัวใหม่
-- (บทเรียนเดิมของโปรเจกต์: anon ที่ได้ SELECT ติดมากับ default privileges + app_role()
--  ที่เป็น NULL เคยทำให้ยอดเงินเดือนรั่ว — ตัดสิทธิ์ anon ออกตรง ๆ ที่นี่เลย)
revoke all on public.v_package_reception_pool from anon;
revoke all on public.v_package_pool_share from anon;
revoke all on public.v_package_month_totals from anon;
revoke all on public.v_staff_month from anon;
revoke all on public.v_staff_month_days from anon;

grant select on public.v_package_reception_pool to authenticated, service_role;
grant select on public.v_package_pool_share to authenticated, service_role;
grant select on public.v_package_month_totals to authenticated, service_role;
grant select on public.v_staff_month to authenticated, service_role;
grant select on public.v_staff_month_days to authenticated, service_role;

-- บัญชีผู้ช่วยอ่านอย่างเดียวมีเฉพาะบนโปรดักชัน — เช็กก่อนให้สิทธิ์ ไม่งั้น migration
-- จะล้มบนเครื่องที่ยังไม่มี role นี้
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'assistant_readonly') then
    grant select on
      public.v_package_reception_pool,
      public.v_package_pool_share,
      public.v_package_month_totals,
      public.v_staff_month,
      public.v_staff_month_days
    to assistant_readonly;
  end if;
end $$;
