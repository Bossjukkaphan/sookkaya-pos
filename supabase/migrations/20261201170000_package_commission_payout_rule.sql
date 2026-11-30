-- กติกาการจ่ายคอมแพ็กเกจ 3% (เจ้าของร้านตัดสิน 30 พ.ย. 2569)
--
--  1) จ่าย "ทุกสิ้นเดือนพร้อมเงินเดือน" → เข้ายอดคาดหวังของงวดเงินเดือน
--     (ก่อนหน้านี้ตั้งใจเว้นไว้เพราะยังไม่รู้ว่าจ่ายไปกับงวดไหน — ดู comment เดิมใน
--      20261201130000 ที่บอกว่า staff_salary_expected ไม่ถูกแตะโดยเจตนา)
--  2) หมอนวด "ยังไม่มีสิทธิ์" — ระบบใหม่ที่หมอนวดได้คอมด้วยเริ่มเดือน ธ.ค. 2569
--
-- ของ พ.ย. และก่อนหน้า: ฝั่งหน้าบ้าน (พนักงาน) ได้ตามปกติ เพราะสิทธิ์ของพนักงาน
-- ไม่ใช่ของใหม่ มีแต่ฝั่งหมอนวดที่เพิ่งเริ่ม

-- ═══ 1 ฝั่งหมอนวดเริ่ม 1 ธ.ค. 2569 ═══
--
-- บังคับที่ฐานข้อมูลแบบเดียวกับวันเริ่ม OT (overtime_requests_start_date) เพราะหน้าจอ
-- ไม่ใช่ด่านสุดท้าย — /packages แก้ย้อนหลังได้ไม่จำกัดเดือนโดยเจตนา ถ้ากันแค่ฝั่งจอ
-- วันหนึ่งใครกดระบุหมอให้ใบเดือน ส.ค. ก็จะมีคอมที่ไม่มีใครเคยสัญญาไว้โผล่ในยอดจ่าย
--
-- ตอนเพิ่ม: ยังไม่มีใบไหนระบุหมอเป็นคนเชียร์เลย (0 จาก 154 ใบ) จึงไม่ต้องล้างข้อมูลก่อน
alter table public.member_topups
  add constraint member_topups_therapist_seller_start
  check (sold_by_therapist_id is null or topup_date >= date '2026-12-01');

comment on constraint member_topups_therapist_seller_start on public.member_topups is
  'หมอนวดมีสิทธิ์ได้คอมเชียร์แพ็กเกจตั้งแต่ 1 ธ.ค. 2569 (เจ้าของร้านตัดสิน 30 พ.ย. 2569)';

-- ═══ 2 คอมแพ็กเกจเข้ายอดคาดหวังของงวดเงินเดือน ═══
--
-- นับทั้งสองฝั่งของคนคนเดียว (บูมเป็นได้ทั้งพนักงานและหมอ) ด้วย or เดียวกับ
-- v_staff_month — ใบเดียวนับครั้งเดียวเสมอเพราะ check member_topups_one_seller
-- บังคับว่าใบหนึ่งมีคนเชียร์ได้ฝั่งเดียว
--
-- คนที่ลาออกไม่เข้ายอด (where sm.is_active เดิม) เหมือนเงินเดือนและ OT — คอมของคนที่
-- ลาออกยังเห็นครบที่ /packages ซึ่งเป็นหน้าที่ใช้ตรวจและจ่ายจริง
--
-- หมอนวดที่ไม่ได้เป็นพนักงานประจำไม่อยู่ในฟังก์ชันนี้ (ไม่มีแถวใน staff_members/staff_pay)
-- ยอดของพวกเขาเริ่มมีได้เดือน ธ.ค. และยังไม่มีช่องจ่ายในระบบงวด — ค้างรอเจ้าของร้านบอกว่า
-- จะจ่ายไปกับงวดค่ามือ 21-สิ้นเดือน หรือเป็นบรรทัดแยกคู่กับเงินเดือน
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

  select coalesce(sum(
           public.staff_net_salary(sp.base_salary, td.days) + ot.amount + pkg.amount
         ), 0)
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
  left join lateral (
    select coalesce(sum(public.package_commission(t.cash_received)), 0) as amount
    from public.member_topups t
    where t.is_active
      and (t.sold_by_staff_id = sm.id
           or (sm.therapist_id is not null and t.sold_by_therapist_id = sm.therapist_id))
      and date_trunc('month', t.topup_date)::date = date_trunc('month', p_month)::date
  ) pkg on true
  where sm.is_active;

  return v;
end;
$$;

comment on function public.staff_salary_expected(date) is
  'ยอดรวมเงินเดือน + OT + คอมแพ็กเกจ 3% ที่คาดว่าต้องจ่ายของเดือนนั้น (จ่ายสิ้นเดือนก้อนเดียว) — admin + manager เท่านั้น';

revoke all on function public.staff_salary_expected(date) from public;
revoke all on function public.staff_salary_expected(date) from anon;
grant execute on function public.staff_salary_expected(date) to authenticated, service_role;
