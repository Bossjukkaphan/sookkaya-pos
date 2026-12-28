-- ตัดสิทธิ์ลาพักร้อนออกจากระบบทั้งหมด (เจ้าของร้านสั่ง 28 ธ.ค. 2569)
--
-- เดิมประกาศไว้ปีละ 6 วัน เมื่อทำงานครบ 1 ปี เจ้าของร้านสั่งให้เอาออก
-- ทั้งจากระบบและจากเอกสารแจ้งพนักงาน ไม่ให้มีสิทธิ์ข้อนี้อีก
--
-- ⚠️ แจ้งเจ้าของร้านแล้วว่าวันหยุดพักผ่อนประจำปีเป็นสิทธิ์ตาม
-- พ.ร.บ.คุ้มครองแรงงาน ม.30 (ครบ 1 ปี ต้องได้ไม่น้อยกว่า 6 วันทำงาน)
-- ต่างจากวันหยุดชดเชยที่กฎหมายเปิดให้เลือกวิธีได้ · เจ้าของร้านยืนยันให้ตัด
-- migration นี้ย้อนกลับได้ด้วยการ revert PR ทั้งก้อน
--
-- ไม่มีข้อมูลเก่าต้องย้าย: ตรวจ shift_plans แล้วมีแค่ plan 'off' กับ 'leave'
-- ไม่เคยมีแถว 'vacation' สักแถวเดียว (ระเบียบยังไม่เริ่มใช้ รอ 1 ม.ค. 2570)

-- ═══ 1. ด่านกันตอนบันทึก — ตัดสาขา vacation ═══
create or replace function public.shift_plans_leave_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_year int; v_entitled int; v_used int; v_month_used int; v_month_cap int;
  v_started date; v_confirmed date; v_probation_until date;
  v_role text; v_away int; v_blackout text;
begin
  if new.plan not in ('holiday_comp', 'personal') then
    return new;
  end if;

  if new.staff_id is null then
    raise exception 'วันหยุดชดเชยกับลากิจ เป็นสิทธิ์ของพนักงานที่รับเป็นเงินเดือน — พี่หมอนวดคิดค่ามือตามคิวที่ทำจริง ถ้าหยุดให้ลง "หยุด" หรือ "ลา" แทน';
  end if;

  v_year := extract(year from new.work_date)::int;
  select sm.started_on, sm.confirmed_on, sm.role
    into v_started, v_confirmed, v_role
    from public.staff_members sm where sm.id = new.staff_id;

  v_probation_until := public.staff_probation_until(v_started, v_confirmed);
  if v_probation_until is not null and new.work_date < v_probation_until then
    raise exception 'ยังอยู่ระหว่างทดลองงานถึง % — วันหยุดชดเชยกับลากิจใช้ได้เมื่อพ้นทดลองงาน (สิทธิ์ยังสะสมไว้ ไม่หาย)',
      to_char(v_probation_until, 'DD/MM/') || (extract(year from v_probation_until)::int + 543)::text;
  end if;

  if new.plan = 'holiday_comp' then
    if extract(isodow from new.work_date) >= 6 then
      raise exception 'วันหยุดชดเชยใช้ได้เฉพาะวันจันทร์–ศุกร์ (เสาร์-อาทิตย์เป็นวันที่ร้านแน่นที่สุด)';
    end if;

    if public.is_leave_blackout(new.work_date) then
      v_blackout := public.leave_blackout_label(new.work_date);
      raise exception 'วันที่ % อยู่ใน% — วันหยุดชดเชยใช้ช่วงนี้ไม่ได้ ให้เลื่อนไปวันอื่น (สิทธิ์ไม่หาย)',
        to_char(new.work_date, 'DD/MM'), coalesce(' ' || v_blackout, 'ช่วงที่ร้านแน่น');
    end if;

    v_entitled := public.staff_holiday_comp_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
      raise exception 'ปี % ยังไม่มีสิทธิ์วันหยุดชดเชย (ระเบียบเริ่ม 1 ม.ค. 2570)', v_year + 543;
    end if;

    select count(*) into v_used from public.shift_plans sp
     where sp.staff_id = new.staff_id and sp.plan = 'holiday_comp'
       and extract(year from sp.work_date) = v_year and sp.id <> new.id;

    if v_used >= v_entitled then
      raise exception 'ใช้สิทธิ์วันหยุดชดเชยครบ % วันแล้วในปี %', v_entitled, v_year + 543;
    end if;
  end if;

  v_month_cap := ceil(public.setting_numeric('selectable_leave_days_per_month', 2))::int;

  select count(*) into v_month_used from public.shift_plans sp
   where sp.staff_id = new.staff_id and sp.plan in ('holiday_comp', 'personal')
     and date_trunc('month', sp.work_date) = date_trunc('month', new.work_date)
     and sp.id <> new.id;

  if v_month_used >= v_month_cap then
    raise exception 'เดือนนั้นใช้วันหยุดที่เลือกเองครบ % วันแล้ว (นับวันหยุดชดเชยกับลากิจรวมกัน) — เลือกเดือนอื่น', v_month_cap;
  end if;

  v_away := public.staff_same_role_away_count(new.staff_id, new.work_date, new.id);
  if v_away > 0 then
    raise exception 'วันที่ % มี%คนอื่นหยุดอยู่แล้ว ต้องเหลืออยู่ร้านอย่างน้อย 1 คน — ใครแจ้งก่อนได้ก่อน ให้เลือกวันอื่น',
      to_char(new.work_date, 'DD/MM'), coalesce(v_role || ' ', '');
  end if;

  return new;
