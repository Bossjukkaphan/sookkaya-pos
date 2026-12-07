-- ค่าธรรมเนียมบัตรเครดิต 2% — ต้นทุนที่ร้านโดนหักทุกครั้งที่ลูกค้ารูดบัตร
--
-- ก่อนหน้านี้ไม่เคยถูกบันทึกที่ไหนเลย กำไรทุกเดือนในหน้า /finance จึงสูงกว่าจริง
-- ประมาณเดือนละ 1,000-3,000 บาท (เม.ย.-ธ.ค. 2569 รวม ~20,279 บาท)
--
-- กติกาที่เจ้าของร้านตัดสิน (6 ธ.ค. 2569):
--   · คิดจากยอดรูดบัตรจริงทั้งสองทาง — บรรทัดรับเงินของบิล + ใบเติมเงินสมาชิก
--     (ฝั่งเติมเงินใหญ่กว่าฝั่งบิลเกือบเท่าตัว: พ.ย. บิล 53,500 · เติมเงิน 100,260)
--   · คิดย้อนหลังทั้งหมด เพราะธนาคารหักมาตลอดอยู่แล้ว ระบบแค่ไม่เคยบันทึก
--   · เฉพาะ 'บัตรเครดิต' เท่านั้น — QR Code / เงินสด / E-Wallet ไม่มีค่าธรรมเนียม
--
-- ตัวเลขนี้ "คำนวณเอง" ไม่ได้สร้างแถวในตาราง expenses จงใจ:
-- ถ้าแก้บิลหรือลบใบเติมเงินทีหลัง ค่าธรรมเนียมขยับตามเองทันที ไม่มีอะไรให้ใครต้องจำ
-- และไม่มีทางซ้ำกับรายจ่ายที่คีย์มือ (ด่านกระทบยอด card_fee_double_recorded เฝ้าอยู่)
--
-- ข้อจำกัดที่รู้ตัว: มีอัตราเดียวใช้กับทุกเดือน ถ้าธนาคารขึ้นอัตราแล้วไปแก้เลขในหน้าตั้งค่า
-- ประวัติเดือนเก่าจะถูกคิดใหม่ที่อัตราใหม่ด้วย — ตอนนี้ร้านมีอัตราเดียวมาตลอดจึงยังไม่เป็นปัญหา
-- วันไหนอัตราเปลี่ยนจริงต้องเพิ่มคอลัมน์ "เริ่มใช้วันที่" (ยังไม่ทำ เพราะจะไม่มีใครใช้)

insert into public.settings (key, value) values ('credit_card_fee_pct', '2')
on conflict (key) do nothing;

-- ยอดรูดบัตรและค่าธรรมเนียมรายวัน — สูตรค่าธรรมเนียมอยู่ที่นี่ที่เดียว
--
-- อัตราอ่านจาก settings แต่ต้องกันค่าขยะ: ถ้าใครใส่ข้อความที่ cast เป็น numeric ไม่ได้
-- การ cast จะพังทั้ง view แล้วหน้า /finance ล่มทั้งหน้า จึงเช็ก regex ก่อน
-- และตกไปที่ 2 (ค่าตั้งต้น) ไม่ใช่ 0 — เพราะ 0 คือ "ไม่มีค่าธรรมเนียม" ซึ่งโกหกเงียบ ๆ
-- (ฝั่งแอปก็ validate อีกชั้นที่ saveSetting ด่านนี้เป็นตัวกันพลาดชั้นสุดท้าย)
create view public.v_card_fee_daily with (security_invoker = true) as
with pct as (
  select coalesce(
    (select case when s.value ~ '^[0-9]+(\.[0-9]+)?$' then s.value::numeric end
       from public.settings s where s.key = 'credit_card_fee_pct'),
    2
  ) as pct
), charged as (
  -- บิลลูกค้า: นับตามวันเงินเข้าจริง (received_date) แนวเดียวกับ cash_in
  -- v_bill_payments รวมบิลเก่าที่ยังไม่ track ให้แล้ว จึงครอบคลุมตั้งแต่ก่อนมีระบบแบ่งจ่าย
  select p.received_date as fee_date, p.amount as amount
  from public.v_bill_payments p
  where p.method = 'บัตรเครดิต'
  union all
  -- เติมเงินสมาชิก: cash_received คือเงินที่ลูกค้าจ่ายจริง ไม่ใช่ credit_added ที่รวมของแถม
  select t.topup_date, t.cash_received
  from public.member_topups t
  where t.payment_method = 'บัตรเครดิต'
)
select c.fee_date,
       sum(c.amount) as card_charged,
       -- ปัดที่ยอดรวมของวัน ไม่ใช่รายรายการ — ต่างกันไม่ถึงสตางค์
       -- และด่านกระทบยอดต้องคิดด้วยวิธีเดียวกันเป๊ะ
       round(sum(c.amount) * (select pct from pct) / 100, 2) as card_fee
from charged c
group by c.fee_date;

-- view นี้เป็นตัวเลขการเงิน ห้ามให้คนที่ไม่ล็อกอินอ่าน
-- (ของเดิมหลาย view เผลอให้ anon อ่านได้ ตัวใหม่ไม่เดินตามรอยนั้น)
revoke all on public.v_card_fee_daily from anon;

