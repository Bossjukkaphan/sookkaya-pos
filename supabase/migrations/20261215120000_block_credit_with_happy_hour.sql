-- เครดิตสมาชิกใช้ร่วมกับโปร Happy Hour ไม่ได้ (เจ้าของร้านสั่ง 15/12/2569)
--
-- เหตุผล: แพ็กเกจแถมเครดิต 20% อยู่แล้ว (จ่าย 5,000 ใช้ได้ 6,000) ส่วน Happy Hour มีไว้
-- เติมเตียงว่างช่วงเช้า — ซ้อนกันแล้วเตียง 90 นาทีเหลือกำไรราว 100 ฿ หลังหักค่ามือหมอ
--
-- ด่านนี้เป็นชั้นล่างสุด: จอขายเตือนตอนเลือกโปร, createSale/updateSale ปฏิเสธ,
-- และ CHECK ตัวนี้กันทุกทางที่เขียนลงตาราง (สคริปต์ import, แก้ด้วย SQL ตรง)
--
-- NOT VALID โดยตั้งใจ: มีของเก่าค้างอยู่ 2 แถว (บิลคุณดิว 11 ธ.ค. 2569 ลดเกิน 600 ฿)
-- ซึ่งเจ้าของร้านสั่งให้ปล่อยไว้ ไม่ตามเก็บย้อนหลัง — แถวใหม่และการแก้แถวเดิมยังโดนบังคับเต็ม
alter table public.sales
  add constraint sales_credit_not_with_happy_hour
  check (
    coalesce(credit_used, 0) = 0
    or public.promo_key(coupon_promo) <> 'happyhours'
  )
  not valid;

comment on constraint sales_credit_not_with_happy_hour on public.sales is
  'เครดิตสมาชิกห้ามใช้ร่วมกับ Happy Hour (15/12/2569) — ดู src/lib/promo.ts: creditHappyHourError';
