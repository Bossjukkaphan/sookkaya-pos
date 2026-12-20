-- วันหยุดชดเชยวันหยุดประเพณี (เจ้าของร้านสั่ง 20 ธ.ค. 2569)
--
-- ร้านเปิดทุกวันรวมวันหยุดราชการและวันนักขัตฤกษ์ พนักงานจึงไม่ได้หยุดวันนั้น
-- กฎหมายให้เลือกระหว่าง "จัดวันหยุดชดเชยวันอื่น" กับ "จ่ายค่าทำงานในวันหยุด"
-- เจ้าของร้านเลือกทางแรก และเลือกแบบ **สะสมแล้วพนักงานเลือกวันเอง** (ไม่ล็อกตาราง)
--
-- กติกาที่ประกาศ:
--   • 13 วัน/คน/ปี — ให้ตั้งแต่ 1 ม.ค. ไม่ต้องไล่นับทีละวันนักขัตฤกษ์
--   • ใช้ได้เฉพาะวันจันทร์–ศุกร์ (เสาร์-อาทิตย์เป็นวันที่ร้านแน่นที่สุด)
--   • ไม่เกิน 2 วัน/คน/เดือน — กันไปกองปลายปีจนจัดกะไม่ได้
--   • คนเข้าใหม่หารตามเดือนที่ทำงาน · ปีก่อน 2570 ไม่มีสิทธิ์ (ระเบียบเริ่ม 1 ม.ค. 2570)
--   • เหลือเท่าไรตอนสิ้นปี ร้านจ่ายเป็นเงินแทน (เรตเดียวกับหักวันหมอ = เงินเดือน ÷ 30)
--
-- ⚠️ เฉพาะพนักงานเงินเดือน (ต้อนรับ/แม่บ้าน) เท่านั้น — หมอนวดได้ค่ามือตามงาน
-- วันหยุดจึงไม่ใช่การชดเชยสำหรับหมอ เจ้าของร้านเลือกให้ "สิทธิ์จองวันหยุดก่อน" แทน
-- (ข้อนี้ต่างจากพนักงานเงินเดือน ให้สำนักบัญชีตรวจตอนทำประกันสังคม)
--
-- ⚠️ ไม่มีสูตรเงินใน TypeScript — ยอดจ่ายคืนคิดใน view นี้ที่เดียว
-- โดยเรียก staff_daily_rate() ตัวเดียวกับที่ใช้หักวันหมอ ห้ามหาร 30 เองที่อื่น

-- ═══ 1. ประเภทใหม่ใน shift_plans ═══
--
-- เดิมมีแค่ off (หยุดตามแผน) กับ leave (ลา) · วันหยุดชดเชยถูกบันทึกปนกับ leave
-- แยกไม่ออก ปลายปีจึงไม่มีใครรู้ว่าใครใช้ไปกี่วัน เหลือกี่วัน ต้องจ่ายคืนเท่าไร
alter table public.shift_plans drop constraint if exists shift_plans_plan_check;

alter table public.shift_plans
  add constraint shift_plans_plan_check
  check (plan in ('off', 'leave', 'holiday_comp'));

-- หมอนวดไม่มีสิทธิ์นี้ — กันไว้ที่ฐานข้อมูล ไม่ใช่แค่ที่หน้าจอ
alter table public.shift_plans
  add constraint shift_plans_holiday_comp_staff_only
  check (plan <> 'holiday_comp' or staff_id is not null);

comment on column public.shift_plans.plan is
  'off = หยุดตามแผน · leave = ลา · holiday_comp = วันหยุดชดเชยวันหยุดประเพณี (เฉพาะพนักงานเงินเดือน)';

-- ═══ 2. ค่าที่ปรับได้โดยไม่ต้องแก้โค้ด ═══
insert into public.settings (key, value)
values ('holiday_comp_days_per_year', '13'),
       ('holiday_comp_days_per_month', '2')
on conflict (key) do nothing;

-- ═══ 3. สิทธิ์ของคนนั้นในปีนั้น ═══
--
-- stable ไม่ใช่ immutable เพราะอ่านค่าจากตาราง settings
--
-- เดือนที่นับให้คนเข้าใหม่ = นับเดือนที่เริ่มงานเป็นเดือนเต็ม (13 - เลขเดือน)
-- เช่น เริ่ม ก.ค. = 6 เดือน → 13 ÷ 12 × 6 = 6.5 ปัดขึ้นเป็น 7 วัน
-- ปัดขึ้นเพราะเป็นสิทธิ์ของลูกจ้าง ปัดลงแล้วเสียเปรียบ
create or replace function public.staff_holiday_comp_entitled(
  p_started_on date,
  p_year int
)
returns int
language sql
stable
set search_path = public
as $$
  select case
    -- ระเบียบเริ่มใช้ 1 ม.ค. 2570 — ปีก่อนหน้านั้นไม่มีสิทธิ์ย้อนหลัง
    when p_year is null or p_year < 2027 then 0
    when p_started_on is null or p_started_on <= make_date(p_year, 1, 1)
      then ceil(public.setting_numeric('holiday_comp_days_per_year', 13))::int
    when p_started_on > make_date(p_year, 12, 31) then 0
    else ceil(
      public.setting_numeric('holiday_comp_days_per_year', 13)
        * (13 - extract(month from p_started_on)) / 12
    )::int
  end