-- กำไรขาดทุนรายเดือน — เพิ่มค่าธรรมเนียมบัตรเป็นต้นทุน แล้วหักออกจากกำไรทั้งสองฝั่ง
-- คอลัมน์ใหม่ต่อท้ายเสมอ เพื่อให้ create or replace view ผ่าน (Postgres ห้ามสลับลำดับเดิม)
create or replace view public.v_monthly_pl with (security_invoker = true) as
 WITH months AS (
         SELECT DISTINCT to_char(sales.sale_date::timestamp with time zone, 'YYYY-MM'::text) AS month
           FROM sales
        UNION
         SELECT DISTINCT to_char(expenses.expense_date::timestamp with time zone, 'YYYY-MM'::text) AS to_char
           FROM expenses
        UNION
         -- เดือนที่มีแต่การรูดบัตร (เช่น มีแต่คนมาเติมเงินสมาชิก ไม่มีบิลขายและไม่มีรายจ่าย)
         -- ถ้าไม่ใส่ไว้ เดือนแบบนั้นจะหลุดจากตาราง แล้วค่าธรรมเนียมหายไปเงียบ ๆ
         SELECT DISTINCT to_char(v_card_fee_daily.fee_date::timestamp with time zone, 'YYYY-MM'::text) AS to_char
           FROM v_card_fee_daily
        ), sales_m AS (
         SELECT to_char(v_daily_summary.sale_date::timestamp with time zone, 'YYYY-MM'::text) AS month,
            sum(v_daily_summary.net_revenue) AS net_revenue,
            sum(v_daily_summary.cash_in) AS cash_in,
            sum(v_daily_summary.sessions) AS sessions
           FROM v_daily_summary
          GROUP BY (to_char(v_daily_summary.sale_date::timestamp with time zone, 'YYYY-MM'::text))
        ), card_m AS (
         SELECT to_char(v_card_fee_daily.fee_date::timestamp with time zone, 'YYYY-MM'::text) AS month,
            sum(v_card_fee_daily.card_charged) AS card_charged,
            sum(v_card_fee_daily.card_fee) AS card_fee
           FROM v_card_fee_daily
          GROUP BY (to_char(v_card_fee_daily.fee_date::timestamp with time zone, 'YYYY-MM'::text))
        ), comm_m AS (
         SELECT to_char(v_therapist_daily.work_date::timestamp with time zone, 'YYYY-MM'::text) AS month,
            sum(v_therapist_daily.total_income) AS commission_cost,
            sum(v_therapist_daily.net_commission) - sum(v_therapist_daily.total_commission) AS guarantee_topup
           FROM v_therapist_daily
          GROUP BY (to_char(v_therapist_daily.work_date::timestamp with time zone, 'YYYY-MM'::text))
        ), exp_m AS (
         SELECT to_char(expenses.expense_date::timestamp with time zone, 'YYYY-MM'::text) AS month,
            sum(expenses.amount) AS expense_total,
            sum(expenses.amount) FILTER (WHERE expenses.cost_type = 'fixed'::text) AS fixed_cost,
            sum(expenses.amount) FILTER (WHERE expenses.cost_type = 'variable'::text) AS variable_cost,
            sum(expenses.amount) FILTER (WHERE expenses.cost_type = 'onetime'::text) AS onetime_cost,
            sum(expenses.amount) FILTER (WHERE expenses.category ~~ 'HR / payroll%'::text) AS payroll_paid
           FROM expenses
          GROUP BY (to_char(expenses.expense_date::timestamp with time zone, 'YYYY-MM'::text))
        ), base AS (
         SELECT m.month,
            COALESCE(s.net_revenue, 0::numeric) AS net_revenue,
            COALESCE(s.cash_in, 0::numeric) AS cash_in,
            COALESCE(s.sessions, 0::numeric) AS sessions,
            COALESCE(c.commission_cost, 0::numeric) AS commission_cost,
            COALESCE(c.guarantee_topup, 0::numeric) AS guarantee_topup,
            COALESCE(e.expense_total, 0::numeric) AS expense_total,
            COALESCE(e.fixed_cost, 0::numeric) AS fixed_cost,
            COALESCE(e.variable_cost, 0::numeric) AS variable_cost,
            COALESCE(e.onetime_cost, 0::numeric) AS onetime_cost,
            COALESCE(e.payroll_paid, 0::numeric) AS payroll_paid,
            COALESCE(cf.card_charged, 0::numeric) AS card_charged,
            COALESCE(cf.card_fee, 0::numeric) AS card_fee,
            -- กำไรเงินสด: รายได้ − รายจ่ายที่คีย์ − ค่าธรรมเนียมบัตร (เงินที่ธนาคารหักไปจริง)
            COALESCE(s.net_revenue, 0::numeric) - COALESCE(e.expense_total, 0::numeric)
              - COALESCE(cf.card_fee, 0::numeric) AS profit_cash,
            COALESCE(s.net_revenue, 0::numeric) - COALESCE(c.commission_cost, 0::numeric)
              - (COALESCE(e.expense_total, 0::numeric) - COALESCE(e.payroll_paid, 0::numeric))
              - COALESCE(cf.card_fee, 0::numeric) AS profit_accrual
           FROM months m
             LEFT JOIN sales_m s ON s.month = m.month
             LEFT JOIN comm_m c ON c.month = m.month
             LEFT JOIN exp_m e ON e.month = m.month
             LEFT JOIN card_m cf ON cf.month = m.month
        )
 SELECT month,
    net_revenue,
    cash_in,
    sessions,
    commission_cost,
    guarantee_topup,
    expense_total,
    fixed_cost,
    variable_cost,
    onetime_cost,
    payroll_paid,
    profit_cash,
    profit_accrual,
    lag(net_revenue) OVER (ORDER BY month) AS prev_net_revenue,
    sum(net_revenue) OVER (PARTITION BY ("left"(month, 4)) ORDER BY month ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS ytd_net_revenue,
    sum(profit_cash) OVER (PARTITION BY ("left"(month, 4)) ORDER BY month ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS ytd_profit_cash,
    card_charged,
    card_fee
   FROM base;
