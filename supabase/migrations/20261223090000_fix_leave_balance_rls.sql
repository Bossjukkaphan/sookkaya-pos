-- ปิดรูข้อมูลพนักงานรั่วถึงคนที่ยังไม่ล็อกอิน
--
-- บั๊กที่ผมทำเองตอนสร้าง v_leave_balance (ไมเกรชัน 20261222090000 และ 20261222110000):
-- สร้างวิวโดยไม่ได้ใส่ `with (security_invoker = true)` และไม่ได้ revoke สิทธิ์ anon
--
-- ผลที่เกิดขึ้นจริงบน production (ยิงทดสอบในนาม anon แล้วได้ 3 แถว):
--   วิวที่ไม่ตั้ง security_invoker จะรันด้วยสิทธิ์ของเจ้าของวิว = ข้าม RLS ของ
--   staff_members กับ shift_plans ทั้งหมด · และ Supabase ให้สิทธิ์ SELECT กับ anon
--   มาเองโดยปริยายเมื่อสร้างวิวใหม่ในสคีมา public
--   สองอย่างรวมกัน = ใครก็ได้ที่มีคีย์ anon (ซึ่งอยู่ใน bundle ของเบราว์เซอร์)
--   อ่านชื่อพนักงาน วันเริ่มงาน วันพ้นทดลองงาน และจำนวนวันลาได้โดยไม่ต้องล็อกอิน
--
-- วิวอื่นทุกตัวในโปรเจกต์นี้ตั้ง security_invoker ไว้หมด (v_staff_month,
-- v_therapist_daily, v_package_pool_share ฯลฯ) ตัวนี้ตัวเดียวที่หลุด
--
-- ตรวจแล้วว่าไม่กระทบใคร: มีแค่หน้า /shifts ที่อ่านวิวนี้ และรันในนามผู้ใช้ที่
-- ล็อกอินแล้ว (authenticated) ซึ่งมีทั้งสิทธิ์ตารางและนโยบาย RLS ครบทั้งสองตาราง
-- ผู้ช่วยไลน์ (assistant_readonly) ไม่เคยอ่านวิวนี้เลย
alter view public.v_leave_balance set (security_invoker = true);

revoke all on public.v_leave_balance from anon;
grant select on public.v_leave_balance to authenticated, service_role;

-- ด่านกันพลาดซ้ำอยู่ใน supabase/reconciliation.sql
-- (ข้อ views_readable_by_anon_without_rls — ต้องเป็น 0 เสมอ)
