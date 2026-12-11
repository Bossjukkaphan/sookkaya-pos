-- หัวคนของลูกค้าที่ไม่ผูกระเบียน ต้องเกาะ "ใบจ่ายเงิน" ไม่ใช่เกาะแถว
--
-- เจอตอนไล่ตรวจรูโหว่รอบสองของสเปกที่นั่ง (11/12/2569): แถว sales ที่ customer_id เป็น null
-- (walk-in ที่ไม่ขอชื่อ · ข้อมูล import เก่า — 243 แถว ถึง 21/11/2569) ถูกนับเป็นหัวละแถว
-- ถ้าคนเดียวทำสองคอร์สในบิลชุดใบเดียว จะกลายเป็นสองหัวทั้งที่มาคนเดียว
--
-- ตรวจข้อมูลจริงก่อนแก้: แถวที่ไม่มี customer_id และอยู่ในบิลชุด = 0 แถว
-- การแก้นี้จึงไม่ขยับตัวเลขของวันไหนในอดีตเลยแม้แต่วันเดียว (กันอนาคตล้วน ๆ)
--
-- สูตรต้องตรงกับ headKey ใน src/lib/guest-seat.ts เป๊ะ (ที่นั่ง 1 → c:<ลูกค้า> หรือ c:row:<ใบ>)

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
                THEN 'c:' || COALESCE(sales.customer_id::text,
                       'row:' || COALESCE(sales.bill_id, sales.id)::text)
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
