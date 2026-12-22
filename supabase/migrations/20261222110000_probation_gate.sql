-- ทดลองงาน: สิทธิ์ที่เลือกวันเองได้ต้องรอพ้นทดลองงานก่อน (เจ้าของร้านสั่ง 22 ธ.ค. 2569)
--
-- เหตุผลของเจ้าของร้าน: ถ้าคนเพิ่งเข้าทำงานอาทิตย์แรกลากิจรวด 3 วันได้เลย
-- ร้านเสียหาย เพราะยังไม่รู้ด้วยซ้ำว่าคนนี้จะผ่านทดลองงานหรือไม่
--
-- ⚠️ แก้สมมติฐานที่ผิดของ migration ก่อนหน้าด้วย
-- เดิม staff_vacation_entitled() ถือว่า "ไม่ได้กรอกวันเริ่มงาน = ทำมาก่อนมีระบบ = ครบ 1 ปีแล้ว"
-- ซึ่งใจดีเกินไปและไม่จริง — เจ้าของร้านยืนยันว่าพนักงานต้อนรับยังไม่มีใครทำครบ 1 ปีเลย
-- เปลี่ยนเป็น "ไม่รู้ = ยังไม่ให้สิทธิ์" ให้พลาดไปทางที่ปลอดภัยกับเงินของร้าน
-- พอกรอกวันเริ่มงานจริงเข้าไป ตัวเลขจะขึ้นเองทันที

-- ═══ 1. วันบรรจุเป็นพนักงานประจำ ═══
--
-- null = ยังไม่บรรจุ → คำนวณจาก วันเริ่มงาน + จำนวนวันทดลองงาน แทน
-- กรอกวันบรรจุจริงเมื่อไร ค่านั้นชนะการคำนวณเสมอ (บางคนอาจบรรจุก่อนหรือหลังครบ 119 วัน)
alter table public.staff_members
  add column if not exists confirmed_on date;

comment on column public.staff_members.confirmed_on is
  'วันที่บรรจุเป็นพนักงานประจำ (พ้นทดลองงาน) — null = ยังไม่บรรจุ ให้คิดจาก started_on + probation_days';

insert into public.settings (key, value)
values ('probation_days', '119')
on conflict (key) do nothing;

-- ═══ 2. พ้นทดลองงานวันไหน ═══
--
-- คืน null = "ไม่อยู่ในช่วงทดลองงาน" ซึ่งครอบสองกรณี:
--   • บรรจุไปแล้ว
--   • ไม่ได้กรอกวันเริ่มงาน (คนเก่าที่ทำมาก่อนมีระบบ) — ถือว่าพ้นแล้ว
--
-- ⚠️ ตั้งใจให้ต่างจาก staff_vacation_entitled() ที่ถือว่า "ไม่รู้ = ไม่ให้สิทธิ์"
-- เพราะสองเรื่องนี้พลาดไปคนละทาง: เดาผิดเรื่องทดลองงานจะไปบล็อกคนเก่าที่ทำมานาน
-- ทำให้บันทึกวันลาไม่ได้ทั้งที่เขามีสิทธิ์ · ส่วนเดาผิดเรื่องพักร้อนคือร้านเสียเงินฟรี
create or replace function public.staff_probation_until(
  p_started_on date,
  p_confirmed_on date
)
returns date
language sql
stable
set search_path = public
as $$
  select case
    when p_confirmed_on is not null then p_confirmed_on
    when p_started_on is null then null
    else p_started_on + (ceil(public.setting_numeric('probation_days', 119))::int)
  end
$$;

comment on function public.staff_probation_until(date, date) is
  'วันแรกที่พ้นทดลองงาน — null = ไม่อยู่ในช่วงทดลองงาน (บรรจุแล้ว หรือไม่ได้กรอกวันเริ่มงาน)';

