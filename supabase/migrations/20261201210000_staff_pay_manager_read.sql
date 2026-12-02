-- เปิดให้บัญชีผู้จัดการ "อ่าน" เงินเดือนได้ แต่ยัง "แก้" ไม่ได้
--
-- เจ้าของร้านสั่ง 1 ธ.ค. 2569: พนักงานต้อนรับสองคนที่เหลือรู้เงินเดือนกันอยู่แล้ว
-- และต้องทำเงินเดือนให้ทุกคนของร้านเอง จึงให้เห็นข้อมูลซึ่งกันและกันได้
-- (ยกเลิกเหตุผล "บัญชี manager คือบัญชีที่พนักงานใช้ร่วมกัน" ที่เคยล็อกไว้ทั้งตาราง
--  ใน migration 20261130100000)
--
-- การ "ตั้งเงินเดือนเท่าไร" ยังเป็นการตัดสินใจของเจ้าของร้าน ไม่ใช่งานทำเงินเดือน
-- จึงแยกสิทธิ์: select เปิดถึงผู้จัดการ · insert/update/delete ยังเฉพาะ admin
--
-- ผลพลอยได้: v_staff_month ที่ inner join staff_pay คืนแถวให้ผู้จัดการแล้ว
-- หน้า /team/{คน} จึงโชว์เงินเดือน + OT + ส่วนแบ่งคอม ให้ผู้จัดการเห็นเหมือนเจ้าของ

drop policy if exists staff_pay_admin on public.staff_pay;

create policy staff_pay_select on public.staff_pay
  for select using (app_role() in ('admin', 'manager'));

create policy staff_pay_insert on public.staff_pay
  for insert with check (app_role() = 'admin');

create policy staff_pay_update on public.staff_pay
  for update using (app_role() = 'admin') with check (app_role() = 'admin');

create policy staff_pay_delete on public.staff_pay
  for delete using (app_role() = 'admin');
