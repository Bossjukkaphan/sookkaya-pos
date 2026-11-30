-- แก้ตามผลรีวิวทั้งสาขา (30 พ.ย. 2569) — 5 ข้อ
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-staff-pay-privacy-and-dual-role-design.md

-- ═══ 1 (Critical) ด่าน app_role() ของ staff_salary_expected ไม่กัน NULL ═══
--
-- app_role() = `select role from profiles where id = auth.uid()` ซึ่งคืน NULL เมื่อไม่มีแถว
-- profile (เช่น anon key, หรือ JWT ที่ sub ไม่มีในตาราง) ใน plpgsql `NULL not in (...)`
-- ให้ผล NULL ไม่ใช่ true → `if NULL then` เป็นเท็จ → ไม่ raise → ฟังก์ชันคืนยอดรวมต่อ
--
-- และ ACL เดิมเป็น {=X/postgres, anon=X, authenticated=X, ...} คือ PUBLIC กับ anon
-- เรียกได้ด้วย ส่วน anon key อยู่ใน bundle ของหน้า /book ที่เปิดสาธารณะ
-- → ใครก็ยิง POST /rest/v1/rpc/staff_salary_expected อ่านยอดค่าจ้างรวมทั้งร้านได้
-- ยังไม่รั่วจริงวันนี้เพราะทุกคน base_salary = 0 เท่านั้น
--
-- แก้สองชั้น: coalesce ให้ NULL ตกด่าน + ถอนสิทธิ์เรียกจาก PUBLIC/anon

-- ═══ 2 (Important) สูตรเงินซ้ำสองที่ ═══
-- แยกสูตรออกมาเป็นฟังก์ชัน ให้ทั้ง view และ staff_salary_expected เรียกตัวเดียวกัน
-- (กติกาโปรเจกต์: สูตรเงินอยู่ที่เดียว — memory sookkaya-money-formula-one-place)
create or replace function public.staff_daily_rate(p_base numeric)
returns numeric language sql immutable as $$
  select round(coalesce(p_base, 0) / 30)
$$;

comment on function public.staff_daily_rate(numeric) is
  'ค่าแรงรายวันของพนักงานเงินเดือน = เงินเดือน ÷ 30 ทุกเดือนไม่ว่าเดือนนั้นมีกี่วัน (เจ้าของร้านเลือก)';

create or replace function public.staff_net_salary(p_base numeric, p_therapist_days int)
returns numeric language sql immutable as $$
  select greatest(
    coalesce(p_base, 0) - public.staff_daily_rate(p_base) * coalesce(p_therapist_days, 0),
    0
  )
$$;

comment on function public.staff_net_salary(numeric, int) is
  'เงินเดือนหลังหักวันที่ไปเป็นหมอ — ไม่ติดลบ · สูตรเงินเดือนอยู่ที่นี่ที่เดียว';

-- ═══ 3 (Important) พนักงานใหม่ไม่มีแถวใน staff_pay จึงหายจาก v_staff_month ═══
--
-- v_staff_month ใช้ inner join staff_pay เป็นตัวกันสิทธิ์ (manager ได้ศูนย์แถวเพราะ RLS)
-- ซึ่งถูกต้องและต้องคงไว้ — แต่ผลข้างเคียงคือพนักงานที่ไม่มีแถว pay จะหายทั้งคน
--
-- `addStaffMember` ในหน้า /checkin (ใครก็กดได้) insert แค่ staff_members
-- → admin จะเห็น "ไม่มีข้อมูลเดือนนี้" ทั้งที่คนนั้นมา 20 วัน ขณะที่ manager เห็นครบ
--   (สิทธิ์สูงกว่าเห็นน้อยกว่า) และคนนั้นหลุดจากยอดคาดหวังเงินเดือนเงียบๆ
--
-- แก้ที่ต้นเหตุ: ให้ทุกแถวใน staff_members มีแถว staff_pay เสมอ
-- ดีกว่าเปลี่ยนเป็น left join เพราะ left join จะทำให้ manager อ่าน v_staff_month ได้
-- (ได้แถวที่ base_salary เป็น null) ซึ่งพังตัวกันสิทธิ์ที่เพิ่งสร้าง
create or replace function public.staff_members_ensure_pay_row()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.staff_pay (staff_id) values (new.id)
  on conflict (staff_id) do nothing;
  return new;
end;
$$;

comment on function public.staff_members_ensure_pay_row() is
  'พนักงานใหม่ต้องมีแถว staff_pay ทันที ไม่งั้นหายจาก v_staff_month ที่ inner join อยู่';

drop trigger if exists staff_members_pay_row on public.staff_members;
create trigger staff_members_pay_row
  after insert on public.staff_members
  for each row execute function public.staff_members_ensure_pay_row();

-- เก็บตกคนที่อาจตกหล่นอยู่แล้ว (วันนี้ครบ 8/8 คำสั่งนี้จึงไม่ทำอะไร แต่รันซ้ำได้ปลอดภัย)
insert into public.staff_pay (staff_id)
select sm.id from public.staff_members sm
left join public.staff_pay sp on sp.staff_id = sm.id
where sp.staff_id is null;

