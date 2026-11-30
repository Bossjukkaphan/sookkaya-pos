-- แก้ตามผลรีวิวทั้งสาขาของระบบ OT (30 พ.ย. 2569)
--
-- ดูสเปก: docs/superpowers/specs/2026-11-30-overtime-design.md

-- ═══ 1 (Critical) ผู้เรียกกำหนดค่าแรง OT ของตัวเองได้ ═══
--
-- trigger เดิมเติม hours/rate_per_hour "เฉพาะเมื่อเป็น null" ซึ่งหมายความว่าถ้าผู้เรียก
-- ส่งค่ามาเอง ค่านั้นถูกใช้ตรง ๆ ไม่มีอะไรปฏิเสธ · policy ตรวจแค่บทบาทกับ status
-- และ CHECK ยอมรับ hours ถึง 12 กับ rate เท่าไรก็ได้
--
-- ของจริงที่ทำได้: พนักงานที่นั่งบัญชีผู้จัดการร่วมเปิด devtools แล้วยิง
-- POST /rest/v1/overtime_requests ด้วย token ของตัวเอง ใส่ hours 12 rate 50000
-- → ใบ pending ที่หน้าอนุมัติโชว์ยอดเดียวกับใบปกติแค่ตัวเลขต่าง (ตัวเล็ก สีเทา)
-- กดอนุมัติแล้วเงินเข้ารายได้เดือนนั้นจริง
--
-- นี่คือสิ่งที่คอมเมนต์ของ migration ก่อนหน้าสัญญาว่ากันไว้แต่ไม่เคยมีกฎรองรับ
-- แก้ให้ถูก: ฝั่งฐานข้อมูลเขียนตัวเลขเงินเองทุกครั้ง ค่าที่ผู้เรียกส่งมาถูกทิ้งเสมอ
-- และการแก้ใบทีหลังห้ามขยับเงินเด็ดขาด (เงินของใบที่ออกไปแล้วต้องนิ่ง)

-- ═══ 2 (Important) ลบแถวเข้างานแล้วใบ pending ตัดสินไม่ได้ทั้งอนุมัติและไม่อนุมัติ ═══
--
-- trigger เดิมเป็น `before insert or update` และตรวจ "ต้องมีวันเข้างาน" ทุกครั้ง
-- พอใครกดยกเลิกเช็คอินของวันนั้น (กดพลาดแล้วแก้ หรือสลับบูมไปฝั่งหมอ) ใบที่ค้างอยู่
-- จะตัดสินไม่ได้เลย — ป้ายแดงบนกระดิ่งค้างและกดอะไรในหน้า /overtime ก็ขึ้น error
-- ที่อ่านไม่ได้ความ ("ยังไม่ได้ลงเข้างาน...") ทั้งที่กำลังจะกดไม่อนุมัติ
--
-- แก้: ตรวจเรื่องวันเฉพาะตอนสร้างใบใหม่หรือตอนย้ายวันของใบ
-- ใบที่ค้างจึงตัดสินได้เสมอ และใบ approved ที่วันเข้างานหายไปทีหลังจะถูกจับด้วย
-- ด่านกระทบยอด ot_approved_without_attendance แทน (ตามที่สเปกข้อ 9.2 ตั้งใจ)

-- ═══ 3 (Important) ค่า settings ที่เป็นตัวเลขแต่อยู่นอกช่วง ทำให้ทั้งร้านแจ้ง OT ไม่ได้ ═══
--
-- setting_numeric กันข้อความขยะแล้ว แต่ '0' (วิธีที่คนจะลองใช้เพื่อ "ปิด OT")
-- หรือ '13' ผ่าน regex ไปชน CHECK overtime_requests_hours_filled
-- → หน้าร้านเห็นข้อความอังกฤษดิบ ๆ ว่า violates check constraint แล้วแจ้ง OT ไม่ได้ทั้งร้าน
-- แก้: ค่านอกช่วงที่ใช้ได้ให้ตกไปใช้ค่า default เหมือนค่าขยะ
create or replace function public.overtime_requests_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hours numeric;
  v_rate numeric;
begin
  if tg_op = 'INSERT' then
    v_hours := public.setting_numeric('ot_hours_per_day', 2);
    v_rate := public.setting_numeric('ot_rate_per_hour', 50);
    -- ช่วงที่ยอมรับต้องตรงกับ CHECK ของตาราง ไม่งั้นค่าที่ผ่านด่านนี้จะไปตายที่ CHECK
    -- เพดานเรต 1,000 ฿/ชม. เป็นเพดานกันพิมพ์ผิด (ค่าจริงคือ 50)
    if v_hours is null or v_hours <= 0 or v_hours > 12 then v_hours := 2; end if;
    if v_rate is null or v_rate < 0 or v_rate > 1000 then v_rate := 50; end if;
    new.hours := v_hours;
    new.rate_per_hour := v_rate;
  else
    -- ห้ามขยับเงินของใบที่มีอยู่แล้ว ไม่ว่าใครสั่งมาทางไหน
    new.hours := old.hours;
    new.rate_per_hour := old.rate_per_hour;
  end if;

  if tg_op = 'INSERT' or new.work_date is distinct from old.work_date then
    if new.work_date > (now() at time zone 'Asia/Bangkok')::date then
      raise exception 'แจ้ง OT ล่วงหน้าไม่ได้';
    end if;
    if not exists (
      select 1 from public.attendance a
      where a.staff_id = new.staff_id
        and a.work_date = new.work_date
    ) then
      raise exception 'ยังไม่ได้ลงเข้างานเป็นพนักงานวันนั้น แจ้ง OT ไม่ได้';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.overtime_requests_guard() is
  'ฐานข้อมูลเขียนชั่วโมง/เรต OT เองทุกครั้ง (ผู้เรียกกำหนดเงินไม่ได้) · ใบที่มีอยู่แล้วเงินนิ่ง · ตรวจวันเข้างานเฉพาะตอนสร้างใบหรือย้ายวัน';

-- ═══ 4 (Important) ตารางใหม่ไม่ได้ถอนสิทธิ์ anon แบบที่ตารางเพื่อนบ้านทำ ═══
--
-- Supabase แจก SELECT ให้ anon กับทุกตารางใหม่ตาม default privileges
-- วันนี้ยังไม่รั่วเพราะ policy เป็น `to authenticated` แต่คีย์ anon อยู่ใน bundle
-- สาธารณะของหน้า /book และนี่คือข้อมูล HR — ล็อกชั้นที่สองแบบเดียวกับ
-- staff_members/attendance (ดู migration 20260727090000) ราคาถูกกว่าการเสี่ยง
revoke all on public.overtime_requests from anon;