end;
$function$;

-- ═══ 2. วันลาไม่ได้ค่าจ้างช่วงทดลองงาน — ตัด vacation ออกจากรายการ ═══
create or replace function public.staff_probation_unpaid_leave_days(p_staff_id uuid, p_month date)
returns integer
language sql
stable
set search_path to 'public'
as $function$
  select count(*)::int
    from public.shift_plans p
    join public.staff_members sm on sm.id = p.staff_id
   where p.staff_id = p_staff_id
     and p.plan in ('leave', 'personal', 'sick', 'holiday_comp')
     and date_trunc('month', p.work_date)::date = date_trunc('month', p_month)::date
     and p.work_date >= public.setting_date('probation_unpaid_leave_from', date '2027-01-01')
     and public.staff_probation_until(sm.started_on, sm.confirmed_on) is not null
     and p.work_date < public.staff_probation_until(sm.started_on, sm.confirmed_on)
$function$;

-- ═══ 3. ยอดคงเหลือรายคน — ตัดคอลัมน์ vac_* ทั้งชุด ═══
-- ต้อง drop ก่อนเพราะ create or replace ลดคอลัมน์ไม่ได้
drop view if exists public.v_leave_balance;

create view public.v_leave_balance
with (security_invoker = true)
as
with years as (
  select generate_series(
    2027,
    greatest(2027, extract(year from (now() at time zone 'Asia/Bangkok'))::int + 1)
  ) as year
)
select
  sm.id as staff_id,
  sm.name,
  sm.role,
  y.year,
  sm.started_on,
  public.staff_probation_until(sm.started_on, sm.confirmed_on) as probation_until,
  public.staff_holiday_comp_entitled(sm.started_on, y.year) as comp_entitled,
  coalesce(u.comp_used, 0)::int as comp_used,
  greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year) - coalesce(u.comp_used, 0), 0)::int as comp_remaining,
  ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3))::int as personal_paid_days,
  coalesce(u.personal_used, 0)::int as personal_used,
  greatest(coalesce(u.personal_used, 0)::numeric - ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3)), 0)::int as personal_unpaid_days,
  coalesce(u.sick_used, 0)::int as sick_used,
  ceil(public.setting_numeric('sick_leave_paid_days_per_year', 30))::int as sick_paid_cap,
  coalesce(u.legacy_used, 0)::int as legacy_leave_used,
  round(public.staff_daily_rate(sp.base_salary)
        * greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year) - coalesce(u.comp_used, 0), 0)::numeric) as comp_payout_baht
from public.staff_members sm
cross join years y
left join public.staff_pay sp on sp.staff_id = sm.id
left join lateral (
  select
    count(*) filter (where p.plan = 'holiday_comp') as comp_used,
    count(*) filter (where p.plan = 'personal')     as personal_used,
    count(*) filter (where p.plan = 'sick')         as sick_used,
    count(*) filter (where p.plan = 'leave')        as legacy_used
  from public.shift_plans p
  where p.staff_id = sm.id and extract(year from p.work_date) = y.year
) u on true
where sm.is_active and not sm.is_part_time;

comment on view public.v_leave_balance is
  'ยอดวันหยุดชดเชย ลากิจ ลาป่วย คงเหลือรายคนรายปี — ลาพักร้อนถูกตัดออก 28 ธ.ค. 2569 ตามคำสั่งเจ้าของร้าน';

grant select on public.v_leave_balance to authenticated;
revoke all on public.v_leave_balance from anon;

-- ═══ 4. เลิกรับค่า 'vacation' ที่ชั้นฐานข้อมูล ═══
alter table public.shift_plans drop constraint if exists shift_plans_vacation_staff_only;
alter table public.shift_plans drop constraint if exists shift_plans_plan_check;

alter table public.shift_plans
  add constraint shift_plans_plan_check
  check (plan in ('off', 'leave', 'holiday_comp', 'personal', 'sick'));

comment on column public.shift_plans.plan is
  'off = หยุดตามแผน · leave = ลา (ของเดิม) · holiday_comp = วันหยุดชดเชย · personal = ลากิจ · sick = ลาป่วย (เฉพาะ holiday_comp/personal ที่จำกัดเฉพาะพนักงานเงินเดือน)';

-- ═══ 5. เก็บกวาดของที่ไม่ใช้แล้ว ═══
drop function if exists public.staff_vacation_entitled(date, int);
delete from public.settings where key = 'vacation_days_per_year';
