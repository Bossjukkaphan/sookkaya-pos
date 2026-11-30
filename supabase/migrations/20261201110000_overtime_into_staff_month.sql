-- ยอด OT ไหลเข้ารายได้รายคน ยอดคาดหวังเงินเดือน และป้ายแจ้งเตือน
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-overtime-design.md
--
-- drop แล้วสร้างใหม่ ไม่ใช่ create or replace: Postgres ให้ replace view
-- ได้เฉพาะการ "ต่อท้าย" คอลัมน์ ถ้าใช้ replace คอลัมน์ ot_days/ot_amount
-- จะต้องไปห้อยท้ายสุดหลัง total_income ซึ่งอ่านยากเวลาคนมาไล่ดูนิยาม view
drop view if exists public.v_staff_month;
drop view if exists public.v_staff_month_days;

-- ── ชั้นที่ 1: วันทำงาน ค่ามือ และจำนวนวัน OT (ไม่มีเงิน · ใครล็อกอินก็อ่านได้) ──
--
-- ot_days เปิดให้ผู้จัดการเห็นได้ (เป็นจำนวนวัน ไม่ใช่ยอดเงิน) ส่วนยอดเงิน OT
-- อยู่ชั้นที่ 2 ที่ล็อกไว้เฉพาะ admin เหมือนเงินเดือน — ไม่ใช่เพราะ 100 ฿ เป็นความลับ
-- แต่เพื่อไม่ให้บัญชีร่วมของหน้าร้านเห็น "ยอดรับจริงรวม" ของเพื่อนร่วมงาน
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
       and d.status = 'ใช้ประกัน')                                    as guarantee_days,
  -- นับเฉพาะใบที่เจ้าของร้านอนุมัติแล้ว — ใบ pending ยังไม่ใช่เงินของใคร
  (select count(*) from public.overtime_requests o
     where o.staff_id = m.staff_id
       and o.status = 'approved'
       and date_trunc('month', o.work_date)::date = m.month)          as ot_days
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงาน ค่ามือ และจำนวนวัน OT รายคนรายเดือน — ไม่มียอดเงินเดือน/OT จึงเปิดให้ทุกคนที่ล็อกอินอ่านได้';

-- ── ชั้นที่ 2: เงินเดือน OT และยอดรวม (เฉพาะ admin เพราะ inner join staff_pay) ──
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
  sp.base_salary,
  public.staff_daily_rate(sp.base_salary)                            as daily_rate,
  public.staff_daily_rate(sp.base_salary) * d.therapist_days         as salary_deduction,
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)     as net_salary,
  ot.amount                                                          as ot_amount,
  -- รวมรับจริงของเดือน = เงินเดือนหลังหักวันหมอ + ค่ามือหมอ + OT ที่อนุมัติแล้ว
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)
    + d.commission
    + ot.amount                                                      as total_income
from public.v_staff_month_days d
join public.staff_pay sp on sp.staff_id = d.staff_id
left join lateral (
  select coalesce(sum(public.ot_amount(o.hours, o.rate_per_hour)), 0) as amount
  from public.overtime_requests o
  where o.staff_id = d.staff_id
    and o.status = 'approved'
    and date_trunc('month', o.work_date)::date = d.month
) ot on true;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนหลังหักวันหมอ + ค่ามือ + OT) — เฉพาะ admin เพราะ inner join staff_pay';

-- ── ยอดรวมที่ต้องจ่ายของเดือน (admin + manager) ──
--
-- รวม OT เข้าไปด้วย เพราะ OT จ่ายพร้อมเงินเดือนก้อนเดียวกัน (เจ้าของร้านตัดสิน)
-- กล่องยืนยันการจ่ายจึงเทียบกับรายจ่ายหมวด "เงินเดือนพนักงานประจำ" ที่รวม OT แล้ว
--
-- ตั้งต้นจาก "ทุกคนที่ is_active" ไม่ใช่จากคนที่มีแถวเข้างาน — ไม่งั้นวันที่ 1
-- ของทุกเดือนยอดจะเป็น 0 แล้วไต่ขึ้น และคนที่ลาทั้งเดือนจะหลุดจากยอดเงียบ ๆ
--
-- ⚠️ coalesce(app_role(), '') ห้ามถอด — app_role() คืน NULL ได้ (anon / JWT ที่ไม่มีแถว
-- ใน profiles) และ `NULL not in (...)` ให้ผล NULL ซึ่ง if ไม่เข้า = ปล่อยผ่าน
create or replace function public.staff_salary_expected(p_month date)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v numeric;
begin
  if coalesce(app_role(), '') not in ('admin', 'manager') then
    raise exception 'ไม่มีสิทธิ์ดูยอดเงินเดือน';
  end if;

  select coalesce(sum(public.staff_net_salary(sp.base_salary, td.days) + ot.amount), 0)
    into v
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

  return v;
end;
$$;

comment on function public.staff_salary_expected(date) is
  'ยอดรวมเงินเดือน + OT ที่คาดว่าต้องจ่ายของเดือนนั้น (ตั้งต้นจากทุกคนที่ is_active แล้วหักวันหมอ) — admin + manager เท่านั้น';

revoke all on function public.staff_salary_expected(date) from public;
revoke all on function public.staff_salary_expected(date) from anon;
grant execute on function public.staff_salary_expected(date) to authenticated, service_role;

