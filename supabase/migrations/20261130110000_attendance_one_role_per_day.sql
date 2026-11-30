-- วันละหนึ่งบทบาท: คนที่เป็นได้ทั้งหมอและพนักงานต้อนรับ ลงได้วันละตำแหน่งเดียว
--
-- มี partial unique index อยู่แล้วทั้งสองฝั่ง (attendance_therapist_day, attendance_staff_day)
-- จึงมีได้คนละหนึ่งแถวต่อวันอยู่แล้ว แต่กติกา "ข้ามตัวตน" index เดียวแสดงไม่ได้
-- เพราะต้องวิ่งผ่าน staff_members.therapist_id → ใช้ trigger
--
-- กติกาอยู่ในฐานข้อมูล ไม่ใช่ในหน้าจอ: หน้าจออื่น (จองไลน์ /book, สคริปต์, คีย์มือ)
-- ไม่รู้จักกติกาที่เขียนไว้บนหน้าเดียว — บทเรียนเดิมของโปรเจกต์นี้เรื่องคิวสองห้อง

-- ── ล้างข้อมูลที่ชนก่อน แล้วค่อยเปิด trigger ────────────────────────────────
-- เจ้าของร้านสั่ง 30 พ.ย. 2569: วันที่ลงสองบทบาทให้เก็บตำแหน่งที่ได้เงินมากกว่าไว้
-- 8 พ.ย. 2569 พี่บูม — ฝั่งหมอได้ค่ามือจริง 600 ฿ (2 เคส) มากกว่าฝั่งรีเซปที่ได้มากสุด
-- 500 ฿ (15,000 ÷ 30) จึงเก็บฝั่งหมอ ลบฝั่งรีเซป
--
-- ตรวจทั้งฐานข้อมูลแล้ว 30 พ.ย. 2569: 8 พ.ย. เป็นวันเดียวที่ชน
-- อีก 6 วันหมอของบูม (15, 22, 23, 24, 28, 29 พ.ย.) สะอาดอยู่แล้ว
--
-- แถวที่ลบ (จดไว้เพราะไม่มีที่อื่นเก็บแล้ว):
--   id          cac00d28-9be7-48ba-9ae3-ef8b13868852
--   staff_id    eb2ba498-2f60-4316-9a53-4c422669e8bd (บูม รีเซฟชั่น)
--   work_date   2026-11-08
--   เข้า 09:37:48 · ออก 21:17:44 (เวลาไทย) · created_by 'ผู้จัดการ'
--
-- ปลอดภัย: ไม่มีตารางไหนมี FK ชี้มาที่ attendance (ตรวจ pg_constraint แล้วว่าง) ·
-- ค่ามือ 600 ฿ ไม่ขยับเพราะอยู่ที่แถวหมอซึ่งยังอยู่ · เงินเดือนทุกคนยังเป็น 0
-- จึงไม่มีเงินที่จ่ายไปแล้วเปลี่ยนค่า
delete from public.attendance
where id = 'cac00d28-9be7-48ba-9ae3-ef8b13868852';

-- ── กติกา ──────────────────────────────────────────────────────────────────
create or replace function public.attendance_one_role_per_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clash int;
begin
  if new.staff_id is not null then
    select count(*) into v_clash
    from public.attendance a
    join public.staff_members sm on sm.id = new.staff_id
    where sm.therapist_id is not null
      and a.therapist_id = sm.therapist_id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นหมอไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  else
    select count(*) into v_clash
    from public.attendance a
    join public.staff_members sm on sm.therapist_id = new.therapist_id
    where a.staff_id = sm.id
      and a.work_date = new.work_date
      and a.id is distinct from new.id;
    if v_clash > 0 then
      raise exception 'วันนี้ลงเป็นพนักงานต้อนรับไว้แล้ว เลือกได้วันละหนึ่งบทบาท';
    end if;
  end if;
  return new;
end;
$$;

comment on function public.attendance_one_role_per_day() is
  'กันคนเดียวถูกนับสองบทบาทในวันเดียว — ข้อความ error เป็นไทยเพื่อให้แอปส่งขึ้นจอได้ตรงๆ';

drop trigger if exists attendance_one_role on public.attendance;
create trigger attendance_one_role
  before insert or update on public.attendance
  for each row execute function public.attendance_one_role_per_day();