$$;

comment on function public.staff_holiday_comp_entitled(date, int) is
  'สิทธิ์วันหยุดชดเชยของคนนั้นในปีนั้น (วัน) — คนเข้าใหม่หารตามเดือนที่ทำงาน ปัดขึ้น · ปีก่อน 2570 = 0';

-- ═══ 4. ด่านกันตอนบันทึก ═══
--
-- หน้าจอกันให้ชั้นหนึ่งแล้ว แต่ด่านจริงต้องอยู่ที่นี่ เพราะทำงานกับทุกทางที่เขียนลงตาราง
-- ไม่ใช่แค่หน้า /shifts (หน้าเข้างาน สคริปต์ หรือใครยิง API ตรงก็ผ่านด่านนี้เหมือนกัน)
create or replace function public.shift_plans_holiday_comp_guard()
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
begin
  if new.plan is distinct from 'holiday_comp' then
    return new;
  end if;

  if extract(isodow from new.work_date) >= 6 then
    raise exception 'วันหยุดชดเชยใช้ได้เฉพาะวันจันทร์–ศุกร์ (เสาร์-อาทิตย์เป็นวันที่ร้านแน่นที่สุด)';
  end if;

  v_year := extract(year from new.work_date)::int;

  select public.staff_holiday_comp_entitled(sm.started_on, v_year)
    into v_entitled
    from public.staff_members sm
   where sm.id = new.staff_id;

  if coalesce(v_entitled, 0) <= 0 then
    raise exception 'ปี % ยังไม่มีสิทธิ์วันหยุดชดเชย (ระเบียบเริ่ม 1 ม.ค. 2570)', v_year + 543;
  end if;

  -- id <> new.id กันตอน UPDATE นับแถวตัวเองซ้ำ
  select count(*)
    into v_used
    from public.shift_plans sp
   where sp.staff_id = new.staff_id
     and sp.plan = 'holiday_comp'
     and extract(year from sp.work_date) = v_year
     and sp.id <> new.id;

  if v_used >= v_entitled then
    raise exception 'ใช้สิทธิ์วันหยุดชดเชยครบ % วันแล้วในปี %', v_entitled, v_year + 543;
  end if;

  v_month_cap := ceil(public.setting_numeric('holiday_comp_days_per_month', 2))::int;

  select count(*)
    into v_month_used
    from public.shift_plans sp
   where sp.staff_id = new.staff_id
     and sp.plan = 'holiday_comp'
     and date_trunc('month', sp.work_date) = date_trunc('month', new.work_date)
     and sp.id <> new.id;

  if v_month_used >= v_month_cap then
    raise exception 'เดือนนั้นใช้วันหยุดชดเชยครบ % วันแล้ว — เลือกเดือนอื่น', v_month_cap;
  end if;

  return new;
end;
$$;

drop trigger if exists shift_plans_holiday_comp_guard on public.shift_plans;
create trigger shift_plans_holiday_comp_guard
  before insert or update on public.shift_plans
  for each row execute function public.shift_plans_holiday_comp_guard();

-- ═══ 5. ยอดคงเหลือรายคนรายปี ═══
--
-- ปีที่แสดง: 2570 เป็นต้นไปจนถึงปีหน้า (ให้จัดแผนข้ามปีได้)
create or replace view public.v_holiday_comp_balance as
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
  public.staff_holiday_comp_entitled(sm.started_on, y.year) as entitled,
  coalesce(u.used, 0)::int as used,
  greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year) - coalesce(u.used, 0), 0)::int
    as remaining,
  -- ยอดที่ต้องจ่ายคืนถ้าใช้ไม่หมด — เรตเดียวกับที่ใช้หักวันหมอ (เงินเดือน ÷ 30)
  round(
    public.staff_daily_rate(sp.base_salary)
      * greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year) - coalesce(u.used, 0), 0)
  ) as payout_baht
from public.staff_members sm
cross join years y
left join public.staff_pay sp on sp.staff_id = sm.id
left join lateral (
  select count(*) as used
    from public.shift_plans p
   where p.staff_id = sm.id
     and p.plan = 'holiday_comp'
     and extract(year from p.work_date) = y.year
) u on true
where sm.is_active
  and not sm.is_part_time;

comment on view public.v_holiday_comp_balance is
  'สิทธิ์วันหยุดชดเชยรายคนรายปี — entitled/used/remaining และยอดที่ต้องจ่ายคืนถ้าใช้ไม่หมด · พาร์ทไทม์และคนที่ไม่ active ไม่อยู่ในนี้';
