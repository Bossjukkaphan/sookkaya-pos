-- สรุปผลเทียบ SOOKKAYA กับ Thaihand ก่อนปิดร้าน ส่งทางแชทส่วนตัวผ่าน OA ร้าน (@sookkaya)
-- งานตรวจประจำคืน (21:30) เขียนผลลง pos_reconcile_reports อย่างเดียว ไม่ได้เป็นคนส่งไลน์
-- pg_cron ยิง route มาอ่านแล้วส่ง — ฝั่งตรวจจึงไม่ต้องถือ token ใดๆ

-- 1) รายชื่อผู้รับ — ส่งได้เฉพาะคนในตารางนี้ที่ is_active = true เท่านั้น
--    จงใจเริ่มที่ false: เพิ่มชื่อแล้วยังไม่ส่ง จนกว่าเจ้าของร้านสั่งเปิดทีละคน
create table public.pos_reconcile_recipients (
  line_user_id text primary key references public.line_accounts(line_user_id) on delete cascade,
  label        text not null,
  is_active    boolean not null default false,
  created_at   timestamptz not null default now()
);
alter table public.pos_reconcile_recipients enable row level security;
revoke all on public.pos_reconcile_recipients from anon, authenticated;
comment on table public.pos_reconcile_recipients is
  'ผู้รับสรุปเทียบสองระบบทางไลน์ส่วนตัว — พนักงานและเจ้าของร้านเท่านั้น ห้ามใส่ลูกค้า';

-- 2) ผลตรวจ วันละหนึ่งแถว
create table public.pos_reconcile_reports (
  report_date   date primary key,
  status        text not null check (status in ('match', 'mismatch', 'failed')),
  service_count int check (service_count >= 0),
  issues        jsonb not null default '[]'::jsonb check (jsonb_typeof(issues) = 'array'),
  created_at    timestamptz not null default now(),
  -- "ตรงกัน" ต้องไม่มีจุดต่าง และ "ไม่ตรง" ต้องบอกได้ว่าตรงไหน
  check (status <> 'match' or (jsonb_array_length(issues) = 0 and service_count is not null)),
  check (status <> 'mismatch' or (jsonb_array_length(issues) > 0 and service_count is not null))
);
alter table public.pos_reconcile_reports enable row level security;
revoke all on public.pos_reconcile_reports from anon, authenticated;
comment on column public.pos_reconcile_reports.issues is
  '[{date, time, customer, amount, topic, sookkaya, thaihand}] — ห้ามใส่เบอร์โทร';

-- 3) ตัวจับเวลา: 21:50 ส่งผลที่มี · 22:10 รอบสุดท้าย ถ้ายังไม่มีผลให้แจ้งว่ายังไม่ได้ตรวจ
select vault.create_secret(
  'https://sookkaya-pos.vercel.app/api/cron/pos-reconcile?source=pg_cron',
  'pos_reconcile_url'
);
select vault.create_secret(
  'https://sookkaya-pos.vercel.app/api/cron/pos-reconcile?source=pg_cron&final=1',
  'pos_reconcile_final_url'
);
select cron.schedule('pos-reconcile-2150-ict', '50 14 * * *',
  $$select public.trigger_cron_route('pos_reconcile_url')$$);
select cron.schedule('pos-reconcile-final-2210-ict', '10 15 * * *',
  $$select public.trigger_cron_route('pos_reconcile_final_url')$$);
