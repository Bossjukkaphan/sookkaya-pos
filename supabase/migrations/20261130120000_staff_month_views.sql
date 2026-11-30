-- สรุปรายได้รายคนรายเดือน — สูตรเงินอยู่ที่นี่ที่เดียว
--
-- แยกสองชั้นเพราะสิทธิ์ต่างกัน ถ้ารวมเป็น view เดียวที่ join staff_pay
-- manager จะอ่านไม่ได้เลยสักคอลัมน์ รวมถึงวันทำงานกับค่ามือที่ไม่ใช่ความลับ
--
-- security_invoker = on สำคัญทั้งสองตัว ถ้าไม่ใส่ view จะรันด้วยสิทธิ์เจ้าของ view
-- แล้ว RLS ของ staff_pay จะไม่ทำงาน → เงินเดือนรั่วผ่าน view ทั้งที่เพิ่งล็อกตารางไป
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-staff-pay-privacy-and-dual-role-design.md

-- ── ชั้นที่ 1: วันทำงานและค่ามือ (ไม่มีเงินเดือน · ใครที่ล็อกอินก็อ่านได้) ──
create or replace view public.v_staff_month_days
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
       and d.status = 'ใช้ประกัน')                                    as guarantee_days
from months m
join public.staff_members sm on sm.id = m.staff_id;

comment on view public.v_staff_month_days is
  'วันทำงานและค่ามือรายคนรายเดือน — ไม่มีเงินเดือน จึงเปิดให้ทุกคนที่ล็อกอินอ่านได้';

-- ── ชั้นที่ 2: เงินเดือนและยอดรวม (เฉพาะ admin) ──
-- join staff_pay ทำให้ view นี้คืนศูนย์แถวให้ manager โดยอัตโนมัติ ไม่ต้องเขียนด่านซ้ำ
--
-- ตัวหารเป็น 30 ทุกเดือนไม่ว่าเดือนนั้นมีกี่วัน (เจ้าของร้านเลือก)
-- round() ทำให้ 15,000 ÷ 30 = 500 พอดี ไม่มีเศษสตางค์ลอย
-- greatest(..., 0) กันกรณีผิดปกติไม่ให้เงินเดือนติดลบ
create or replace view public.v_staff_month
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
  sp.base_salary,
  round(sp.base_salary / 30)                                    as daily_rate,
  round(sp.base_salary / 30) * d.therapist_days                 as salary_deduction,
  greatest(sp.base_salary - round(sp.base_salary / 30) * d.therapist_days, 0)
                                                                as net_salary,
  greatest(sp.base_salary - round(sp.base_salary / 30) * d.therapist_days, 0)
    + d.commission                                              as total_income
from public.v_staff_month_days d
join public.staff_pay sp on sp.staff_id = d.staff_id;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนหลังหักวันหมอ + ค่ามือ) — เฉพาะ admin เพราะ join staff_pay';

-- ── ยอดรวมเงินเดือนสำหรับกล่องยืนยันการจ่าย (admin + manager) ──
-- manager ต้องเห็นยอดรวมก้อนเดียว แต่ห้ามเห็นรายคน view ข้างบนจึงใช้ไม่ได้
-- (มันคืนศูนย์แถวให้ manager ตามที่ตั้งใจ)
--
-- ฟังก์ชันเป็น security definer จึงรันในฐานะเจ้าของฟังก์ชันซึ่งเป็นเจ้าของ staff_pay ด้วย
-- RLS จึงไม่ขวาง — ส่วน app_role() ยังอ่านสิทธิ์ของผู้เรียกจริงได้เพราะดูจาก auth.uid()
-- ใน JWT ไม่ใช่จาก current_user
--
-- ⚠️ ด่านบรรทัด app_role() ห้ามลบ ไม่งั้นใครก็เรียกฟังก์ชันนี้ดูยอดเงินเดือนได้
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
  if app_role() not in ('admin', 'manager') then
    raise exception 'ไม่มีสิทธิ์ดูยอดเงินเดือน';
  end if;
  select coalesce(sum(vm.net_salary), 0) into v
  from public.v_staff_month vm
  join public.staff_members sm on sm.id = vm.staff_id
  where vm.month = date_trunc('month', p_month)::date
    and sm.is_active;
  return v;
end;
$$;

comment on function public.staff_salary_expected(date) is
  'ยอดรวมเงินเดือนที่คาดว่าต้องจ่ายของเดือนนั้น (หักวันหมอแล้ว) — admin + manager เรียกได้';
