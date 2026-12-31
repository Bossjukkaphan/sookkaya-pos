-- บังคับให้ผลตรวจรายคืนบอกว่า "ตรวจด้านไหนไปแล้ว" ไม่ใช่แค่ตรง/ไม่ตรง
--
-- 31 ธ.ค. 2569: เจ้าของร้านสั่งให้การตรวจประจำคืนครอบคลุมช่องทางชำระเงินและการใช้
-- เครดิตสมาชิกด้วย หลังพบบิล 3 ใบ (เพ็ชชรัตน์ 15 เม.ย. · ออม 11 ต.ค. · อาบทิพย์ 13 ต.ค.)
-- ที่ลงช่องทางชำระเงินคนละอย่างกับไทยแฮนด์อยู่หลายเดือนโดยไม่มีใครรู้
--
-- ต้นเหตุที่หลุด: ตารางนี้เก็บได้แค่ status กับ issues ใครก็ตามที่ตรวจไม่ครบจึงยัง
-- ลงผลเป็น match ได้ และพนักงานได้ข้อความ "✅ สองระบบตรงกัน" ทั้งที่อาจตรวจแค่บิล
-- (24 คืนแรก 8-31 ธ.ค. ตรวจช่องทางชำระเงินจริงแค่ 2 คืน · ไม่เคยตรวจยอดคงเหลือรายคน)
--
-- แถวเก่าที่ไม่มีค่านี้ถือว่า "ยังไม่ได้ตรวจทุกด้าน" โดยตั้งใจ — ห้ามเติมย้อนหลังให้
-- เป็นครบ เพราะจะกลายเป็นการรับรองสิ่งที่ไม่มีใครตรวจ

alter table public.pos_reconcile_reports
  add column checked jsonb not null default '[]'::jsonb
  check (jsonb_typeof(checked) = 'array');

comment on column public.pos_reconcile_reports.checked is
  'ด้านที่คืนนั้นตรวจจริง: bills, payment, credit, balance (ดู RECONCILE_ASPECTS ใน src/lib/pos-reconcile.ts) — ด้านที่ไม่อยู่ในนี้ ข้อความไลน์จะบอกว่ายังไม่ได้ตรวจ';

-- ชื่อด้านนอกรายการ = พิมพ์ผิดหรือคนละเวอร์ชันกับโค้ด ต้องไม่ถูกบันทึกเงียบ ๆ
-- (ใช้ <@ เพราะ Postgres ไม่ยอมให้มี subquery ใน check constraint)
alter table public.pos_reconcile_reports
  add constraint pos_reconcile_checked_known_aspects
  check (checked <@ '["bills", "payment", "credit", "balance"]'::jsonb);

-- ใบงานสำหรับงานตรวจประจำคืน — ให้ดึงด้วยคำสั่งเดียว ไม่ต้องเขียน SQL ใหม่ทุกคืน
-- (ที่ผ่านมาต้องประกอบคำสั่งเองทุกครั้ง จึงตรวจบ้างไม่ตรวจบ้าง)
--
-- มีเบอร์โทรเพราะเป็นกุญแจเดียวที่จับคู่ลูกค้ากับไทยแฮนด์ได้ — ใช้ตอนตรวจเท่านั้น
-- ห้ามใส่เบอร์ลงใน issues ที่ส่งเข้าไลน์ (ดู comment ของคอลัมน์ issues)

create view public.v_reconcile_day with (security_invoker = true) as
select
  s.sale_date,
  s.sale_time,
  coalesce(s.bill_id, s.id) as bill_key,
  s.receipt_no,
  s.customer_name,
  c.phone as customer_phone,
  s.service_name,
  s.net_amount,
  s.payment_method,
  coalesce(s.credit_used, 0) as credit_used,
  s.is_request,
  s.room_fee,
  s.therapist_id,
  s.booking_channel,
  s.payments_tracked
from public.sales s
left join public.customers c on c.id = s.customer_id;

revoke all on public.v_reconcile_day from anon;
comment on view public.v_reconcile_day is
  'ใบงานเทียบรายบิลกับไทยแฮนด์ (ด้าน bills/payment/credit) — มีเบอร์โทรไว้จับคู่ลูกค้า ห้ามส่งต่อเข้าไลน์';

-- ยอดเครดิตคงเหลือรายคน = ตัวเดียวที่จับความผิดพลาดของบิลเก่าที่ผ่านไปแล้วได้
-- เคสเพ็ชชรัตน์ (15 เม.ย.) และอาบทิพย์ (13 ต.ค.) ถูกจับได้ด้วยวิธีนี้เมื่อ 31 ธ.ค. 69
-- หลังผ่านไป 8 เดือนและ 2 เดือนตามลำดับ
create view public.v_reconcile_credit_balance with (security_invoker = true) as
select
  c.phone as customer_phone,
  c.name as customer_name,
  v.tier,
  v.topup_date,
  v.expiry_date,
  (v.expiry_date - v.topup_date) as expiry_days,
  v.remaining,
  v.is_active,
  -- ใบที่หมดอายุไปแล้วไม่ต้องเทียบ: ลูกค้าใช้ไม่ได้ทั้งสองระบบ และการไปแก้วันย้อนหลัง
  -- คือการแก้ประวัติ ไม่ใช่การแก้ข้อมูลผิด (ใบเก่าก่อน 31 ธ.ค. 69 จึงยังเป็น 183-198 วัน)
  (v.expiry_date >= current_date) as usable_today
from public.v_topup_balances v
join public.customers c on c.id = v.customer_id
where v.remaining > 0 and v.is_active;

revoke all on public.v_reconcile_credit_balance from anon;
comment on view public.v_reconcile_credit_balance is
  'ใบงานเทียบยอดเครดิตคงเหลือรายคนกับไทยแฮนด์ (ด้าน balance) — เทียบเฉพาะแถว usable_today = true ซึ่ง expiry_days ต้องเป็น 180 (Silver) หรือ 365 (Gold/Platinum) ยกเว้นใบที่เจ้าของร้านสั่งยกเว้น (เบลล์ 273 · ปรีชา 181 · ออม 184)';
