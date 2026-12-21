-- แยกประเภทการลาให้ตรงกับสิทธิ์ตามกฎหมาย (เจ้าของร้านเคาะ 22 ธ.ค. 2569)
--
-- ปัญหา: `shift_plans.plan` มีแค่ off / leave / holiday_comp · คู่มือต้อนรับเขียนเองว่า
-- "leave = ลาป่วย ลากิจ ลาพักร้อน กลับบ้านต่างจังหวัด" คือยัดทุกอย่างไว้ก้อนเดียว
-- แยกไม่ออกว่าใครใช้สิทธิ์อะไรไปเท่าไร · บังคับโควตาไม่ได้ · ตอนลาออกคิดเงินคืนไม่ได้
--
-- สิทธิ์ที่ตกลงกัน (ขั้นต่ำตามกฎหมายพอดีทุกข้อ ไม่มากไม่น้อยกว่า):
--   • หยุดประจำสัปดาห์  สัปดาห์ละ 1 วัน                       → off
--   • วันหยุดชดเชย      13 วัน/ปี ตั้งแต่วันแรก                 → holiday_comp (ทำไปแล้ว)
--   • ลากิจ             3 วัน/ปีได้ค่าจ้าง · เกินนั้นไม่ได้ค่าจ้าง → personal
--   • ลาพักร้อน         6 วัน/ปี เมื่อทำงานครบ 1 ปี             → vacation
--   • ลาป่วย            เท่าที่ป่วยจริง ได้ค่าจ้าง ≤30 วันทำงาน/ปี → sick
--
-- ⚠️ ระเบียบนี้ครอบ "พนักงานเงินเดือน" (ต้อนรับ + แม่บ้าน) เท่านั้น
-- หมอนวดคงแบบเดิมทุกอย่าง (ไม่มาทำงาน = ไม่ได้ค่ามือ) รอสำนักบัญชีชี้ขาดสถานะก่อน
-- จึงเหลือ off/leave ให้ฝั่งหมอเหมือนเดิม ไม่บังคับให้แยกประเภท
--
-- ⚠️ ไม่มีสูตรเงินใน TypeScript — ยอดจ่ายคืนคิดใน view นี้ที่เดียว
-- เรียก staff_daily_rate() ตัวเดียวกับที่ใช้หักวันหมอ ห้ามหาร 30 เองที่อื่น

-- ═══ 1. ประเภทใหม่ ═══
--
-- `leave` ยังอยู่ = "ลา (ไม่ระบุประเภท)" ของเก่า 34 แถวและของฝั่งหมอ
-- ไม่ย้อนไปเดาแทนเขาว่าแถวไหนเป็นลาป่วยหรือลากิจ — เดาผิดแล้วไปโผล่ในยอดสิทธิ์
alter table public.shift_plans drop constraint if exists shift_plans_plan_check;

alter table public.shift_plans
  add constraint shift_plans_plan_check
  check (plan in ('off', 'leave', 'holiday_comp', 'personal', 'sick', 'vacation'));

-- พักร้อนเป็นสิทธิ์ของพนักงานเงินเดือน เหมือนวันหยุดชดเชย
alter table public.shift_plans drop constraint if exists shift_plans_vacation_staff_only;
alter table public.shift_plans
  add constraint shift_plans_vacation_staff_only
  check (plan <> 'vacation' or staff_id is not null);

comment on column public.shift_plans.plan is
  'off = หยุดประจำสัปดาห์ · holiday_comp = วันหยุดชดเชย · personal = ลากิจ · sick = ลาป่วย · vacation = ลาพักร้อน · leave = ลาไม่ระบุประเภท (ของเดิมและฝั่งหมอ)';

-- ═══ 2. ค่าที่ปรับได้โดยไม่ต้องแก้โค้ด ═══
insert into public.settings (key, value)
values ('personal_leave_paid_days_per_year', '3'),
       ('vacation_days_per_year', '6'),
       ('sick_leave_paid_days_per_year', '30'),
       -- เพดานรวมรายเดือนของ "วันที่เลือกเองได้" = ชดเชย + ลากิจ
       -- พักร้อนไม่อยู่ในเพดานนี้ เพราะมีเพดานรายปี 6 วันและต้องขออนุมัติล่วงหน้า 14 วัน
       -- อยู่แล้ว ถ้าเอามานับด้วยจะลาพักร้อนติดกันเป็นช่วงไม่ได้เลย
       ('selectable_leave_days_per_month', '2')
on conflict (key) do nothing;

-- คีย์เดิมที่ถูกแทนด้วย selectable_leave_days_per_month
delete from public.settings where key = 'holiday_comp_days_per_month';

-- ═══ 3. สิทธิ์พักร้อนของคนนั้นในปีนั้น ═══
--
-- กฎหมายให้สิทธิ์เมื่อ "ทำงานติดต่อกันครบ 1 ปี" — สิทธิ์จึงเกิดในวันครบรอบ ไม่ใช่ 1 ม.ค.
--   • ปีที่ยังไม่ถึงวันครบรอบ          = 0
--   • ปีที่ครบรอบพอดี                 = หารตามเดือนที่เหลือนับจากวันครบรอบ (ปัดขึ้น)
--   • ปีถัดไป                         = 6 วันเต็ม
-- ตัวอย่าง ป้าลำดวน เริ่ม 12 พ.ย. 2569 → ครบ 1 ปี 12 พ.ย. 2570
--   ปี 2570 = 1 วัน (เหลือ พ.ย.+ธ.ค.) · ปี 2571 = 6 วันเต็ม
-- คนที่ไม่ได้กรอกวันเริ่มงาน (ทำมาก่อนมีระบบ) = ถือว่าครบ 1 ปีแล้ว ได้เต็ม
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
    when (select anniv from q) is null then ceil((select days from q))::int
    when (select anniv from q) > make_date(p_year, 12, 31) then 0
    when (select anniv from q) <= make_date(p_year, 1, 1) then ceil((select days from q))::int
    else ceil(
      (select days from q) * (13 - extract(month from (select anniv from q))) / 12
    )::int
  end