-- ── ป้ายแจ้งเตือนบนกระดิ่ง ──
--
-- สร้างใหม่ทั้งฟังก์ชันเพราะ layout_bootstrap เป็นนิพจน์ jsonb ก้อนเดียว
-- เพิ่มคีย์ ot_pending_count ที่คืน 0 ให้ทุกคนที่ไม่ใช่ admin — ไม่ใช่เรื่องความลับ
-- แต่คนเดียวที่กดอนุมัติได้คือเจ้าของร้าน ป้ายที่คนอื่นกดไม่ได้คือป้ายที่กวนเปล่า ๆ
create or replace function public.layout_bootstrap(p_today date)
returns jsonb
language sql
stable
set search_path = 'public'
as $function$
select jsonb_build_object(
  'profile', (
    select to_jsonb(p) from (
      select id, email, full_name, role from profiles where id = auth.uid()
    ) p
  ),
  -- นับทุก pending ไม่กรองวัน — รายการค้างข้ามวันต้องไม่หายจากป้าย (ดู comment เดิมใน layout.tsx)
  'pending_count', (select count(*) from queue_entries where status = 'pending'),
  -- ใบ OT ที่รอเจ้าของร้านตัดสิน — ไม่กรองเดือนด้วยเหตุผลเดียวกัน
  'ot_pending_count', case
    when coalesce(app_role(), '') = 'admin'
      then (select count(*) from overtime_requests where status = 'pending')
    else 0
  end,
  'birthdays', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'nickname', c.nickname))
    from customers c
    where c.birthday is not null
      and c.phone is not null
      -- เดือน-วันเกิดตรงวันนี้ ด้วยสูตร "1 ม.ค. + (เดือน-1) + (วัน-1)" — วันเกิด 29 ก.พ.
      -- ปีที่ไม่มี 29 ก.พ. จะไหลไป 1 มี.ค. ตรงกับพฤติกรรม Date.UTC ของ daysUntilBirthday ใน TS
      and (make_date(extract(year from p_today)::int, 1, 1)
           + ((extract(month from c.birthday)::int - 1) * interval '1 month')
           + ((extract(day from c.birthday)::int - 1) * interval '1 day'))::date = p_today
      -- cooldown 30 วันนับจากเที่ยงคืน UTC — ตรงกับ cooldownSince ฝั่ง TS
      and not exists (
        select 1 from crm_contacts cc
        where cc.customer_id = c.id
          and cc.list_type = 'birthday'
          and cc.created_at >= ((p_today - 30)::timestamp at time zone 'UTC')
      )
  ), '[]'::jsonb),
  'expense_reminders', coalesce((
    with duties(duty, due, category, window_days, min_amount, max_amount, item_prefix) as (
      -- รอบค่ามือหมอล่าสุดที่ผ่านมา: >20 → วันที่ 20 เดือนนี้ · >10 → วันที่ 10 · ไม่งั้นสิ้นเดือนก่อน
      select 'therapist_fee',
        case
          when extract(day from p_today)::int > 20
            then make_date(extract(year from p_today)::int, extract(month from p_today)::int, 20)
          when extract(day from p_today)::int > 10
            then make_date(extract(year from p_today)::int, extract(month from p_today)::int, 10)
          else (date_trunc('month', p_today) - interval '1 day')::date
        end,
        'HR / payroll (ค่ามือหมอ)', 3, 10000, null::numeric, null
      union all
      -- เงินเดือน: สิ้นเดือนก่อนหน้าเสมอ
      select 'salary', (date_trunc('month', p_today) - interval '1 day')::date,
        'เงินเดือนพนักงานประจำ', 3, 10000, null, null
      union all
      select 'electricity', (date_trunc('month', p_today) - interval '1 day')::date,
        'ค่าน้ำ / ค่าไฟ / Internet', 10, 2500, null, null
      union all
      select 'water', (date_trunc('month', p_today) - interval '1 day')::date,
        'ค่าน้ำ / ค่าไฟ / Internet', 10, 0, null, 'ค่าน้ำ'
      union all
      -- บิลเน็ต: วันที่ 12 เดือนนี้ถ้าผ่านแล้ว ไม่งั้นวันที่ 12 เดือนก่อน
      select 'internet',
        case
          when extract(day from p_today)::int > 12
            then make_date(extract(year from p_today)::int, extract(month from p_today)::int, 12)
          else (date_trunc('month', p_today) - interval '1 month')::date + 11
        end,
        'ค่าน้ำ / ค่าไฟ / Internet', 11, 400, 2500, null
    )
    select jsonb_agg(jsonb_build_object('duty', d.duty, 'due', to_char(d.due, 'YYYY-MM-DD')))
    from duties d
    -- ยังไม่มีรายการเข้าเกณฑ์ของงานนั้นตั้งแต่ D-window → ยังต้องเตือน
    where not exists (
      select 1 from expenses e
      where e.category = d.category
        and e.expense_date >= d.due - d.window_days
        and e.amount >= d.min_amount
        and (d.max_amount is null or e.amount < d.max_amount)
        and (d.item_prefix is null or e.item like d.item_prefix || '%')
    )
  ), '[]'::jsonb)
)
$function$;

comment on function public.layout_bootstrap(date) is
  'ข้อมูล layout ทั้งชุดใน round trip เดียว — โปรไฟล์ ป้ายคิวรออนุมัติ ป้าย OT (admin) วันเกิด และเตือนบันทึกค่าใช้จ่าย';
