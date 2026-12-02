-- ธง "ใบนี้/คนนี้เข้ากองต้อนรับไหม" ติดไปกับ view ที่หน้าจอใช้
--
-- บั๊กที่แก้ (เจอตอนตรวจก่อน deploy 2 ธ.ค. 2569 · ยังไม่มีข้อมูลจริงเข้าเงื่อนไข
-- เพราะทุกใบวันนี้ยังไม่ได้ระบุคนเชียร์ แต่จะระเบิดทันทีที่พี่บูมขายได้วันที่ลงเป็นหมอ):
--
--   v_package_commission_month แยกแถวด้วย seller_kind เท่านั้น หน้า /packages จึงเอา
--   แถว seller_kind='therapist' ทั้งหมดไปโชว์เป็น "เงินของหมอนวด ขายได้ใครได้คนนั้น"
--   (สีเขียว = เงินจริง) แต่ใบที่หมอซึ่งเป็นพนักงานของร้านด้วย (บูม) ขายได้นั้น
--   package_topup_is_pooled บอกว่า "เข้ากอง" → เงินก้อนเดียวถูกโชว์สองที่:
--   ทั้งในกองต้อนรับที่หารกันแล้ว และในตารางเงินของหมอ · ยอดรวมของตารางนั้น
--   ก็จะไม่เท่าการ์ด "คอมฝั่งหมอนวด" ที่คิดจาก therapist_commission (ไม่รวมใบที่เข้ากอง)
--
-- ทางแก้: ให้ view ตอบเองว่าแถวนี้/ใบนี้เข้ากองไหม โดยเรียก package_topup_is_pooled
-- ตัวเดิม (กติกายังอยู่ที่เดียว) · หน้าจอเลิกเดาจากฝั่งคนขาย และเลิกคิดกติกาซ้ำฝั่ง
-- TypeScript (เมื่อก่อนหน้า /packages ทำ Set ของ therapist_id ของพนักงานเอง)

-- ═══ 1. รายคนรายเดือน ═══
--
-- create or replace + ต่อคอลัมน์ท้ายสุด (ไม่ drop) — grant เดิมและ security_invoker
-- จึงอยู่ครบ ไม่ต้องให้สิทธิ์ใหม่ · ลำดับคอลัมน์เดิมห้ามขยับ ไม่งั้น replace จะไม่ยอม
create or replace view public.v_package_commission_month
with (security_invoker = on) as
select
  date_trunc('month', t.topup_date)::date          as month,
  'reception'::text                                as seller_kind,
  t.sold_by_staff_id                               as seller_id,
  sm.name                                          as seller_name,
  count(*)                                         as topups,
  sum(t.cash_received)                             as sold_amount,
  sum(public.package_commission(t.cash_received))  as commission,
  -- ฝั่งต้อนรับเข้ากองทุกใบอยู่แล้ว
  true                                             as goes_to_pool
from public.member_topups t
join public.staff_members sm on sm.id = t.sold_by_staff_id
where t.is_active
group by 1, 2, 3, 4
union all
select
  date_trunc('month', t.topup_date)::date          as month,
  'therapist'::text                                as seller_kind,
  t.sold_by_therapist_id                           as seller_id,
  th.name                                          as seller_name,
  count(*)                                         as topups,
  sum(t.cash_received)                             as sold_amount,
  sum(public.package_commission(t.cash_received))  as commission,
  -- หมอที่เป็นพนักงานของร้านด้วย → ใบของเขาเข้ากองต้อนรับ ไม่ใช่เงินของเขาคนเดียว
  -- (ธงนี้ขึ้นกับตัวคนขายอย่างเดียว ทุกใบของคนเดียวกันจึงเป็นค่าเดียวกันทั้งแถว)
  public.package_topup_is_pooled(t.sold_by_therapist_id) as goes_to_pool
from public.member_topups t
join public.therapists th on th.id = t.sold_by_therapist_id
where t.is_active
group by 1, 2, 3, 4;

comment on view public.v_package_commission_month is
  'คอมแพ็กเกจรายคนรายเดือน · goes_to_pool = เงินก้อนนี้เข้ากองต้อนรับ (ตัวเลขรายคนเป็นผลงาน ไม่ใช่เงินที่ได้รับ) · false = เงินของหมอคนนั้นจริง';

-- ═══ 2. รายใบ ═══
create or replace view public.v_package_topups
with (security_invoker = on) as
select
  t.id,
  t.topup_date,
  date_trunc('month', t.topup_date)::date          as month,
  t.customer_id,
  c.name                                           as customer_name,
  c.nickname                                       as customer_nickname,
  t.tier,
  t.cash_received,
  public.package_commission(t.cash_received)       as commission,
  t.sold_by_staff_id,
  t.sold_by_therapist_id,
  public.package_topup_is_pooled(t.sold_by_therapist_id) as goes_to_pool
from public.member_topups t
left join public.customers c on c.id = t.customer_id
where t.is_active;

comment on view public.v_package_topups is
  'ใบเติมเงินสมาชิกที่ยังใช้งาน + คอม 3% รายใบ · goes_to_pool = คอมใบนี้เข้ากองต้อนรับ (จริงเมื่อไม่ได้ระบุหมอ หรือหมอคนนั้นเป็นพนักงานของร้านด้วย)';

-- ═══ 3. ปิดสิทธิ์ anon ของสอง view นี้ (เจอตอนตรวจก่อน deploy) ═══
--
-- สอง view นี้ยังมี SELECT ติด anon มาจาก default privileges ตั้งแต่ตอนสร้าง
-- (บทเรียนเดิมของโปรเจกต์ที่ migration 20261201200000 ปิดไปแล้วเฉพาะ view ชุดใหม่
--  แต่ชุดนี้สร้างก่อนจึงหลุด) · วันนี้ข้อมูลยังไม่รั่วเพราะ security_invoker + RLS
-- ของ member_topups/customers บังคับ app_role() ซึ่ง anon ได้ NULL → ศูนย์แถว
-- แต่ชั้นที่สองต้องปิดด้วย: ถ้าวันหนึ่งใครเผลอใส่ policy "using (true)" ที่ตารางดิบ
-- ชื่อลูกค้ากับยอดเงินสดจะอ่านได้จากคีย์ anon ที่ฝังอยู่ในหน้าเว็บทันที
revoke all on public.v_package_commission_month from anon;
revoke all on public.v_package_topups from anon;