$$;

comment on function public.staff_vacation_entitled(date, int) is
  'สิทธิ์ลาพักร้อนของคนนั้นในปีนั้น (วัน) — เกิดเมื่อทำงานครบ 1 ปี · ปีที่ครบรอบหารตามเดือนที่เหลือ ปัดขึ้น';

-- ═══ 4. ด่านกันตอนบันทึก (แทนตัวเดิมที่ดูแค่วันหยุดชดเชย) ═══
--
-- หน้าจอกันให้ชั้นหนึ่งแล้ว แต่ด่านจริงอยู่ที่นี่ เพราะทำงานกับทุกทางที่เขียนลงตาราง
--
-- ที่ "ไม่" กันไว้ตรงนี้ และเป็นดุลพินิจของผู้จัดการ:
--   • ลาป่วย — ไม่มีเพดานใด ๆ ป่วยจริงกี่วันก็ลาได้ (เกิน 30 วันทำงาน/ปี แค่ไม่ได้ค่าจ้าง)
--   • ลากิจเกิน 3 วัน/ปี — ลาได้ แต่ไม่ได้ค่าจ้าง จึงไม่บล็อก
--   • "ต้อนรับต้องเหลืออยู่ร้าน 1 คน" — ตารางบนหน้าจอโชว์ให้เห็นอยู่แล้วว่าใครหยุดวันไหน
--     ไม่เอามาเป็นด่านฐานข้อมูล เพราะต้องเดาว่าใครคือต้อนรับจากข้อความในช่อง role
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
begin
  if new.plan not in ('holiday_comp', 'personal', 'vacation') then
    return new;
  end if;

  v_year := extract(year from new.work_date)::int;
  select sm.started_on into v_started
    from public.staff_members sm where sm.id = new.staff_id;

  -- ── วันหยุดชดเชย: จันทร์–ศุกร์เท่านั้น + เพดานรายปี ──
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

  -- ── พักร้อน: ต้องครบ 1 ปีก่อน + เพดานรายปี ──
  if new.plan = 'vacation' then
    v_entitled := public.staff_vacation_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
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

  -- ── เพดานรวมรายเดือน: ชดเชย + ลากิจ (พักร้อนไม่นับ) ──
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

drop trigger if exists shift_plans_holiday_comp_guard on public.shift_plans;
drop function if exists public.shift_plans_holiday_comp_guard();

drop trigger if exists shift_plans_leave_guard on public.shift_plans;
create trigger shift_plans_leave_guard
  before insert or update on public.shift_plans
  for each row execute function public.shift_plans_leave_guard();

-- ═══ 5. ยอดคงเหลือทุกสิทธิ์ รายคนรายปี ═══
drop view if exists public.v_holiday_comp_balance;

create or replace view public.v_leave_balance as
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

  -- วันหยุดชดเชย 13 วัน — ใช้ไม่หมด ร้านจ่ายเป็นเงินตอนสิ้นปี
  public.staff_holiday_comp_entitled(sm.started_on, y.year) as comp_entitled,
  coalesce(u.comp_used, 0)::int as comp_used,
  greatest(public.staff_holiday_comp_entitled(sm.started_on, y.year)
           - coalesce(u.comp_used, 0), 0)::int as comp_remaining,

  -- พักร้อน 6 วัน เมื่อครบ 1 ปี — ใช้ไม่หมด จ่ายคืนตอนลาออก
  public.staff_vacation_entitled(sm.started_on, y.year) as vac_entitled,
  coalesce(u.vac_used, 0)::int as vac_used,
  greatest(public.staff_vacation_entitled(sm.started_on, y.year)
           - coalesce(u.vac_used, 0), 0)::int as vac_remaining,

  -- ลากิจ — 3 วันแรกได้ค่าจ้าง ส่วนเกินลาได้แต่ไม่ได้ค่าจ้าง
  ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3))::int as personal_paid_days,
  coalesce(u.personal_used, 0)::int as personal_used,
  greatest(coalesce(u.personal_used, 0)
           - ceil(public.setting_numeric('personal_leave_paid_days_per_year', 3)), 0)::int
    as personal_unpaid_days,

  -- ลาป่วย — ไม่มีเพดานวันลา มีแต่เพดานวันที่ได้ค่าจ้าง
  coalesce(u.sick_used, 0)::int as sick_used,
  ceil(public.setting_numeric('sick_leave_paid_days_per_year', 30))::int as sick_paid_cap,

  -- ลาไม่ระบุประเภท (ของเก่าก่อนแยกประเภท) — โชว์ไว้ให้รู้ว่ายังมีค้างอยู่เท่าไร
  coalesce(u.legacy_used, 0)::int as legacy_leave_used,

  -- ยอดเงิน: เรตเดียวกับที่ใช้หักวันหมอ (เงินเดือน ÷ 30)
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
  'สิทธิ์การลาทุกประเภทรายคนรายปี — ชดเชย/พักร้อน/ลากิจ/ลาป่วย พร้อมยอดเงินที่ต้องจ่ายคืน · พาร์ตไทม์และคนที่ไม่ active ไม่อยู่ในนี้';