-- ═══ 3. พักร้อน: ไม่รู้วันเริ่มงาน = ยังไม่มีสิทธิ์ ═══
create or replace function public.staff_vacation_entitled(
  p_started_on date,
  p_year int
)
returns int
language sql
stable
set search_path = public
as $$
  with q as (
    select public.setting_numeric('vacation_days_per_year', 6) as days,
           case when p_started_on is null then null
                else (p_started_on + interval '1 year')::date end as anniv
  )
  select case
    when p_year is null or p_year < 2027 then 0
    -- ไม่ได้กรอกวันเริ่มงาน = ยังไม่รู้ว่าครบ 1 ปีหรือยัง → ยังไม่ให้สิทธิ์
    when (select anniv from q) is null then 0
    when (select anniv from q) > make_date(p_year, 12, 31) then 0
    when (select anniv from q) <= make_date(p_year, 1, 1) then ceil((select days from q))::int
    else ceil(
      (select days from q) * (13 - extract(month from (select anniv from q))) / 12
    )::int
  end
$$;

comment on function public.staff_vacation_entitled(date, int) is
  'สิทธิ์ลาพักร้อนของคนนั้นในปีนั้น (วัน) — เกิดเมื่อทำงานครบ 1 ปี · ปีที่ครบรอบหารตามเดือนที่เหลือ ปัดขึ้น · ไม่ได้กรอกวันเริ่มงาน = 0';

-- ═══ 4. ด่าน: ระหว่างทดลองงาน ใช้วันหยุดชดเชยและลากิจไม่ได้ ═══
create or replace function public.shift_plans_leave_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year int;
  v_entitled int;
  v_used int;
  v_month_used int;
  v_month_cap int;
  v_started date;
  v_confirmed date;
  v_probation_until date;
begin
  if new.plan not in ('holiday_comp', 'personal', 'vacation') then
    return new;
  end if;

  v_year := extract(year from new.work_date)::int;
  select sm.started_on, sm.confirmed_on into v_started, v_confirmed
    from public.staff_members sm where sm.id = new.staff_id;

  -- ── ทดลองงาน: ชดเชยกับลากิจยังใช้ไม่ได้ (สิทธิ์ยังสะสมอยู่ ไม่หาย) ──
  v_probation_until := public.staff_probation_until(v_started, v_confirmed);
  if new.plan in ('holiday_comp', 'personal')
     and v_probation_until is not null
     and new.work_date < v_probation_until then
    raise exception 'ยังอยู่ระหว่างทดลองงานถึง % — วันหยุดชดเชยกับลากิจใช้ได้เมื่อพ้นทดลองงาน (สิทธิ์ยังสะสมไว้ ไม่หาย)',
      to_char(v_probation_until, 'DD/MM/') || (extract(year from v_probation_until)::int + 543)::text;
  end if;

  if new.plan = 'holiday_comp' then
    if extract(isodow from new.work_date) >= 6 then
      raise exception 'วันหยุดชดเชยใช้ได้เฉพาะวันจันทร์–ศุกร์ (เสาร์-อาทิตย์เป็นวันที่ร้านแน่นที่สุด)';
    end if;

    v_entitled := public.staff_holiday_comp_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
      raise exception 'ปี % ยังไม่มีสิทธิ์วันหยุดชดเชย (ระเบียบเริ่ม 1 ม.ค. 2570)', v_year + 543;
    end if;

    select count(*) into v_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan = 'holiday_comp'
       and extract(year from sp.work_date) = v_year
       and sp.id <> new.id;

    if v_used >= v_entitled then
      raise exception 'ใช้สิทธิ์วันหยุดชดเชยครบ % วันแล้วในปี %', v_entitled, v_year + 543;
    end if;
  end if;

  if new.plan = 'vacation' then
    v_entitled := public.staff_vacation_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
      if v_started is null then
        raise exception 'ยังไม่มีสิทธิ์ลาพักร้อน — ยังไม่ได้กรอกวันเริ่มงานของคนนี้ในระบบ';
      end if;
      raise exception 'ยังไม่มีสิทธิ์ลาพักร้อนในปี % — สิทธิ์เกิดเมื่อทำงานครบ 1 ปี', v_year + 543;
    end if;

    select count(*) into v_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan = 'vacation'
       and extract(year from sp.work_date) = v_year
       and sp.id <> new.id;

    if v_used >= v_entitled then
      raise exception 'ใช้สิทธิ์ลาพักร้อนครบ % วันแล้วในปี %', v_entitled, v_year + 543;
    end if;
  end if;

  if new.plan in ('holiday_comp', 'personal') then
    v_month_cap := ceil(public.setting_numeric('selectable_leave_days_per_month', 2))::int;

    select count(*) into v_month_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan in ('holiday_comp', 'personal')
       and date_trunc('month', sp.work_date) = date_trunc('month', new.work_date)
       and sp.id <> new.id;

    if v_month_used >= v_month_cap then
      raise exception 'เดือนนั้นใช้วันหยุดที่เลือกเองครบ % วันแล้ว (นับวันหยุดชดเชยกับลากิจรวมกัน) — เลือกเดือนอื่น', v_month_cap;
    end if;
  end if;

  return new;
