-- ตรวจตัวเลขในฐานข้อมูลกับ Excel เดิม — ต้องผ่านทุกข้อก่อนปิดงาน
-- รันแล้วดูคอลัมน์ result ต้องเป็น PASS ทั้งหมด
--
-- ค่าที่คาดหวังมาจากชีท 'รายจ่ายตามประเภท' และ 'Member Dashboard' ในไฟล์
-- Final_SOOKKAYA_บันทึกรับจ่าย_v15_Latest 3_5_69.xlsx
--
-- ถ้ามี FAIL แม้ข้อเดียว = มีบั๊กในสูตร ห้ามปิดงาน
with expected(check_name, expected_value) as (values
  ('net_revenue_2026_03', 174842),
  -- 316,123 -> 316,032 (ต่าง -91) เมื่อ 31 ธ.ค. 69
  -- ใบเสร็จ SK-20260415-007 (15 เม.ย. · เพ็ชชรัตน์ · 550 บาท) เคยลงเป็น QR Code
  -- ทั้งที่ไทยแฮนด์ตัดเครดิตสมาชิกไปจริง 2,620 บาทในบิลกลุ่มเดียวกัน (690x3 + 550)
  -- แก้ช่องทางเป็น Member Credit ตามคำสั่งเจ้าของร้าน ยอดขายรวมไม่ขยับ แต่รายได้
  -- recognize ลดลง 91.67 ตามสัดส่วนโบนัสของใบเติม Silver (ratio 0.8333)
  -- ไม่ใช่การกลบ FAIL: ข้อมูลเปลี่ยนเพราะแก้ให้ตรงกับเงินที่รับจริง
  ('net_revenue_2026_04', 316032),
  ('net_revenue_2026_05', 286158),
  ('net_revenue_2026_06', 347018),
  -- ก.ค. ตรวจเฉพาะ 1-19 ซึ่งเป็นช่วงที่ไฟล์ Excel ครอบคลุม
  -- (ตั้งแต่ 20 ก.ค. เป็นต้นไปเป็นข้อมูลที่บันทึกผ่านแอป ยอดขยับทุกวัน
  --  ถ้าเอามารวมด้วย การตรวจจะ FAIL ทุกครั้งที่มีการขายใหม่)
  --
  -- Excel ระบุยอดทั้งเดือน 231,947 ค่าที่ถูกคือ 232,337 (ต่าง 390)
  -- สาเหตุ: ใบเสร็จ #97287-116 (5 ก.ค. · นวดแผนไทย 60 นาที · ปิ่น · QR Code · 390 บาท)
  -- ช่อง "รายได้ Recognize" ในชีทบันทึกขายเว้นว่างไว้ ทั้งที่รับเงินจริงผ่าน QR
  -- เป็นช่องโหว่ของสูตรใน Excel ไม่ใช่การตัดสินใจทางบัญชี — ฐานข้อมูลถูกกว่า
  ('net_revenue_2026_07_partial', 232337),
  -- วิวที่คนยังไม่ล็อกอิน (anon) อ่านได้ ทั้งที่ข้างในไม่เคารพ RLS = ข้อมูลรั่ว
  -- เจอจริง 23 ธ.ค. 69: v_leave_balance ลืมใส่ security_invoker ตอนสร้าง
  -- แล้ว Supabase ให้สิทธิ์ anon มาเองโดยปริยาย ชื่อพนักงานกับวันเริ่มงานจึงหลุด
  -- ออกไปให้คนที่ไม่ได้ล็อกอินอ่านได้ (คีย์ anon อยู่ใน bundle ของเบราว์เซอร์)
  -- ข้อนี้กันทุกวิวในอนาคต ไม่ใช่แค่ตัวที่เจอ
  ('views_readable_by_anon_without_rls', 0),
  -- ประกาศกติกาการลาสัญญาว่าช่วงปีใหม่กับสงกรานต์ลงวันหยุดชดเชยไม่ได้
  -- ถ้าแถวช่วงห้ามหายไป ระบบจะกลับไปรับบันทึกเงียบ ๆ โดยไม่มีใครรู้
  ('leave_blackout_rules_missing', 0),
  ('vacation_rows_left', 0),
  ('blackout_table_readable_by_anon', 0),
  -- 209,410 -> 209,960 (ต่าง +550) เมื่อ 31 ธ.ค. 69 — บิลเดียวกับ net_revenue_2026_04
  -- (SK-20260415-007 เพ็ชชรัตน์ 550 บาท ย้ายจาก QR Code มาเป็นเครดิตสมาชิก)
  -- บิลอีกสองใบที่แก้พร้อมกันวันนั้น (อาบทิพย์ 13 ต.ค. 1,290x2) อยู่นอกช่วง <= 19 ก.ค.
  -- จึงไม่กระทบค่านี้
  ('member_credit_used',  209960),
  -- ยอดตัดเครดิตที่ไม่มีก้อนเติมเงินรองรับ = คีย์ผิดใบลูกค้า (เคยเจอ 1,300 บาทของ "เดียร์"
  -- ที่ควรเป็นของ "เดียร์22" แก้แล้ว 2026-08-11) ต้องเป็นศูนย์เสมอ
  --
  -- ตรวจข้อนี้เพิ่มจากการดูยอดติดลบใน member_balances (ไม่ใช่แทนกัน): ยอดติดลบบอกว่า
  -- "มีคนโดนตัดเกิน" แต่ไม่ได้ชี้ว่าใบไหน ข้อนี้ชี้ตัวใบที่ตัดโดยไม่มีก้อนเติมเงินรองรับ
  --
  -- (แก้คอมเมนต์เดิม 2026-08-11: เคยเขียนว่าตั้งแต่เปลี่ยนเป็น FIFO ยอดคงเหลือจะไม่ติดลบอีกแล้ว
  --  ดีไซน์ FIFO นั้นถูกทิ้งไปก่อนขึ้นจริง ของที่ใช้อยู่คือกระปุกเดียว ยอด = ที่ให้ − ที่ใช้
  --  ไม่หนีบที่ 0 ยอดจึงติดลบได้ตามปกติเมื่อคีย์บิลผิดใบ)
  ('orphan_credit_used', 0),
  -- ใบเติมเงินที่ไม่มีวันหมดอายุ = ข้อมูลผิด เพราะ createTopup ใส่ค่าเสมอ
  -- สำคัญขึ้นมากตั้งแต่ 2026-08-11 เพราะวันหมดอายุของทั้งกระปุกคือ MAX ของทุกใบ
  -- ใบที่ค่าว่างจะถูก MAX ข้ามไปเงียบ ๆ ทำให้ลูกค้าอาจหมดอายุเร็วกว่าที่ควร
  ('topup_missing_expiry', 0),
  -- room_fee_total ใน view ต้องตรงกับผลรวมในตาราง sales ทุกวัน ถ้าไม่ตรงแปลว่า
  -- นิยาม view หลุดจากข้อมูลจริง แล้วบรรทัด "ค่าห้องสปา" ในการ์ดรายรับจะโกหก
  ('room_fee_total_mismatch', 0),
  -- ── เฟส 1: ล็อกเงินเดือน + วันละหนึ่งบทบาท (30 พ.ย. 2569) ──
  -- ห้าข้อนี้เป็นค่าคงที่เชิงโครงสร้าง ไม่ใช่สแนปช็อต จงใจไม่ตรึงยอดค่ามือหรือจำนวนวัน
  -- ของพี่บูมไว้ เพราะเขายังลงเป็นหมอเพิ่มทุกสัปดาห์ (7 วันแล้วในเดือน พ.ย. และยังโตได้)
  -- ถ้าตรึงไว้ ด่านจะ FAIL ทุกครั้งที่เขาทำงาน ซึ่งเป็นกับดักเดิมของ net_revenue_2026_07_partial
  --
  -- คนเดียวถูกนับสองบทบาทในวันเดียว — ไม่มีข้อยกเว้น
  -- (8 พ.ย. 2569 เคยชนอยู่วันเดียวทั้งฐาน เจ้าของร้านสั่งเก็บฝั่งหมอที่ได้ 600 ฿
  --  มากกว่าฝั่งรีเซปที่ได้มากสุด 500 ฿ → ลบแถวรีเซปใน migration 20261130110000)
  ('one_role_per_day_violations', 0),
  -- พนักงานทุกคนต้องมีแถวใน staff_pay ไม่งั้นยอดคาดหวังเงินเดือนจะตกหล่นเงียบ ๆ
  ('staff_pay_rows_missing', 0),
  -- เงินเดือนใน v_staff_month ต้องตรงกับการคิดใหม่จาก staff_pay + attendance ดิบ ๆ
  -- (คิดสดด้วยเลขคณิตในด่านนี้ ไม่เรียก staff_daily_rate/staff_net_salary ที่ view ใช้
  --  ไม่งั้นจะเทียบนิพจน์เดียวกันกับตัวเอง = ไม่มีวันจับอะไรได้)
  -- ตรวจทั้ง net_salary และ therapist_days จึงจับ join/group ที่เพี้ยนใน view ได้ด้วย
  ('staff_month_salary_mismatch', 0),
  -- greatest(...,0) ใน v_staff_month ต้องกันเงินเดือนติดลบ — วันนี้ล้มไม่ได้ด้วยข้อมูลจริง
  -- (จำนวนวันในเดือนไม่เกิน 31 ยอดหักจึงน้อยกว่าเงินเดือนเสมอ) เก็บไว้เป็นด่านกันการแก้ view
  -- ในอนาคต: ถ้าใครถอด greatest() ออก ด่านนี้จะ FAIL ทันทีที่ข้อมูลเข้าเงื่อนไข
  ('staff_month_negative_salary', 0),
  ('staff_month_base_out_of_range', 0),
  -- ── ระบบ OT (เริ่ม 1 ธ.ค. 2569 · ดู migration 20261201100000) ──
  -- ใบที่อนุมัติแล้วต้องมีวันเข้างานฝั่งพนักงานรองรับทุกใบ
  -- (ลบแถว attendance ทีหลังไม่ถูกบล็อก เพราะเจ้าของร้านต้องแก้ข้อมูลผิดได้
  --  ด่านนี้คือตัวทำให้ใบที่ลอยโดดโผล่ให้เห็น ไม่ใช่ซ่อนไว้)
  ('ot_approved_without_attendance', 0),
  -- ของเก่าก่อนวันเริ่มระบบต้องไม่มีสักใบ
  -- ⚠️ นี่เป็น "ด่านเฝ้า constraint" ไม่ใช่ด่านตรวจข้อมูล — วันนี้มันเป็น 0 โดยโครงสร้าง
  -- เพราะตารางมี check (work_date >= '2026-12-01') อยู่ · มีไว้เพื่อให้ถ้าวันหนึ่งใครถอด
  -- constraint นั้นออกแล้วมีใบเก่าหลุดเข้ามา จะ FAIL ให้เห็น (แบบเดียวกับ
  -- staff_month_negative_salary ที่เฝ้า greatest(...,0) ใน view)
  ('ot_before_start_date', 0),
  -- amount ใน v_overtime ต้องตรงกับ ชั่วโมง × เรต ที่คิดสดจากตารางดิบ
  -- (คิดด้วยเลขคณิตตรง ๆ ที่นี่ ไม่เรียก ot_amount ที่ view ใช้ ไม่งั้นเทียบกับตัวเอง)
  ('ot_view_amount_mismatch', 0),
  -- ยอด OT ที่ v_staff_month บวกให้ ต้องตรงกับยอดที่นับใหม่จากตารางดิบรายคนรายเดือน
  ('ot_month_in_staff_view_mismatch', 0),
  -- ── คอมเชียร์ขายแพ็กเกจ 3% (ดู migration 20261201120000) ──
  -- ใบเดียวมีคนเชียร์ได้คนเดียว ไม่งั้นคอมถูกจ่ายสองรอบจากใบเดียวกัน
  -- (ด่านเฝ้า constraint member_topups_one_seller เหมือน ot_before_start_date)
  ('topup_seller_both_sides', 0),
  -- ยอด "ที่แต่ละคนเชียร์ขายได้" ใน view ต้องตรงกับ 3% ที่คิดสดจากตารางดิบ
  -- (คิดด้วยเลขคณิตตรง ๆ ที่นี่ ไม่เรียก package_commission ที่ view ใช้)
  -- ⚠️ ตั้งแต่ 1 ธ.ค. 2569 ตัวเลขนี้คือ "ผลงานใครขายได้" ไม่ใช่เงินที่ฝั่งต้อนรับได้รับ
  -- เงินของฝั่งต้อนรับคือส่วนแบ่งกอง (ดู package_pool_* ข้างล่าง)
  ('package_commission_view_mismatch', 0),
  -- ด่านสำคัญสุดของเรื่องนี้: ผลรวมคอมรายคน + ส่วนที่ยังไม่ระบุคนเชียร์
  -- ต้องเท่ากับคอมทั้งก้อนของเดือนเสมอ — จับ "เงินหายระหว่างทาง" ทุกแบบ
  -- (คนขายหล่นจาก join, เดือนเพี้ยน, ใบที่ปิด is_active ไปแล้วถูกนับไม่เท่ากันสองฝั่ง)
  ('package_month_totals_mismatch', 0),
  -- ── กองคอมฝั่งต้อนรับ หารตามวันทำงาน (ดู migration 20261201200000) ──
  -- ฐานของกอง: 3% ของทุกใบที่ไม่ใช่ของหมอล้วน ๆ คิดสดที่นี่ ไม่เรียก
  -- package_topup_is_pooled/package_commission ที่ view ใช้
  ('package_pool_base_mismatch', 0),
  -- หารแล้วต้องไม่มีเงินหาย: ผลรวมส่วนแบ่งของเดือน = กองของเดือนพอดีทุกบาท
  -- (เดือนที่ไม่มีใครเข้าข่ายจะไม่มีแถว ยอดนั้นไปโผล่เป็น pool_undistributed)
  ('package_pool_not_fully_split', 0),
  -- สัดส่วนต้องถูก: ส่วนแบ่งของแต่ละคนต้องห่างจาก กอง × วันตัวเอง ÷ วันรวม ไม่เกิน 1 บาท
  -- (ตรวจ "สัดส่วน" ไม่ใช่ลอกสูตร floor+เศษมาเทียบกับตัวเอง ซึ่งจับอะไรไม่ได้เลย)
  ('package_pool_share_out_of_proportion', 0),
  -- ต้องไม่มีใครที่ไม่เข้าข่ายหลุดเข้ามาแบ่ง และวันที่ใช้หารต้องเป็นวันเข้างานจริง
  ('package_pool_member_not_eligible', 0),
  -- คอมที่ v_staff_month บวกให้แต่ละคน ต้องเท่ากับส่วนแบ่งกองของคนนั้นเดือนนั้น
  -- (ตั้งแต่ 1 ธ.ค. 2569 ไม่ใช่ 3% ของยอดที่ตัวเองขายแล้ว)
  ('package_commission_in_staff_view_mismatch', 0),
  -- ธง "ใบนี้/คนนี้เข้ากองไหม" ที่ view ตอบ ต้องตรงกับกติกาที่เขียนสดที่นี่
  -- (ธงนี้คือเส้นแบ่ง "ผลงาน (เทา)" กับ "เงินที่ได้รับ (เขียว)" บนหน้าคอมแพ็กเกจ
  --  ถ้าธงเพี้ยน หน้าจอจะอ้างว่าหมอได้เงินที่ถูกหารเข้ากองไปแล้ว = นับสองรอบ)
  ('package_pool_flag_mismatch', 0),
  -- เงินที่หน้าจอโชว์เป็น "เงินของหมอนวด" (แถวที่ไม่เข้ากอง) ต้องเท่ากับ
  -- therapist_commission ของเดือนพอดี — ด่านที่จับบั๊กนับสองรอบของ 2 ธ.ค. 2569 ได้
  ('package_therapist_pay_not_conserved', 0),
  -- หมอนวดมีสิทธิ์ได้คอมเชียร์แพ็กเกจตั้งแต่ 1 ธ.ค. 2569 เท่านั้น
  -- (ด่านเฝ้า constraint member_topups_therapist_seller_start — เหมือน ot_before_start_date
  --  วันนี้เป็น 0 โดยโครงสร้าง แต่ถ้าใครถอด constraint แล้วมีใบเก่าถูกระบุเป็นหมอ
  --  คอมที่ไม่มีใครเคยสัญญาไว้จะโผล่ในยอดจ่ายสิ้นเดือน)
  ('topup_therapist_seller_before_start', 0),
  -- ── เครดิตสมาชิกแยกก้อนตามใบเติม (ดู migration 20261103100000) ──
  -- เครดิตที่บิลหักไป ต้องถูกบันทึกว่าหักจากใบไหนครบทุกบาท
  -- ⚠️ นี่คือด่านที่ควรมีตั้งแต่วันแรกของระบบแยกใบแต่ไม่มี: 30 พ.ย. 2569 โค้ดรุ่นก่อน
  -- ระบบแยกใบถูก deploy ทับ production แล้วคีย์บิล 4 ใบ เครดิตลูกค้าไม่ถูกหักเลย
  -- 2,370 ฿ โดยไม่มีอะไรเตือน (ซ่อมแล้ววันเดียวกัน) · คาดหวัง 1 ไม่ใช่ 0 เพราะ
  -- SK-20260710-005 (10 ก.ค. 2569 · 790 ฿) เป็นบิลนำเข้ายุคก่อน ไม่มี customer_id
  -- จึงไม่มีใบเติมให้ผูก — ตัวเลขนี้ขยับขึ้นเมื่อไรคือมีบิลใหม่ที่หักเครดิตลอย
  ('credit_used_without_allocation', 1),
  -- ห้ามหักเกินยอดที่ใบนั้นมี — ใบติดลบ = จ่ายบริการด้วยเครดิตที่ไม่เคยมีอยู่
  ('topup_allocated_over_balance', 0),
  -- ── ค่าธรรมเนียมบัตรเครดิต (7 ธ.ค. 2569) ──
  -- ค่าธรรมเนียมใน view ต้องเท่ากับ % × ยอดรูดบัตรจริงทุกวัน คิดด้วยสูตรเดียวกันซ้ำอีกครั้ง
  -- จากข้อมูลดิบ (บรรทัดรับเงินของบิล + ใบเติมเงินสมาชิก) ถ้าไม่ตรงแปลว่านิยาม view
  -- หลุดจากข้อมูลจริง — เช่น ลืมนับฝั่งเติมเงิน ซึ่งเป็นก้อนใหญ่กว่าฝั่งบิลเกือบเท่าตัว
  ('card_fee_mismatch', 0),
  -- ห้ามมีใครคีย์ค่าธรรมเนียมบัตรเข้าตารางรายจ่ายซ้ำกับที่ระบบคิดเอง ไม่งั้นหักสองรอบ
  -- (ของเดิมไม่ซ้ำ: "ค่าเครื่องรูดบัตร EDC" กับ "ค่าซิมเครื่องรูดบัตร" เป็นค่าอุปกรณ์ คนละก้อน
  --  จึงเจาะจงจับคำว่า "ธรรมเนียม" คู่กับ "บัตร" เท่านั้น)
  ('card_fee_double_recorded', 0),
  ('commission_2026_06',  140415),
  ('expenses_fixed_06',   104648),
  -- Excel เดิมไม่มีงวด "ค่ามือพนักงานนวด 1-10/6/69" 42,935 บาท — เจ้าของร้านยืนยัน
  -- 27/7/2569 ว่าจ่ายจริง ฐานข้อมูลถูก Excel ตกหล่น: variable_06 และกำไร มิ.ย.
  -- จึงต่างจากชีท 42,935 พอดี (125,059 → 167,994 · กำไร 88,991 → 46,056)
  --
  -- 5/8/2569 กระทบยอด มิ.ย. กับสลิปโอนจริงใน Paypers พบรายจ่ายตกหล่นอีก 24,884 บาท
  -- (ค่าทำ content 15,000 · ค่าจ้างทีม Content 5,400 · ค่าทำบัญชี 1,940 · ของใช้ในร้าน 2,484 · สรรพากร 60)
  -- เจ้าของร้านยืนยันทุกรายการแล้ว เพิ่มเข้าฐานข้อมูลด้วย migration
  -- 20260805200000_backfill_june_expenses_from_paypers.sql
  -- ผลกระทบ: variable_06 167,994 → 170,478 · onetime_06 28,320 → 50,720
  --          กำไร มิ.ย. 46,056 → 21,172 · ytd −159,674 → −184,558
  ('expenses_variable_06',170478),
  ('expenses_onetime_06',  50720),
  -- เฟส 2: กำไรสุทธิแบบ Excel (รายได้ที่รับรู้ − รายจ่ายที่จ่ายจริงทั้งหมด)
  --
  -- ⚠️ 7 ธ.ค. 2569 สูตรกำไรเปลี่ยนโดยเจตนา: หักค่าธรรมเนียมบัตรเครดิต 2% เพิ่มเข้าไป
  -- (migration 20261207100000_credit_card_fee.sql) ธนาคารหักเงินก้อนนี้มาตลอดแต่ไม่มีใคร
  -- เคยบันทึก ชีท Excel จึงไม่เคยรู้เรื่องนี้เลย — ค่าคาดหวังสี่ตัวข้างล่างจึงเป็น
  -- "เลขเดิมจาก Excel − ค่าธรรมเนียมบัตรของเดือนนั้น" ไม่ใช่การแก้เลขให้ FAIL กลายเป็น PASS
  -- ตรวจแล้วว่าส่วนต่างเท่ากับค่าธรรมเนียมเป๊ะทุกเดือน ไม่มีอะไรอื่นแฝงมา:
  --   มี.ค. ไม่มียอดรูดบัตรเลย     −107,695 → −107,695 (ไม่เปลี่ยน)
  --   เม.ย. ค่าธรรมเนียม 1,095.20   −70,428 →  −71,524
  --   พ.ค. ค่าธรรมเนียม 1,893.40   −32,154 →  −34,048
  --   มิ.ย. ค่าธรรมเนียม 2,947.67    21,172 →   18,224
  --   ytd ถึง มิ.ย. รวมสามเดือน 5,936.27  −189,106 → −195,042
  ('profit_cash_2026_03', -107695),
  ('profit_cash_2026_04',  -71524),
  -- 5/8/2569 กระทบยอด พ.ค. กับ Paypers พบตกหล่น 4,548 (ค่าซักผ้าลอนดรี้ยู 2,500 · กราฟิก 1,000
  -- · ขนมลูกค้า 850+178 · SUKHUMVIT CITY MALL 20) กำไร พ.ค. −27,606 → −32,154
  -- migration 20260805210000_backfill_may_expenses_from_paypers.sql
  ('profit_cash_2026_05',  -34048),
  ('profit_cash_2026_06',   18224),
  -- เฟส 3: การจับคู่ชื่อโปรโมชั่น — ตรวจเฉพาะข้อมูลถึง 19 ก.ค. ซึ่งเป็นข้อมูลที่ import มา
  -- ถ้าตัวเลขเหล่านี้ตก แปลว่า alias หลุดหรือ promo_key เปลี่ยนพฤติกรรม
  -- Happy Hours เคยรายงานได้แค่ 38 เพราะพนักงานพิมพ์ชื่อไว้ 8 แบบ
  ('promo_happy_hours_uses',     89),
  ('promo_happy_hours_discount', 17960),
  ('promo_1get1_uses',           253),
  ('promo_unmatched_rows',       20),
  -- รอบ 1 หน้าภาพรวม: ยอดสะสมต้นปีถึง มิ.ย. (ก.ค. ยังขยับทุกวัน จึงไม่เอามาตรวจ)
  ('ytd_net_revenue_2026_06',  1124141),
  -- ตามงวดค่ามือ 42,935 + รายจ่ายจาก Paypers ที่ Excel ตกหล่น (มิ.ย. 24,884 · พ.ค. 4,548)
  -- + ค่าธรรมเนียมบัตรเครดิตของ เม.ย.-มิ.ย. 5,936.27 (ดูหมายเหตุกลุ่ม profit_cash ข้างบน)
  -- (ดูหมายเหตุ expenses_variable_06 และ profit_cash_2026_05)
  ('ytd_profit_cash_2026_06',  -195042),
  -- ข้อนี้ไม่ใช่ตัวเลขเงิน แต่เป็นกับดักที่เคยติดมาแล้ว:
  -- `create or replace view` ล้าง reloptions ทิ้ง ทำให้ security_invoker หลุด
  -- view กลับเป็น SECURITY DEFINER แล้วพนักงาน staff ยิง REST API อ่านกำไรทั้งร้านได้
  -- ต้องเป็น 0 เสมอ = ทุก view ใน public บังคับ RLS ตามสิทธิ์ผู้เรียก
  ('views_without_security_invoker', 0),
  -- บิลชุด: ทุกแถวใน bill_id เดียวกันต้องเป็นลูกค้า/วันที่/วิธีจ่ายเดียวกัน
  ('bill_id_inconsistent_bills', 0),
  -- แต้มสะสม: ห้ามมีลูกค้าแต้มติดลบ และคูปองที่ used ต้องมีบิลผูกเสมอ
  ('points_negative_customers', 0),
  ('points_used_coupon_no_sale', 0),
  -- การ์ดคิวที่จ่ายเงินแล้วต้องมีหมอ/เตียงตรงกับบิลเสมอ
  -- (28/7/2569 การกดชำระจากการ์ดไม่ได้เขียนสองช่องนี้กลับ การ์ดเลยค้างแถว "ยังไม่ระบุหมอ"
  --  ทุกวันตั้งแต่เปิดใช้กระดาน โดยไม่มีอะไรจับได้เพราะเงินยังถูก)
  ('paid_queue_missing_therapist_or_bed', 0),
  -- ข้อบนจับได้แค่ "ช่องว่าง" ข้อนี้จับ "ค่าไม่ตรง" ซึ่งเงียบกว่ามาก
  -- (28/7/2569 ชวน 25/7 บิลแก้เป็น 120 นาที การ์ดค้าง 90 · ใบใบ 27/7 บิลห้องสปา 2 การ์ดห้องสปา 3
  --  ทุกห้องมีเตียงชื่อ "เตียง 1" หน้าจอเลยดูเหมือนตรงกัน)
  -- แก้ที่รากแล้วด้วย queueMirrorFromSale() — ที่เดียวที่บอกว่าการ์ดมิเรอร์อะไรจากบิลบ้าง
  ('paid_queue_mismatch_with_sale', 0),

  -- เครดิตสมาชิกห้ามติดลบ (คู่กับ points_negative_customers ที่มีอยู่แล้ว)
  --
  -- แก้ไปแล้ว 1 ราย: สงกรานต์ เคยติดลบ 2,380 เพราะเปลี่ยนชื่อมาจาก "กล้วย" แล้วชีทเติมเงิน
  -- ยังใช้ชื่อเก่า ตอน import เลยแตกเป็นสองระเบียน — รวมแล้ว 28/7/2569 เหลือ 840
  --
  -- แก้ไปแล้วอีก 1 ราย: เดียร์ (0816619535) เคยใช้เครดิต 1,300 จากสองบิลวันที่ 25/6
  -- ทั้งที่ไม่เคยมีใบเติมเงินเลย ที่แท้เป็นคนละคนกับ "เดียร์22" ที่มีแพ็ก แก้แล้ว 2026-08-11
  --
  -- ย้ายมาตรวจจากตาราง sales/member_topups ดิบแทนการอ่าน credit_balance ของ view member_balances
  -- เพราะตั้งแต่ Task 1 เปลี่ยนยอดใช้เครดิตให้จัดสรรแบบ FIFO ยอดคงเหลือใน view จะไม่ติดลบอีกแล้ว
  -- ถ้ายังตรวจจาก credit_balance ข้อนี้จะผ่าน (0) ตลอดไปโดยไม่มีความหมาย ตรวจไม่เจออะไรอีกต่อไป
  -- ข้อนี้เลยนับลูกค้าที่ credit_used รวมมากกว่า credit_added รวมแทน — เงื่อนไขเดิมที่ตั้งใจจับ
  -- แต่วัดจากตารางดิบซึ่งยังเห็นปัญหาได้จริง
  --
  -- ถ้าเลขนี้ขึ้นมากกว่า 0 = มีเคสใหม่ที่เกิดจากแอป ต้องสืบทันที (ของเดิมมาจาก import ทั้งหมด)
  ('member_credit_negative_customers', 0),

  -- แบ่งชำระ (สเปก 2026-07-31): เครดิตห้ามเกินยอดบิล และต้องรู้ว่าตัดของใคร
  -- ด่านคู่นี้จับของจริงได้ทันทีที่ใส่เข้ามา (31/7/2569) — ทั้งคู่เป็นข้อมูล import จาก Excel:
  --   · #34139-949 (23/3 ได๋) net_amount = -100 — "คูปองลด100" บนราคา 0 ยอดบิลติดลบ
  --     (เข้าด่าน exceeds_net เพราะ 0 > -100 · Excel ต้นทางผิดแบบเดียวกัน แก้ข้อมูลจะทำ
  --      net_revenue มี.ค. ไม่ตรง Excel — รอเจ้าของร้านตัดสินว่ายอดจริงคือเท่าไหร่)
  --   · SK-20260710-005 (10/7) บิล Member Credit 790 ไม่ผูกลูกค้า — ตัดเครดิตไม่รู้ของใคร
  --     (bonus_used = 790 เต็มใบด้วย น่าจะช่องชีทเลื่อน — รอเทียบแถว Excel ต้นทาง)
  -- ขึ้นเป็น 2 เมื่อไหร่ = มีเคสใหม่เกิดจากแอป ต้องสืบทันที (โค้ดใหม่มีด่านกันครบแล้ว)
  ('credit_used_exceeds_net', 1),
  ('credit_used_without_customer', 1),

  -- คนหรือเตียงถูกจองซ้อนกันเกิน 20 นาที = เป็นไปไม่ได้จริง มีบิลกรอกผิดแน่นอน
  -- (เผื่อ 20 นาทีไว้ให้คิวต่อกันแบบชนขอบเล็กน้อย ซึ่งเกิดปกติเวลาคีย์เวลาคร่าวๆ)
  --
  -- ด่านคู่นี้จับของจริงได้ทันทีที่ใส่เข้ามา 2 เคส แก้เสร็จแล้ว 29/7/2569 หลังเจ้าของร้านถามพนักงาน:
  --   · 26/7 หมอบีบี — "รุ" ลงเวลาจอง 14:20 แต่นวดจริง 13:20 แก้เวลาการ์ดแล้ว
  --   · 28/7 เตียง 1 ห้องนวดไทย — "จิราพิชญ์" นวดจริงที่เตียง 2 แก้ทั้งการ์ดและบิลแล้ว
  -- ขึ้นเป็น 1 เมื่อไหร่ = มีคนคีย์เวลาหรือเตียงผิด ให้ไล่หาว่าใบไหนแล้วถามพนักงาน
  --
  -- ยกเว้นที่รู้อยู่แล้ว 1 คู่ — เก็บเป็น known exception เหมือน credit_used_exceeds_net/
  -- credit_used_without_customer ด้านบน (ไม่ใช่ศูนย์เพราะมีเคสที่สืบแล้วว่าไม่ใช่บั๊ก):
  --   คู่ 9 สิงหาคม 2569 — เอ็ม เมธี (จองไว้ 13:55 แต่ข้อตรวจนี้ใช้เวลาเริ่ม*จริง* 13:56 จาก
  --   started_at เพราะหมอกดเริ่มช้าไปหนึ่งนาที · เมนู 120 นาที) กับ กอล์ฟฟี่ (เริ่ม 15:00 ·
  --   เมนู 90 นาที) ทั้งคู่บันทึกเก้าอี้ 3
  --
  -- ไม่ใช่การจองซ้อนจริง — ตามกติกาที่ทำหน้าร้านจริง เอ็ม เมธีลุกจากเก้าอี้ 3 ตอน 14:56
  -- (ครึ่งทางของนวดจริงที่เริ่ม 13:56) ไปนอนต่อครึ่งหลังบนเตียงไทย กอล์ฟฟี่เริ่ม 15:00
  -- จึงไม่ได้ชนกับใครเลย พนักงานทำถูกมาตลอด
  -- ระบบตอนนั้นยังไม่มีช่องเก็บห้องที่สอง (bed_id_2 เพิ่งมีใน migration
  -- 20260815100000_two_room_queue.sql) จึงไม่มีทางบันทึกการย้ายห้องครั้งนั้นไว้ได้เลย
  --
  -- การ์ดใบนี้เกิดก่อนคอลัมน์ bed_id_2 จะมีอยู่ และตั้งใจ **ไม่ backfill ประวัติ** — เขียนเตียงไทย
  -- ใบใดใบหนึ่งลงไปตอนนี้เท่ากับกุเรื่องขึ้นมาเองโดยไม่มีใครยืนยันได้ว่าใช่เตียงไหนจริง ๆ
  --
  -- ดังนั้นค่าที่ถูกต้องคือ 1 เสมอ **ถ้าขึ้นมากกว่า 1 = มีคู่ใหม่ที่ต้องสืบทันที** อย่าเข้าใจว่า
  -- แถวนี้ถูกปิดตาไปตลอดกาล — การ์ดที่สร้างจากนี้ไปสามารถระบุ bed_id_2 ได้แล้ว
  -- ("ย้ายห้องกลางคัน" มีทางบันทึกจริงในระบบแล้ว) ข้อยกเว้นนี้จึงไม่ควรโตขึ้นอีก
  ('bed_double_booked', 1),
  ('therapist_double_booked', 1),

  -- บรรทัดชำระ (สเปก 2026-08-01): บรรทัดต้องมีบิลจริง · เกินรับต้องศูนย์เมื่อพัก · วิธีหลักตรงบรรทัด
  ('bill_payments_orphaned', 0),
  ('bill_overpaid', 0),
  ('tracked_bill_method_mismatch', 0),

  -- เดือนที่งวดจ่ายถูกรับรองครบ 4 งวด ยอด "จ่ายจริง" ที่แช่แข็งไว้ต้องนิ่งตลอดกาล
  -- เทียบระดับเดือน ไม่จำลองการจับคู่รายงวดใน SQL (กติกาเดียวกันเขียนสองภาษาจะเพี้ยนจากกัน
  -- — ตัวจริงอยู่ที่ commissionPeriodOfExpense ใน src/lib/payout-periods.ts)
  -- ขึ้นมากกว่า 0 = มีคนแก้รายจ่ายหมวดค่ามือ/เงินเดือนหลังเจ้าของร้านปิดงวดแล้ว ต้องสืบทันที
  ('endorsed_payout_drift', 0),

  -- ที่นั่งในบิล (สเปก 11/12/2569): คนเดียวนวดสองเตียงพร้อมกันไม่ได้ ถ้าลูกค้าคนเดียวกันมีสองแถว
  -- ที่นั่งเดียวกัน เวลาทับกัน แต่หมอคนละคน = คู่/กลุ่มที่ถูกลงชื่อคนเดียว (หัวคนขาด)
  -- ด่านหน้าจอบล็อกไว้แล้วตอนเก็บเงิน ข้อนี้เฝ้าทางที่เล็ดลอด (import/แก้มือ/ด่านเช็คไม่สำเร็จ)
  -- นับตั้งแต่ 12/12/2569 (วันแรกที่ด่านอยู่บน production เต็มวัน) — วันที่ 11/12 เองยังมี 3 คู่
  -- ที่คีย์ก่อนด่านขึ้น (ใบเฟิร์น 10:30 · ดิว 11:00 · ดิว 12:30 — คู่จริงทั้งสามคู่) และเจ้าของร้าน
  -- สั่งไม่ย้อนแก้ข้อมูลเก่า ถ้านับรวมวันนั้น ข้อนี้จะ FAIL ค้างตลอดโดยไม่มีอะไรให้แก้
  ('seat_same_time_two_therapists', 0)
),
-- ใช้ร่วมกับข้อตรวจ bed_double_booked ด้านล่าง: กางการ์ดคิวแต่ละใบเป็น 1-2 ช่วง (ห้อง ·
-- เวลาเริ่ม · นาที) ด้วยกติกาเดียวกับ bedSegments() ในแอป (src/lib/queue.ts) — เวลาเริ่ม =
-- started_at แปลงเป็นเวลาไทยถ้ามี ไม่งั้น start_time ที่จอง · มี bed_id_2 = ครึ่งแรก
-- floor(duration_min/2) นาทีอยู่ bed_id ครึ่งหลังที่เหลืออยู่ bed_id_2 · ไม่มี bed_id_2 =
-- ครองห้องเดียวเต็มโปรแกรม (พฤติกรรมเดิมก่อนมีการย้ายห้อง) · ใบยกเลิก/ถูกปฏิเสธไม่ครองห้องใด ๆ
bed_segments as (
  select
    qe.id as entry_id,
    qe.queue_date,
    seg.room_id,
    seg.seg_start,
    seg.seg_dur
  from public.queue_entries qe
  cross join lateral (
    select qe.bed_id as room_id,
           coalesce((qe.started_at at time zone 'Asia/Bangkok')::time, qe.start_time) as seg_start,
           case when qe.bed_id_2 is null then qe.duration_min
                else floor(qe.duration_min / 2.0)::int end as seg_dur
    where qe.bed_id is not null
    union all
    select qe.bed_id_2,
           coalesce((qe.started_at at time zone 'Asia/Bangkok')::time, qe.start_time)
             + make_interval(mins => floor(qe.duration_min / 2.0)::int),
           qe.duration_min - floor(qe.duration_min / 2.0)::int
    -- ต้องมี bed_id ด้วยไม่ใช่แค่ bed_id_2 — bedSegments() ในแอปขึ้นต้นด้วย
    -- if (!e.bed_id) return [] การ์ดที่ไม่มีห้องแรกไม่ครองห้องอะไรเลยแม้ bed_id_2 จะมีค่า
    -- (ไม่มี state แบบนี้เกิดขึ้นจริงตอนนี้ แต่ต้องกันไว้ไม่ให้ SQL เพี้ยนจากกติกาแอป)
    where qe.bed_id_2 is not null and qe.bed_id is not null
  ) as seg(room_id, seg_start, seg_dur)
  where qe.status not in ('cancelled','rejected')
),
actual(check_name, actual_value) as (
  select 'net_revenue_' || replace(to_char(sale_date,'YYYY-MM'),'-','_'),
         round(sum(net_revenue))
  from public.v_daily_summary
  where sale_date between '2026-03-01' and '2026-06-30'
  group by to_char(sale_date,'YYYY-MM')

  union all
  select 'net_revenue_2026_07_partial', round(sum(net_revenue))
  from public.v_daily_summary
  where sale_date between '2026-07-01' and '2026-07-19'

  union all
  -- ผูกขอบเขตวันเหมือนข้ออื่น: ตัวเลขนี้ตรวจว่า "ข้อมูลที่ import มาถูกต้อง"
  -- ไม่ได้ตรวจยอดเครดิตคงเหลือปัจจุบัน ถ้าไม่ผูกวัน ทุกครั้งที่มีสมาชิกจ่ายด้วยเครดิต
  -- ชุดตรวจจะ FAIL ทั้งที่ไม่มีอะไรผิด แล้วคนจะเลิกเชื่อชุดตรวจ
  select 'member_credit_used', round(sum(credit_used)) from public.sales
  where sale_date <= '2026-07-19'

  union all
  select 'commission_2026_06', round(sum(total_income))
  from public.v_therapist_daily
  where work_date between '2026-06-01' and '2026-06-30'

  union all
  select 'expenses_' || cost_type || '_06', round(sum(amount))
  from public.expenses
  where expense_date between '2026-06-01' and '2026-06-30'
  group by cost_type

  union all
  select 'profit_cash_' || replace(month,'-','_'), round(profit_cash)
  from public.v_monthly_pl where month between '2026-03' and '2026-06'

  union all
  select 'promo_happy_hours_uses', count(*)
  from public.sales s
  join public.promotion_aliases a on a.raw_key = public.promo_key(s.coupon_promo)
  join public.promotions p on p.id = a.promotion_id
  where p.name = 'Happy Hours' and s.sale_date <= '2026-07-19'

  union all
  select 'promo_happy_hours_discount', round(sum(s.discount))
  from public.sales s
  join public.promotion_aliases a on a.raw_key = public.promo_key(s.coupon_promo)
  join public.promotions p on p.id = a.promotion_id
  where p.name = 'Happy Hours' and s.sale_date <= '2026-07-19'

  union all
  select 'promo_1get1_uses', count(*)
  from public.sales s
  join public.promotion_aliases a on a.raw_key = public.promo_key(s.coupon_promo)
  join public.promotions p on p.id = a.promotion_id
  where p.name = '1 แถม 1' and s.sale_date <= '2026-07-19'

  union all
  select 'promo_unmatched_rows', count(*)
  from public.sales s
  where s.coupon_promo is not null and btrim(s.coupon_promo) <> ''
    and s.sale_date <= '2026-07-19'
    and not exists (
      select 1 from public.promotion_aliases a
      where a.raw_key = public.promo_key(s.coupon_promo)
    )

  union all
  select 'ytd_net_revenue_2026_06', round(ytd_net_revenue)
  from public.v_monthly_pl where month = '2026-06'

  union all
  select 'ytd_profit_cash_2026_06', round(ytd_profit_cash)
  from public.v_monthly_pl where month = '2026-06'

  union all
  select 'bill_id_inconsistent_bills', count(*)
  from (
    select bill_id
    from public.sales
    where bill_id is not null
    group by bill_id
    having count(distinct sale_date) > 1
        or count(distinct payment_method) > 1
        or count(distinct coalesce(customer_id::text, customer_name, '')) > 1
  ) bad_bills

  union all
  select 'paid_queue_missing_therapist_or_bed', count(*)
  from public.queue_entries q
  join public.sales s on s.id = q.sale_id
  where q.status = 'paid'
    and ((q.therapist_id is null and s.therapist_id is not null)
      or (q.bed_id is null and s.bed_id is not null))

  union all
  select 'paid_queue_mismatch_with_sale', count(*)
  from public.queue_entries q
  join public.sales s on s.id = q.sale_id
  where q.status = 'paid'
    and (q.service_id   is distinct from s.service_id
      or q.bed_id       is distinct from coalesce(s.bed_id, q.bed_id)
      or q.therapist_id is distinct from coalesce(s.therapist_id, q.therapist_id))

  union all
  select 'member_credit_negative_customers', count(*)::bigint
  from (
    select c.id
    from public.customers c
    where coalesce((select sum(sa.credit_used) from public.sales sa
                     where sa.customer_id = c.id and sa.credit_used > 0), 0)
        > coalesce((select sum(mt.credit_added) from public.member_topups mt
                     where mt.customer_id = c.id), 0)
  ) over_used

  union all
  select 'orphan_credit_used', coalesce(sum(x.orphan), 0)::bigint
  from (
    select greatest(
      coalesce((select sum(sa.credit_used) from public.sales sa
                where sa.customer_id = c.id and sa.credit_used > 0), 0)
      - coalesce((select sum(mt.credit_added) from public.member_topups mt
                  where mt.customer_id = c.id), 0), 0) as orphan
    from public.customers c
  ) x

  union all
  select 'topup_missing_expiry', count(*)::bigint
  from public.member_topups where expiry_date is null

  union all
  select 'credit_used_exceeds_net', count(*)
  from public.sales where credit_used > net_amount

  union all
  select 'credit_used_without_customer', count(*)
  from public.sales where credit_used > 0 and customer_id is null

  union all
  -- เตียงจองซ้อน: ต้องกางการ์ดเป็นช่วง ๆ ก่อนจับคู่ ไม่ใช่เทียบทั้งใบเป็นห้องเดียว
  -- เมนู "นวดคลายเท้า & คอบ่าไหล่" ลูกค้านวดเท้าครึ่งแรกแล้วย้ายเตียงไทยครึ่งหลัง (bed_id_2)
  -- ข้อตรวจเดิมมองเห็นแค่ bed_id ห้องเดียวทั้งใบ จึงฟ้องคู่นี้มาตั้งแต่ 9 ส.ค. 2569 ว่าชนกัน:
  --   เอ็ม เมธี · เริ่ม 13:55 · เมนู 120 นาที · เก้าอี้ 3
  --   กอล์ฟฟี่ · เริ่ม 15:00 · เมนู 90 นาที · เก้าอี้ 3
  -- ทั้งที่พนักงานทำถูก — เอ็ม เมธีย้ายออกจากเก้าอี้ 3 ไปเตียงไทยตั้งแต่กลางโปรแกรม
  -- ระบบเดิมเก็บได้แค่ห้องเดียวต่อการ์ดเท่านั้น จึงไม่มีทางบันทึกการย้ายห้องนี้ไว้ได้ตั้งแต่ต้น
  --
  -- กางแต่ละใบเป็น 1-2 ช่วง (ห้อง · เวลาเริ่ม · นาที) ด้วยกติกาเดียวกับ bedSegments()
  -- ที่แอปใช้จริง (src/lib/queue.ts): เวลาเริ่ม = started_at แปลงเป็นเวลาไทยถ้ามี ไม่งั้น
  -- start_time ที่จอง · มี bed_id_2 = ครึ่งแรก floor(duration_min/2) นาทีอยู่ bed_id
  -- ครึ่งหลังที่เหลืออยู่ bed_id_2 · ไม่มี bed_id_2 = ครองห้องเดียวเต็มโปรแกรม (พฤติกรรมเดิม)
  -- ใบยกเลิก/ถูกปฏิเสธไม่ครองห้องใด ๆ แล้วจับคู่ช่วงที่ bed_id เดียวกันทับกันเกิน 20 นาที
  select 'bed_double_booked', count(*)
  from (
    select distinct sa.entry_id, sb.entry_id
    from bed_segments sa
    join bed_segments sb
      on sb.entry_id > sa.entry_id
     and sb.queue_date = sa.queue_date
     and sb.room_id = sa.room_id
    where least(sa.seg_start + make_interval(mins => sa.seg_dur),
                sb.seg_start + make_interval(mins => sb.seg_dur))
        - greatest(sa.seg_start, sb.seg_start) > interval '20 min'
  ) bad

  union all
  -- ใช้เวลาเริ่มจริงถ้ามี ไม่งั้นเวลาจอง — กติกาเดียวกับ bed_double_booked เพราะหน้างาน
  -- เลื่อนคิวจริงได้ (เคส 16 ส.ค. 2569: จองทับกันแต่เริ่มจริงไม่ทับ)
  --
  -- ค่าคาดหวังเป็น 1 ถาวร — คู่ 26 ก.ค. 2569 หมอโมเม ใบ "ดิว" (จอง 13:10) ถูกกดปุ่มเริ่มผิดใบตอน 15:10
  -- ห่างจากกดเริ่มใบ "Bee" แค่ 7 นาที ตามเวลาจองไม่ทับกันเลย · ห้ามแก้ started_at ย้อนหลัง
  -- เพราะเท่ากับกุข้อมูล · **ถ้าขึ้นมากกว่า 1 = มีคู่ใหม่ที่ต้องสืบทันที**
  select 'therapist_double_booked', count(*)
  from public.queue_entries a
  join public.queue_entries b
    on b.id > a.id and b.queue_date = a.queue_date and b.therapist_id = a.therapist_id
  where a.therapist_id is not null
    and a.status not in ('cancelled','rejected')
    and b.status not in ('cancelled','rejected')
    and least(coalesce((a.started_at at time zone 'Asia/Bangkok')::time, a.start_time) + make_interval(mins => a.duration_min),
              coalesce((b.started_at at time zone 'Asia/Bangkok')::time, b.start_time) + make_interval(mins => b.duration_min))
      - greatest(coalesce((a.started_at at time zone 'Asia/Bangkok')::time, a.start_time),
                 coalesce((b.started_at at time zone 'Asia/Bangkok')::time, b.start_time)) > interval '20 min'

  union all
  select 'points_negative_customers', count(*)
  from public.v_point_balances where balance < 0

  union all
  select 'points_used_coupon_no_sale', count(*)
  from public.point_redemptions
  where status = 'used' and used_sale_id is null

  union all
  select 'endorsed_payout_drift', count(*)
  from (
    -- เฉพาะเดือนที่ครบ 4 งวดและรับรองหมดแล้ว — เดือนที่ยังติ๊กไม่ครบไม่นับ (ตัวเลขยังขยับได้ปกติ)
    select pc.month, sum(pc.recorded_amount) as frozen
    from public.payout_confirmations pc
    group by pc.month
    having count(*) = 4 and count(*) filter (where pc.endorsed_at is not null) = 4
  ) m
  where m.frozen is distinct from (
    select coalesce(sum(e.amount), 0)
    from public.expenses e
    where e.category in ('HR / payroll (ค่ามือหมอ)', 'เงินเดือนพนักงานประจำ')
      -- หน้าต่างเดือน + ผ่อนผัน 3 วัน (ตรง accounting window ที่รายจ่ายเดือนก่อนคีย์ได้ถึงวันที่ 3)
      and e.expense_date >= (m.month || '-01')::date
      and e.expense_date <= (m.month || '-01')::date + interval '1 month' + interval '2 days'
      -- ตัดรายการที่ชื่อประทับเดือนอื่น (เช่น "ค่ามือหมอ21-31/7/69" ที่คีย์ 2/8 เป็นของ ก.ค. ไม่ใช่ ส.ค.)
      and not (
        e.item ~ '/\d{1,2}/'
        and e.item not like '%/' || extract(month from (m.month || '-01')::date)::int || '/%'
      )
  )

  union all
  -- ตรวจ "คุณสมบัติ" ไม่ใช่ "การสะกด": Postgres เก็บ reloptions เป็นข้อความที่คนพิมพ์
  -- `security_invoker = on` กับ `= true` ให้ผลเหมือนกันเป๊ะแต่เก็บคนละข้อความ
  -- ของเดิมเทียบกับ array['security_invoker=true'] ตรง ๆ จึงฟ้อง FAIL ให้ view ที่เขียน on
  -- ทั้งที่ RLS ทำงานถูก (เจอจริง 30 พ.ย. 2569 ตอนรันไฟล์นี้ครบทั้ง 50 ข้อครั้งแรก — ห้า view
  -- ของเฟส 1-3 เขียน on) · ตัวใหม่ยังจับ view ที่ "ไม่มีตัวเลือกนี้" หรือ "ตั้งเป็นเท็จ" ได้เหมือนเดิม
  select 'views_without_security_invoker', count(*)
  from pg_class c
  join pg_namespace nsp on nsp.oid = c.relnamespace
  where nsp.nspname = 'public'
    and c.relkind = 'v'
    and coalesce((
      select lower(split_part(opt, '=', 2))
      from unnest(coalesce(c.reloptions, array[]::text[])) as opt
      where split_part(opt, '=', 1) = 'security_invoker'
      limit 1
    ), 'missing') not in ('true', 'on', '1', 'yes')

  union all
  select 'bill_payments_orphaned', count(*)
  from public.bill_payments p
  where not exists (select 1 from public.sales s where coalesce(s.bill_id, s.id) = p.bill_key)

  union all
  select 'bill_overpaid', count(*)
  from public.v_bill_due where due < -0.005

  union all
  -- ผ่านเมื่อ payment_method ตรงกับ "หนึ่งในบรรทัด" ที่ยอดสูงสุดเท่ากัน ไม่ใช่แค่บรรทัดเดียวที่สุ่มได้
  -- เดิม order by amount desc, created_at asc limit 1 หยิบมาแค่บรรทัดเดียว — บิลชุดที่แบ่งจ่ายเท่ากันเป๊ะ
  -- (created_at เหมือนกันเพราะ insert ทีเดียวเป็นก้อน จึงเรียงลำดับไม่เที่ยง) จะสุ่มได้ผลลัพธ์คนละบรรทัด
  -- แล้ว FAIL ทั้งที่ payment_method ถูกต้องอยู่แล้ว (445/445 ที่แบ่งจ่ายเท่ากันเป๊ะพังแบบสุ่ม)
  select 'tracked_bill_method_mismatch', count(*)
  from (
    select d.bill_key
    from public.v_bill_due d
    join public.sales s on coalesce(s.bill_id, s.id) = d.bill_key
    where d.paid_total > 0
    group by d.bill_key
    having min(s.payment_method) not in (
      select p.method from public.bill_payments p
      where p.bill_key = d.bill_key
        and p.amount = (select max(p2.amount) from public.bill_payments p2 where p2.bill_key = d.bill_key))
  ) bad

  union all
  select 'room_fee_total_mismatch', count(*)
  from (
    select d.sale_date
    from public.v_daily_summary d
    join (
      select sale_date, sum(coalesce(room_fee, 0)) as raw_room_fee
      from public.sales group by sale_date
    ) s on s.sale_date = d.sale_date
    where d.room_fee_total <> s.raw_room_fee
  ) bad

  union all
  select 'one_role_per_day_violations', count(*)
  from public.attendance a
  join public.staff_members sm on sm.id = a.staff_id
  join public.attendance t on t.therapist_id = sm.therapist_id
                          and t.work_date = a.work_date
  where sm.therapist_id is not null

  union all
  select 'staff_pay_rows_missing', count(*)
  from public.staff_members sm
  left join public.staff_pay sp on sp.staff_id = sm.id
  where sp.staff_id is null

  union all
  -- คิดใหม่จากศูนย์: นับวันหมอจาก attendance เอง แล้วคิดเงินเดือนด้วยเลขคณิตตรง ๆ
  -- ห้ามเรียก staff_month_net_salary/staff_daily_rate ตรงนี้ เพราะ view ก็ใช้ตัวเดียวกัน
  -- จะกลายเป็นเทียบนิพจน์เดียวกันกับตัวเองแล้วไม่มีวันจับอะไรได้
  --
  -- เงินเดือนของเดือนนั้นคิดตามวันเริ่มงาน (5 ธ.ค. 2569): เดือนก่อนเริ่มงาน = 0 ·
  -- เดือนแรก = เงินเดือน ÷ 30 × วันนับจากวันเริ่มงานถึงสิ้นเดือน (ไม่เกินเงินเดือนเต็ม)
  select 'staff_month_salary_mismatch', count(*)
  from public.v_staff_month vm
  join public.staff_pay sp on sp.staff_id = vm.staff_id
  join public.staff_members sm on sm.id = vm.staff_id
  left join lateral (
    select count(*)::int as d
    from public.attendance a
    where sm.therapist_id is not null
      and a.therapist_id = sm.therapist_id
      and date_trunc('month', a.work_date)::date = vm.month
  ) t on true
  left join lateral (
    select (vm.month + interval '1 month' - interval '1 day')::date as month_end
  ) me on true
  left join lateral (
    select case
      when sp.base_salary <= 0 then 0
      when sm.started_on is null or sm.started_on <= vm.month then sp.base_salary
      when sm.started_on > me.month_end then 0
      else least(round(sp.base_salary / 30) * (me.month_end - sm.started_on + 1),
                 sp.base_salary)
    end as month_base
  ) mb on true
  -- วันลาที่ไม่ได้ค่าจ้าง: นับใบลาเองจาก shift_plans ไม่เรียกฟังก์ชันของระบบ
  -- เลข 119 (วันทดลองงาน) และ 1 ม.ค. 2570 (วันที่กติกาเริ่มใช้) เขียนตรง ๆ ตามระเบียบ
  -- 'off' คือวันหยุดประจำสัปดาห์ตามปกติ ยังได้ค่าจ้าง จึงไม่นับ
  left join lateral (
    select count(*)::int as d
    from public.shift_plans p
    where p.staff_id = vm.staff_id
      and p.plan in ('leave', 'personal', 'sick', 'holiday_comp')
      and date_trunc('month', p.work_date)::date = vm.month
      and p.work_date >= date '2027-01-01'
      and p.work_date < coalesce(sm.confirmed_on, sm.started_on + 119)
  ) ul on true
  where vm.therapist_days <> t.d
     or vm.month_base_salary <> mb.month_base
     or vm.unpaid_leave_days <> ul.d
     or vm.net_salary <> greatest(
          mb.month_base - round(sp.base_salary / 30) * (t.d + ul.d), 0)

  union all
  -- เงินเดือนของเดือนต้องอยู่ระหว่าง 0 กับเงินเดือนเต็ม เสมอ — จับสูตรหารวันที่เพี้ยน
  -- (เดือน 31 วันเคยทำให้ 400 × 31 = 12,400 เกินเงินเดือนเต็ม ถ้าลืม least)
  select 'staff_month_base_out_of_range', count(*)
  from public.v_staff_month
  where month_base_salary < 0
     or month_base_salary > base_salary

  union all
  select 'staff_month_negative_salary', count(*)
  from public.v_staff_month
  where net_salary < 0

  union all
  select 'ot_approved_without_attendance', count(*)
  from public.overtime_requests o
  where o.status = 'approved'
    and not exists (
      select 1 from public.attendance a
      where a.staff_id = o.staff_id and a.work_date = o.work_date
    )

  union all
  select 'ot_before_start_date', count(*)
  from public.overtime_requests
  where work_date < date '2026-12-01'

  union all
  select 'ot_view_amount_mismatch', count(*)
  from public.v_overtime v
  join public.overtime_requests o on o.id = v.id
  where v.amount <> round(coalesce(o.hours, 0) * coalesce(o.rate_per_hour, 0))

  union all
  -- คิดยอด OT ของเดือนใหม่จากตารางดิบ แล้วเทียบกับที่ view บวกให้
  select 'ot_month_in_staff_view_mismatch', count(*)
  from public.v_staff_month vm
  left join lateral (
    select coalesce(sum(round(coalesce(o.hours, 0) * coalesce(o.rate_per_hour, 0))), 0) as amount,
           count(*) as days
    from public.overtime_requests o
    where o.staff_id = vm.staff_id
      and o.status = 'approved'
      and date_trunc('month', o.work_date)::date = vm.month
  ) raw on true
  where vm.ot_amount <> raw.amount
     or vm.ot_days <> raw.days

  union all
  select 'topup_seller_both_sides', count(*)
  from public.member_topups
  where sold_by_staff_id is not null and sold_by_therapist_id is not null

  union all
  select 'package_commission_view_mismatch', count(*)
  from public.v_package_commission_month v
  left join lateral (
    select coalesce(sum(round(t.cash_received * 0.03)), 0) as commission,
           count(*) as topups
    from public.member_topups t
    where t.is_active
      and date_trunc('month', t.topup_date)::date = v.month
      and ((v.seller_kind = 'reception' and t.sold_by_staff_id = v.seller_id)
        or (v.seller_kind = 'therapist' and t.sold_by_therapist_id = v.seller_id))
  ) raw on true
  where v.commission <> raw.commission
     or v.topups <> raw.topups

  union all
  select 'package_month_totals_mismatch', count(*)
  from (
    select date_trunc('month', t.topup_date)::date as month,
           count(*)                                as topups,
           sum(t.cash_received)                    as sold_amount,
           sum(round(t.cash_received * 0.03))      as pool,
           count(*) filter (
             where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
           )                                       as unassigned_topups,
           coalesce(sum(t.cash_received) filter (
             where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
           ), 0)                                   as unassigned_amount,
           coalesce(sum(round(t.cash_received * 0.03)) filter (
             where t.sold_by_staff_id is null and t.sold_by_therapist_id is null
           ), 0)                                   as unassigned_commission
    from public.member_topups t
    where t.is_active
    group by 1
  ) raw
  join public.v_package_month_totals vt on vt.month = raw.month
  left join lateral (
    select coalesce(sum(c.commission), 0)   as per_person,
           coalesce(sum(c.sold_amount), 0)  as per_person_sold,
           coalesce(sum(c.topups), 0)       as per_person_topups
    from public.v_package_commission_month c
    where c.month = raw.month
  ) pc on true
  -- ตรวจทุกตัวเลขที่หน้าจอแสดง ไม่ใช่แค่ยอดคอม: "ยอดสมาชิกเดือนนี้" (sold_amount)
  -- คือตัวเลขหัวตารางที่เจ้าของร้านดูก่อนเพื่อน ถ้ามันเพี้ยนต้องรู้ด้วย
  where vt.commission_pool <> raw.pool
     or vt.sold_amount <> raw.sold_amount
     or vt.topups <> raw.topups
     or vt.unassigned_topups <> raw.unassigned_topups
     or vt.unassigned_amount <> raw.unassigned_amount
     or vt.unassigned_commission <> raw.unassigned_commission
     -- สมการอนุรักษ์: รายคน + ยังไม่ระบุ = ทั้งก้อน (ทั้งยอดคอม ยอดขาย และจำนวนใบ)
     or vt.commission_pool <> pc.per_person + vt.unassigned_commission
     or vt.sold_amount <> pc.per_person_sold + vt.unassigned_amount
     or vt.topups <> pc.per_person_topups + vt.unassigned_topups
     -- สมการอนุรักษ์ชั้นสอง: กองต้อนรับ + คอมฝั่งหมอ = คอมทั้งก้อน
     -- และ แบ่งแล้ว + ยังไม่มีใครรับ = กองต้อนรับ
     or vt.commission_pool <> vt.reception_pool + vt.therapist_commission
     or vt.reception_pool <> vt.pool_distributed + vt.pool_undistributed
     or vt.pool_undistributed < 0

  union all
  -- ฐานของกอง: 3% ของทุกใบที่ไม่ได้ระบุหมอ หรือระบุหมอที่เป็นพนักงานของร้านด้วย
  -- (เขียนเงื่อนไขเองที่นี่ ไม่เรียก package_topup_is_pooled ที่ view ใช้)
  select 'package_pool_base_mismatch', count(*)
  from public.v_package_reception_pool v
  left join lateral (
    select coalesce(sum(round(t.cash_received * 0.03)), 0) as pool,
           coalesce(sum(t.cash_received), 0)               as sold,
           count(*)                                        as topups
    from public.member_topups t
    where t.is_active
      and date_trunc('month', t.topup_date)::date = v.month
      and (t.sold_by_therapist_id is null
           or exists (select 1 from public.staff_members sm
                      where sm.therapist_id = t.sold_by_therapist_id))
  ) raw on true
  where v.pool <> raw.pool
     or v.sold_amount <> raw.sold
     or v.topups <> raw.topups

  union all
  -- หารแล้วต้องครบกอง: เดือนที่มีคนเข้าข่ายอย่างน้อยหนึ่งคน ผลรวมส่วนแบ่ง = กองพอดี
  select 'package_pool_not_fully_split', count(*)
  from public.v_package_reception_pool p
  join lateral (
    select coalesce(sum(s.share), 0) as distributed, count(*) as members
    from public.v_package_pool_share s
    where s.month = p.month
  ) sh on true
  where sh.members > 0
    and sh.distributed <> p.pool

  union all
  -- สัดส่วนต้องถูก: ห่างจาก กอง × วันตัวเอง ÷ วันรวม ได้ไม่เกิน 1 บาท (เศษปัด)
  -- จับตัวหารผิด (เช่นไปหารด้วยจำนวนคน) และเศษที่ยกให้คนเดียวมากเกินไป
  select 'package_pool_share_out_of_proportion', count(*)
  from public.v_package_pool_share s
  where abs(s.share - s.pool * s.days / s.total_days) >= 1
     or s.share < 0

  union all
  -- ใครร่วมแบ่งได้ และวันที่ใช้หารมาจากไหน — ต้องเป็นวันเข้างานจริงของคนที่เปิดธงไว้
  -- วันเข้างาน = วันที่ลงเป็นพนักงาน + วันที่ลงเป็นหมอ (คนที่ลงได้สองฝั่ง เช่นพี่บูม)
  -- นับแบบไม่ซ้ำวัน · เขียนเงื่อนไขเองที่นี่ ไม่ยืมของ view (5 ธ.ค. 2569)
  select 'package_pool_member_not_eligible', count(*)
  from public.v_package_pool_share s
  join public.staff_members sm on sm.id = s.staff_id
  left join lateral (
    select count(distinct a.work_date)::int as d
    from public.attendance a
    where (a.staff_id = s.staff_id
           or (sm.therapist_id is not null and a.therapist_id = sm.therapist_id))
      and date_trunc('month', a.work_date)::date = s.month
  ) att on true
  where not sm.shares_package_pool
     or s.days <> att.d
     or s.days = 0

  union all
  select 'package_commission_in_staff_view_mismatch', count(*)
  from public.v_staff_month vm
  left join lateral (
    -- จำนวนใบที่ "ตัวเองเชียร์ขายได้" (ผลงาน) ยังนับจากตารางดิบเหมือนเดิม
    select count(*) as topups
    from public.member_topups t
    where t.is_active
      and date_trunc('month', t.topup_date)::date = vm.month
      and (t.sold_by_staff_id = vm.staff_id
        or (vm.therapist_id is not null and t.sold_by_therapist_id = vm.therapist_id))
  ) raw on true
  left join lateral (
    -- เงินที่ได้รับ = ส่วนแบ่งกองของคนนั้นเดือนนั้น (0 ถ้าไม่ได้ร่วมแบ่ง)
    select coalesce(sum(s.share), 0) as share
    from public.v_package_pool_share s
    where s.staff_id = vm.staff_id
      and s.month = vm.month
  ) pool on true
  where vm.package_commission <> pool.share
     or vm.package_topups <> raw.topups

  union all
  -- ธงเข้ากอง: เขียนกติกาเองที่นี่ ไม่เรียก package_topup_is_pooled ที่ view ใช้
  -- (ฝั่งต้อนรับเข้ากองทุกใบ · ฝั่งหมอเข้ากองเมื่อหมอคนนั้นมีแถวใน staff_members)
  select 'package_pool_flag_mismatch',
    (select count(*) from public.v_package_commission_month c
      where coalesce(c.goes_to_pool, false) <> (
        c.seller_kind = 'reception'
        or exists (select 1 from public.staff_members sm where sm.therapist_id = c.seller_id)
      ))
    + (select count(*) from public.v_package_topups t
      where coalesce(t.goes_to_pool, false) <> (
        t.sold_by_therapist_id is null
        or exists (select 1 from public.staff_members sm
                   where sm.therapist_id = t.sold_by_therapist_id)
      ))

  union all
  -- เงินของหมอที่หน้าจอโชว์ (แถวที่ไม่เข้ากอง) = therapist_commission ของเดือน
  select 'package_therapist_pay_not_conserved', count(*)
  from public.v_package_month_totals vt
  left join lateral (
    select coalesce(sum(c.commission), 0) as paid
    from public.v_package_commission_month c
    where c.month = vt.month
      and c.goes_to_pool is not true
  ) tp on true
  where vt.therapist_commission <> tp.paid

  union all
  select 'topup_therapist_seller_before_start', count(*)
  from public.member_topups t
  where t.sold_by_therapist_id is not null
    and t.topup_date < date '2026-12-01'

  union all
  -- เทียบเครดิตที่บิลหัก (sales.credit_used) กับผลรวมที่บันทึกว่าหักจากใบไหน
  select 'credit_used_without_allocation', count(*)
  from public.sales s
  left join lateral (
    select coalesce(sum(a.amount), 0) as allocated
    from public.sale_credit_allocations a
    where a.sale_id = s.id
  ) al on true
  where round(coalesce(s.credit_used, 0), 2) <> round(al.allocated, 2)
    and (coalesce(s.credit_used, 0) > 0 or al.allocated > 0)

  union all
  -- ใบเติมที่ถูกหักเกินยอด (รวมรายการปรับยอดแล้ว) — remaining ติดลบ
  select 'topup_allocated_over_balance', count(*)
  from public.v_topup_balances b
  where b.remaining < 0

  union all
  -- คิดค่าธรรมเนียมใหม่จากข้อมูลดิบแล้วเทียบกับ view วันต่อวัน
  select 'card_fee_mismatch', count(*)
  from (
    select c.fee_date, sum(c.amount) as charged
    from (
      select p.received_date as fee_date, p.amount
      from public.v_bill_payments p
      where p.method = 'บัตรเครดิต'
      union all
      select t.topup_date, t.cash_received
      from public.member_topups t
      where t.payment_method = 'บัตรเครดิต'
    ) c
    group by c.fee_date
  ) raw
  join public.v_card_fee_daily v on v.fee_date = raw.fee_date
  where v.card_charged <> raw.charged
     or v.card_fee <> round(
          raw.charged * coalesce(
            (select case when s.value ~ '^[0-9]+(\.[0-9]+)?$' then s.value::numeric end
               from public.settings s where s.key = 'credit_card_fee_pct'),
            2
          ) / 100, 2)

  union all
  -- ลูกค้าคนเดียวกัน ที่นั่งเดียวกัน เวลาทับ แต่หมอคนละคน (ดูคอมเมนต์ที่ expected)
  select 'seat_same_time_two_therapists', count(*)
  from public.sales a
  join public.sales b
    on b.customer_id = a.customer_id
   and b.sale_date = a.sale_date
   and coalesce(b.guest_seat, 1) = coalesce(a.guest_seat, 1)
   and b.id > a.id
   and b.therapist_id is distinct from a.therapist_id
  join public.services sa on sa.id = a.service_id
  join public.services sb on sb.id = b.service_id
  where a.customer_id is not null
    and a.sale_date >= date '2026-12-12'
    and a.sale_time is not null
    and b.sale_time is not null
    and a.sale_time < b.sale_time + make_interval(mins => coalesce(sb.duration_min, 60))
    and b.sale_time < a.sale_time + make_interval(mins => coalesce(sa.duration_min, 60))

  union all
  -- วิวที่ anon อ่านได้ แต่ไม่ได้ตั้ง security_invoker (จึงรันด้วยสิทธิ์เจ้าของ ข้าม RLS)
  -- ยกเว้นวิวที่ตั้งใจเปิดสาธารณะจริง ๆ และตั้ง security_invoker ไว้แล้ว
  select 'views_readable_by_anon_without_rls', count(*)
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'v'
    and has_table_privilege('anon', c.oid, 'SELECT')
    and coalesce((select option_value from pg_options_to_table(c.reloptions)
                   where option_name = 'security_invoker'), 'off') not in ('true', 'on')
  union all
  -- ช่วงห้ามลงวันหยุดชดเชย ต้องมีอย่างน้อย 2 ช่วง (ปีใหม่ + สงกรานต์) ตามประกาศ
  select 'leave_blackout_rules_missing',
         greatest(0, 2 - (select count(*) from public.leave_blackout_periods where is_active))

  union all
  -- ลาพักร้อนถูกตัดออกทั้งระบบ 28 ธ.ค. 69 — ถ้าค่านี้โผล่กลับมาแปลว่ามีใครเติมกลับ
  select 'vacation_rows_left', count(*)
  from public.shift_plans where plan = 'vacation'
  union all
  select 'blackout_table_readable_by_anon',
         case when has_table_privilege('anon', 'public.leave_blackout_periods', 'SELECT')
              then 1 else 0 end
  union all
  -- รายจ่ายที่คีย์มือแล้วหน้าตาเหมือนค่าธรรมเนียมบัตร = ถูกหักสองรอบ
  select 'card_fee_double_recorded', count(*)
  from public.expenses e
  where (e.item ilike '%ธรรมเนียม%' or coalesce(e.notes, '') ilike '%ธรรมเนียม%')
    and (e.item ilike '%บัตร%' or coalesce(e.notes, '') ilike '%บัตร%'
         or e.item ilike '%เครดิต%' or coalesce(e.notes, '') ilike '%เครดิต%')
)
select
  e.check_name,
  e.expected_value,
  a.actual_value,
  case when a.actual_value = e.expected_value then 'PASS'
       else 'FAIL (ต่าง ' || coalesce((a.actual_value - e.expected_value)::text, 'ไม่มีข้อมูล') || ')'
  end as result
from expected e
left join actual a on a.check_name = e.check_name
order by result desc, e.check_name;
