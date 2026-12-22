-- อุดรู: หมอนวดลงลากิจได้ ทั้งที่ลากิจเป็นสิทธิ์ของพนักงานเงินเดือน
--
-- ต้นเหตุ: ทริกเกอร์ shift_plans_leave_guard() เขียนขึ้นโดยคิดว่า new.staff_id
-- มีค่าเสมอ แต่แถวของหมอนวดมี therapist_id และ staff_id เป็น null
-- ผลคือด่านทุกด่านในทริกเกอร์เงียบไปเองเมื่อเจอแถวหมอ:
--   • select ... where sm.id = new.staff_id  → ไม่เจอแถว → v_started เป็น null
--     → staff_probation_until(null,null) = null → ด่านทดลองงานไม่ทำงาน
--   • นับเพดานรายเดือน where sp.staff_id = new.staff_id → null = null ไม่เป็นจริง
--     → นับได้ 0 เสมอ → ด่านเพดาน 2 วัน/เดือน ไม่ทำงาน
-- พิสูจน์บน production 23 ธ.ค. 69: insert แถวหมอ + plan='personal' สำเร็จ (ลบทิ้งแล้ว)
--
-- ฝั่งแอปมี STAFF_ONLY กันไว้แค่ holiday_comp กับ vacation ลากิจจึงหลุดทั้งสองชั้น
-- หน้าจอกดให้เกิดไม่ได้ (วงกดของหมอมีแค่ ทำงาน→หยุด→ลา) แต่ server action
-- รับค่าจากฝั่งไคลเอนต์ ชนิดของ TypeScript หายไปตอนรันจริง ด่านจึงต้องอยู่ที่นี่ด้วย
--
-- ลาป่วยยังลงให้หมอได้ตามเดิม ตั้งใจให้เป็นแบบนั้น — เจ้าของร้านสั่งว่าหมอลาป่วย
-- ถือเป็นวันที่ไม่ได้ค่าแรงอยู่แล้ว (ไม่มีคิว = ไม่มีค่ามือ) และการบันทึกไว้มีประโยชน์
-- กับการจัดกำลัง ต่างจากลากิจ/พักร้อน/ชดเชย ที่เป็นสิทธิ์ "หยุดแล้วยังได้เงิน"
create or replace function public.shift_plans_leave_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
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

  -- สามประเภทนี้คือสิทธิ์ "หยุดแล้วยังได้เงิน" ซึ่งมีเฉพาะคนที่รับเป็นเงินเดือน
  -- ไม่มี staff_id = ไม่ใช่พนักงานเงินเดือน ต้องตีกลับก่อนทุกด่าน
  -- ไม่งั้นด่านที่เหลือจะเทียบกับ null แล้วเงียบไปเองทั้งหมด
  if new.staff_id is null then
    raise exception 'วันหยุดชดเชย ลากิจ และลาพักร้อน เป็นสิทธิ์ของพนักงานที่รับเป็นเงินเดือน — พี่หมอนวดคิดค่ามือตามคิวที่ทำจริง ถ้าหยุดให้ลง "หยุด" หรือ "ลา" แทน';
  end if;

  v_year := extract(year from new.work_date)::int;
  select sm.started_on, sm.confirmed_on into v_started, v_confirmed
    from public.staff_members sm where sm.id = new.staff_id;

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
$fn$;
