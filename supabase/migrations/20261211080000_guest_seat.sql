-- "ที่นั่ง" ในบิล — แยกคนจ่ายออกจากคนที่มานวดจริง เพื่อให้จำนวนลูกค้าของร้านตรงความจริง
--
-- ปัญหาที่เจอ (ตรวจ 10 ธ.ค. 2569 ตอนเทียบกับ Thai Hand):
--   POS บอก 27 รายการ / ลูกค้าไม่ซ้ำ 19 · Thai Hand บอก 19 บิล / ลูกค้า 26 คน
--   ยอดเงินตรงกันทุกบาท เพราะทั้งสองฝั่งคิดจากเงินจริง — ที่ไม่ตรงคือ "หน่วยที่นับ"
--   วันนั้นมี 7 คู่ที่มาด้วยกันแต่ถูกลงชื่อลูกค้าคนเดียวซ้ำสองแถว (เวลาเดียวกัน หมอคนละคน)
--   30 วันล่าสุด: 205 จาก 653 รายการ (31%) ชื่อลูกค้าซ้ำกับรายการอื่นในวันเดียวกัน
--
-- กติกาที่เจ้าของร้านตัดสิน (11 ธ.ค. 2569):
--   · ที่นั่ง 1 = เจ้าของบิล (คนจ่าย/คนโทรจอง) · 2 ขึ้นไป = คนที่มาด้วยของใบเดียวกัน
--   · คนที่มาด้วย "ไม่ต้องขอชื่อหรือเบอร์ และไม่สร้างระเบียนลูกค้าใหม่" — ลูกค้าที่มาเป็น
--     กลุ่ม (เช่นคนโทรจองคนเดียวให้คนที่บ้านสี่คน) ไม่สะดวกให้ชื่อทุกคน แต่ร้านต้องนับหัวได้
--   · เริ่มใช้ตั้งแต่ 11 ธ.ค. 2569 เป็นต้นไป ไม่แก้ข้อมูลย้อนหลัง (เงินถูกอยู่แล้ว และชื่อ
--     คนที่มาด้วยของบิลเก่ากู้คืนไม่ได้) — แถวเก่า guest_seat = null ถือเป็นเจ้าของบิล
--     การนับหัวคนของวันเก่าจึงเท่ากับ "ลูกค้าไม่ซ้ำ" เหมือนเดิมเป๊ะ ไม่มีตัวเลขไหนขยับ
--
-- เงินไม่ขยับแม้แต่บาท: ทุกแถวยังผูก customer_id ของคนจ่ายเหมือนเดิม เครดิตสมาชิก แต้ม
-- ค่ามือหมอ และ view ที่นับตามตัวลูกค้า (v_customer_ltv / v_customer_issues / v_promo_roi)
-- ไม่ถูกแตะเลย — ที่นั่งเป็นข้อมูล "ใครมานวด" ไม่ใช่ "ใครจ่าย" ตามกติกาเดิมที่เงินตามคนจ่าย

alter table public.sales
  add column guest_seat smallint check (guest_seat between 1 and 20);
comment on column public.sales.guest_seat is
  'ที่นั่งในบิล: 1 = เจ้าของบิล (คนจ่าย) · 2+ = คนที่มาด้วยของใบเดียวกัน (ไม่มีระเบียนลูกค้า) · null = ข้อมูลก่อน 11/12/2569 ถือเป็นเจ้าของบิล';

alter table public.queue_entries
  add column guest_seat smallint check (guest_seat between 1 and 20);
comment on column public.queue_entries.guest_seat is
  'ที่นั่งของการ์ด — ไหลไปเป็น sales.guest_seat ตอนเก็บเงิน · บอร์ดคิวแสดง "คนที่ N" ให้พนักงานเรียกถูกคน';

-- สรุปรายวัน: เพิ่มหัวคนจริงกับใบจ่ายเงิน ให้สามหน่วยอยู่ข้างกันและไม่ถูกอ่านสลับกันอีก
--   sessions = รายการบริการ (1 คน × 1 เมนู × 1 หมอ) — เดิม ไม่เปลี่ยนความหมาย
--   heads    = หัวคนจริง: เจ้าของบิลผูกตามตัวลูกค้า (คนเดิมมาสองรอบ = หัวเดียว) ·
--              คนที่มาด้วยผูกตาม "ใบที่มาด้วยกัน + เลขที่นั่ง" (คนจ่ายคนเดิมพาเพื่อน
--              คนละคนมาเช้า-เย็นจึงเป็นสองหัว ไม่ถูกยุบ) · ลูกค้าที่ไม่ผูกระเบียนนับรายแถว
--   bills    = ใบจ่ายเงิน: บิลชุด (คนเดิมหลายคอร์ส) และบิลกลุ่ม (มาด้วยกันจ่ายรวม) = ใบเดียว
-- สูตรเดียวกับ headKey ใน src/lib/guest-seat.ts เป๊ะ — ฝั่งจอกับฝั่งฐานข้อมูลต้องได้เลขเท่ากัน
create or replace view public.v_daily_summary with (security_invoker = true) as
 WITH sales_day AS (
         SELECT sales.sale_date,
            count(*) AS sessions,
            sum(sales.net_amount) AS volume,
            sum(COALESCE(sales.revenue_recognize, sales.net_amount)) AS net_revenue,
            sum(sales.discount) AS discount_total,
            sum(COALESCE(sales.room_fee, 0::numeric)) AS room_fee_total,
            count(DISTINCT
              CASE WHEN COALESCE(sales.guest_seat, 1) = 1
                THEN 'c:' || COALESCE(sales.customer_id::text, 'row:' || sales.id::text)
                ELSE 'g:' || COALESCE(sales.group_id, sales.bill_id, sales.id)::text
                     || ':' || sales.guest_seat::text
              END) AS heads,
            count(DISTINCT COALESCE(sales.bill_id, sales.group_id, sales.id)) AS bills
           FROM sales
          GROUP BY sales.sale_date
        ), topup_day AS (
         SELECT member_topups.topup_date,
            sum(member_topups.cash_received) AS topup_cash
           FROM member_topups
          GROUP BY member_topups.topup_date
        ), pay_day AS (
         SELECT v_bill_payments.received_date AS sale_date,
            sum(v_bill_payments.amount) AS sales_cash
           FROM v_bill_payments
          GROUP BY v_bill_payments.received_date
        )
 SELECT COALESCE(s.sale_date, t.topup_date, p.sale_date) AS sale_date,
    COALESCE(s.sessions, 0::bigint) AS sessions,
    COALESCE(s.volume, 0::numeric) AS volume,
    COALESCE(s.net_revenue, 0::numeric) AS net_revenue,
    COALESCE(s.discount_total, 0::numeric) AS discount_total,
    COALESCE(p.sales_cash, 0::numeric) + COALESCE(t.topup_cash, 0::numeric) AS cash_in,
    COALESCE(s.room_fee_total, 0::numeric) AS room_fee_total,
    COALESCE(s.heads, 0::bigint) AS heads,
    COALESCE(s.bills, 0::bigint) AS bills
   FROM sales_day s
     FULL JOIN topup_day t ON t.topup_date = s.sale_date
     FULL JOIN pay_day p ON p.sale_date = COALESCE(s.sale_date, t.topup_date);