-- ═══ 4 (Important) ยอดคาดหวังเงินเดือนตกคนที่ยังไม่เช็คอินเดือนนั้น ═══
--
-- โค้ดเดิมรวม base_salary ของ "ทุกคนที่ is_active" ยอดจึงนิ่งตลอดเดือน
-- ตัวใหม่เดิมไปอ่าน v_staff_month ซึ่งมีแถวเฉพาะเดือนที่มีแถว attendance
-- → วันที่ 1 ของทุกเดือนยอดเป็น 0 แล้วไต่ขึ้นตามการเช็คอิน และคนที่ลาทั้งเดือน
--   (หรือร้านลืมติ๊กเข้างาน) หลุดจากยอดไปเงียบๆ เช่น "เค้ก พาทไทม์" ที่ is_active
--   แต่ไม่มี attendance เดือน พ.ย. เลย
--
-- กลับไปตั้งต้นจาก "ทุกคนที่ is_active" เหมือนพฤติกรรมเดิม แล้วหักวันหมอทีหลัง
-- ยอดจึงนิ่งตลอดเดือนเหมือนที่กล่องยืนยันการจ่ายเคยเป็น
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
  -- coalesce สำคัญ: app_role() เป็น NULL ได้ (anon / JWT ที่ไม่มีแถวใน profiles)
  -- และ `NULL not in (...)` ให้ผล NULL ซึ่ง if ไม่เข้า = ปล่อยผ่าน
  if coalesce(app_role(), '') not in ('admin', 'manager') then
    raise exception 'ไม่มีสิทธิ์ดูยอดเงินเดือน';
  end if;

  select coalesce(sum(public.staff_net_salary(sp.base_salary, td.days)), 0)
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
  where sm.is_active;

  return v;
end;
$$;

comment on function public.staff_salary_expected(date) is
  'ยอดรวมเงินเดือนที่คาดว่าต้องจ่ายของเดือนนั้น (ตั้งต้นจากทุกคนที่ is_active แล้วหักวันหมอ) — admin + manager เท่านั้น';

-- ถอนสิทธิ์เรียกจาก PUBLIC และ anon — เหลือเฉพาะผู้ใช้ที่ล็อกอินแล้ว
-- (ด่าน app_role() ข้างในยังกรองต่ออีกชั้นว่าต้องเป็น admin/manager)
revoke all on function public.staff_salary_expected(date) from public;
revoke all on function public.staff_salary_expected(date) from anon;
grant execute on function public.staff_salary_expected(date) to authenticated, service_role;

-- ═══ 5 (Important) view ใช้สูตรจากฟังก์ชันกลาง ไม่เขียนซ้ำ ═══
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
  public.staff_daily_rate(sp.base_salary)                            as daily_rate,
  public.staff_daily_rate(sp.base_salary) * d.therapist_days         as salary_deduction,
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)     as net_salary,
  public.staff_net_salary(sp.base_salary, d.therapist_days::int)
    + d.commission                                                   as total_income
from public.v_staff_month_days d
join public.staff_pay sp on sp.staff_id = d.staff_id;

comment on view public.v_staff_month is
  'รายได้รวมรายคนรายเดือน (เงินเดือนหลังหักวันหมอ + ค่ามือ) — เฉพาะ admin เพราะ inner join staff_pay ที่ RLS กันไว้';

-- ═══ 6 (Important) trigger วันละหนึ่งบทบาทแพ้การกดพร้อมกันสองเครื่อง ═══
--
-- trigger นับเฉพาะแถวที่ commit แล้ว สองทรานแซกชันที่วิ่งพร้อมกันจึงมองไม่เห็นกันเอง
-- → กดติ๊กบูมฝั่งหมอและฝั่งรีเซปในวินาทีเดียวกันจากสองเครื่อง ผ่านทั้งคู่
-- (partial unique index ช่วยไม่ได้เพราะกติกาอยู่ข้ามตาราง)
--
-- แก้ด้วย advisory lock ที่ล็อกตามคู่ (คน, วัน) ก่อนนับ — ทรานแซกชันที่สองจะรอ
-- แล้วเห็นแถวของตัวแรกตอนได้คิว
create or replace function public.attendance_one_role_per_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_clash int;
begin
  -- หา id ฝั่งพนักงานของคู่ตัวตนนี้ (null = คนนี้ไม่ได้เป็นสองบทบาท ไม่ต้องตรวจ)
  if new.staff_id is not null then
    select sm.id into v_staff_id
    from public.staff_members sm
    where sm.id = new.staff_id and sm.therapist_id is not null;
  else
    select sm.id into v_staff_id
    from public.staff_members sm
    where sm.therapist_id = new.therapist_id;
  end if;
  if v_staff_id is null then
    return new;
  end if;

  -- ล็อกตามคู่ (คน, วัน) ให้การกดพร้อมกันเข้าคิวแทนที่จะผ่านทั้งคู่
  perform pg_advisory_xact_lock(hashtextextended(v_staff_id::text || new.work_date::text, 0));

  if new.staff_id is not null then
    select count(*) into v_clash
    from public.attendance a
    join public.staff_members sm on sm.id = v_staff_id
    where a.therapist_id = sm.therapist_id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นหมอไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  else
    select count(*) into v_clash
    from public.attendance a
    where a.staff_id = v_staff_id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นพนักงานต้อนรับไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  end if;

  return new;
end;
$$;
