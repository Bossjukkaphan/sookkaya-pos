-- สะกด security_invoker ให้ตรงกับ view อื่นทั้งระบบ: true ไม่ใช่ on
--
-- Postgres เก็บ reloptions เป็นข้อความที่เราพิมพ์ลงไปตรง ๆ: เขียน `= on` ก็เก็บว่า
-- "security_invoker=on" ส่วน view อื่น ๆ ทั้งระบบเขียน `= true` จึงเก็บว่า
-- "security_invoker=true" · ทั้งสองค่าให้ผลเหมือนกันเป๊ะ (boolean reloption รับทั้ง on/true)
-- RLS จึงทำงานถูกมาตลอด — ตรวจพฤติกรรมแล้วว่าผู้จัดการอ่าน v_staff_month ได้ 0 แถว
-- และ anon ถูกปฏิเสธ
--
-- แต่ด่าน views_without_security_invoker ใน reconciliation.sql เทียบข้อความตรง ๆ กับ
-- array['security_invoker=true'] จึงฟ้อง FAIL ให้ view ทั้งห้าตัวนี้
-- (ของเฟส 1 สองตัวฟ้องตั้งแต่เมื่อวาน แต่ไม่มีใครเห็นเพราะไฟล์กระทบยอดไม่เคยถูกรันจนจบ
--  — 30 พ.ย. 2569 รันครบทั้ง 50 ข้อครั้งแรกจึงเจอ)
--
-- แก้สองทาง: ที่นี่ทำให้การสะกดเหมือนบ้านหลังเดียวกัน · อีกทางคือทำให้ด่านตรวจ
-- "คุณสมบัติ" ไม่ใช่ "การสะกด" (แก้ในไฟล์ reconciliation.sql)
alter view public.v_overtime                   set (security_invoker = true);
alter view public.v_package_commission_month   set (security_invoker = true);
alter view public.v_package_month_totals       set (security_invoker = true);
alter view public.v_staff_month_days           set (security_invoker = true);
alter view public.v_staff_month                set (security_invoker = true);
