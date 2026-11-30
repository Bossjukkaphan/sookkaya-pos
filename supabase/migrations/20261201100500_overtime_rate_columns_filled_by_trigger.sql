-- hours / rate_per_hour ต้องเป็น "ไม่ส่งมาก็ได้" ในสายตาตัวสร้าง TypeScript types
--
-- เดิมสองคอลัมน์เป็น NOT NULL โดยไม่มี DEFAULT เพราะ trigger เติมค่าให้จาก settings
-- แต่ตัวสร้าง types ไม่รู้จัก trigger มันจึงบังคับให้ฝั่ง TS ส่ง hours/rate_per_hour
-- มาตอน insert ซึ่งขัดกติกาของโปรเจกต์ตรง ๆ — ถ้าหน้าจอส่งเงินมาได้
-- ใครแก้ request ก็กำหนดค่าแรงตัวเองได้ และสูตรเงินจะมีสองแหล่ง
--
-- ใส่ DEFAULT แทนไม่ได้ เพราะค่า default จะทำให้ค่าไม่เคยเป็น null
-- → trigger ไม่เคยทำงาน → เรตจะถูกฝังไว้ในนิยามคอลัมน์ และ settings จะไม่มีความหมาย
--
-- ทางที่ถูกคือปล่อยให้ "ว่างได้ตอนส่งเข้ามา" แล้วบังคับว่าหลัง trigger ทำงานต้องมีค่า
-- ด้วย CHECK ซึ่ง Postgres ตรวจ *หลัง* BEFORE trigger — การันตีเท่า NOT NULL เดิมเป๊ะ
alter table public.overtime_requests alter column hours drop not null;
alter table public.overtime_requests alter column rate_per_hour drop not null;

alter table public.overtime_requests
  add constraint overtime_requests_hours_filled
  check (hours is not null and hours > 0 and hours <= 12);

alter table public.overtime_requests
  add constraint overtime_requests_rate_filled
  check (rate_per_hour is not null and rate_per_hour >= 0);