end;
$$;

-- ═══ 5. เพิ่มสถานะทดลองงานกับวันเริ่มงานเข้าไปใน view ═══
-- เพิ่มคอลัมน์กลางลิสต์ ต้อง drop ก่อน — create or replace เปลี่ยนลำดับคอลัมน์ไม่ได้
drop view if exists public.v_leave_balance;

create view public.v_leave_balance as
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
  greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year)
           - coalesce(u.comp_used, 0), 0)::int as comp_remaining,

  public.staff_vacation_entitled(sm.started_on, y.year) as vac_entitled,
  coalesce(u.vac_used, 0)::int as vac_used,
  greatest(public.staff_vacation_entitled(sm.started_on, y.year)
           - coalesce(u.vac_used, 0), 0)::int as vac_remaining,

  ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3))::int as personal_paid_days,
  coalesce(u.personal_used, 0)::int as personal_used,
  greatest(coalesce(u.personal_used, 0)
           - ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3)), 0)::int
    as personal_unpaid_days,

  coalesce(u.sick_used, 0)::int as sick_used,
  ceil(public.setting_numeric('sick_leave_paid_days_per_year', 30))::int as sick_paid_cap,
  coalesce(u.legacy_used, 0)::int as legacy_leave_used,

  round(public.staff_daily_rate(sp.base_salary)
        * greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year)
                   - coalesce(u.comp_used, 0), 0)) as comp_payout_baht,
  round(public.staff_daily_rate(sp.base_salary)
        * greatest(public.staff_vacation_entitled(sm.started_on, y.year)
                   - coalesce(u.vac_used, 0), 0)) as vac_payout_baht
from public.staff_members sm
cross join years y
left join public.staff_pay sp on sp.staff_id = sm.id
left join lateral (
  select count(*) filter (where p.plan = 'holiday_comp') as comp_used,
         count(*) filter (where p.plan = 'vacation')     as vac_used,
         count(*) filter (where p.plan = 'personal')     as personal_used,
         count(*) filter (where p.plan = 'sick')         as sick_used,
         count(*) filter (where p.plan = 'leave')        as legacy_used
    from public.shift_plans p
   where p.staff_id = sm.id
     and extract(year from p.work_date) = y.year
) u on true
where sm.is_active
  and not sm.is_part_time;

comment on view public.v_leave_balance is
  'สิทธิ์การลาทุกประเภทรายคนรายปี — ชดเชย/พักร้อน/ลากิจ/ลาป่วย พร้อมยอดเงินที่ต้องจ่ายคืน · started_on ว่าง = ยังไม่ให้สิทธิ์พักร้อน · พาร์ตไทม์และคนที่ไม่ active ไม่อยู่ในนี้';
