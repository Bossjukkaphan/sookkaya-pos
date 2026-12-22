-- ปิดช่องว่างระหว่างประกาศกับระบบ 2 ข้อ (เจ้าของร้านสั่ง 23 ธ.ค. 69)
--
-- ประกาศกติกาการลาฉบับรวมเขียนไว้สองข้อที่ระบบไม่เคยบังคับเลย
--   1. "ช่วงปีใหม่และสงกรานต์ใช้ไม่ได้ ให้เลื่อนไปวันอื่น"
--   2. "พนักงานต้อนรับต้องเหลืออยู่ร้านอย่างน้อย 1 คน ห้ามหยุดพร้อมกัน ใครแจ้งก่อนได้ก่อน"
-- ยิงทดสอบบน production แล้วบันทึกผ่านทั้งคู่ ประกาศจึงสัญญาสิ่งที่ระบบไม่ได้ทำ

-- ── 1) ช่วงห้ามใช้วันหยุดชดเชย ───────────────────────────────────────────
-- เก็บเป็น เดือน-วัน เพื่อให้วนซ้ำทุกปีเอง ไม่ต้องมาเติมรายปี
-- เจ้าของร้านแก้วันได้เองในตารางนี้ ไม่ต้องแก้โค้ด
create table if not exists public.leave_blackout_periods (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,
  from_md    text not null check (from_md ~ '^\d{2}-\d{2}$'),
  to_md      text not null check (to_md   ~ '^\d{2}-\d{2}$'),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table public.leave_blackout_periods is
  'ช่วงที่ลงวันหยุดชดเชยไม่ได้ เก็บเป็น MM-DD จึงวนซ้ำทุกปี · ช่วงที่คร่อมปีใหม่ให้ to_md น้อยกว่า from_md ได้';

alter table public.leave_blackout_periods enable row level security;

drop policy if exists leave_blackout_read on public.leave_blackout_periods;
create policy leave_blackout_read on public.leave_blackout_periods
  for select to authenticated using (true);

-- แก้ได้เฉพาะเจ้าของร้าน เหมือนนโยบายเงินเดือน
drop policy if exists leave_blackout_write on public.leave_blackout_periods;
create policy leave_blackout_write on public.leave_blackout_periods
  for all to authenticated
  using (public.app_role() = 'admin')
  with check (public.app_role() = 'admin');

revoke all on public.leave_blackout_periods from anon;
grant select on public.leave_blackout_periods to authenticated;
grant all on public.leave_blackout_periods to service_role;

-- ค่าตั้งต้น: วันราชการของปีใหม่กับสงกรานต์ บวกวันประกบที่ร้านแน่น
-- เจ้าของร้านยังไม่ได้ระบุวันที่แน่นอน ชุดนี้คือค่าตั้งต้นที่แก้ได้
insert into public.leave_blackout_periods (label, from_md, to_md)
select * from (values
  ('ช่วงปีใหม่',  '12-30', '01-02'),
  ('ช่วงสงกรานต์','04-13', '04-15')
) v(label, from_md, to_md)
where not exists (select 1 from public.leave_blackout_periods);

-- true เมื่อวันนั้นตกอยู่ในช่วงห้าม — รองรับช่วงที่คร่อมปีใหม่
create or replace function public.is_leave_blackout(p_date date)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.leave_blackout_periods b
    where b.is_active
      and case
            when b.from_md <= b.to_md
              then to_char(p_date, 'MM-DD') between b.from_md and b.to_md
            -- คร่อมปีใหม่: 12-30 ถึง 01-02 คือ ">= 12-30" หรือ "<= 01-02"
            else to_char(p_date, 'MM-DD') >= b.from_md or to_char(p_date, 'MM-DD') <= b.to_md
          end
  );
$$;

create or replace function public.leave_blackout_label(p_date date)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select b.label from public.leave_blackout_periods b
  where b.is_active
    and case
          when b.from_md <= b.to_md
            then to_char(p_date, 'MM-DD') between b.from_md and b.to_md
          else to_char(p_date, 'MM-DD') >= b.from_md or to_char(p_date, 'MM-DD') <= b.to_md
        end
  limit 1;
$$;

revoke all on function public.is_leave_blackout(date) from public, anon;
revoke all on function public.leave_blackout_label(date) from public, anon;
grant execute on function public.is_leave_blackout(date) to authenticated, service_role;
grant execute on function public.leave_blackout_label(date) to authenticated, service_role;

-- ── 2) ต้อนรับต้องเหลืออยู่ร้านอย่างน้อย 1 คน ─────────────────────────────
-- ตำแหน่งที่ต้องมีคนอยู่ร้าน เก็บเป็น setting เผื่อวันหน้าเพิ่มตำแหน่งอื่น
insert into public.settings (key, value)
values ('coverage_required_roles', 'พนักงานต้อนรับ')
on conflict (key) do nothing;

-- โปรเจกต์มีแค่ setting_numeric กับ setting_date ยังไม่มีตัวอ่านค่าข้อความ
create or replace function public.setting_text(p_key text, p_default text)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(nullif(trim((select s.value from public.settings s where s.key = p_key)), ''), p_default);
$$;

revoke all on function public.setting_text(text, text) from public, anon;
grant execute on function public.setting_text(text, text) to authenticated, service_role;

-- นับคนตำแหน่งเดียวกันที่ "ไม่อยู่ร้าน" วันนั้น — นับทุกประเภทรวมหยุดประจำสัปดาห์
-- เพราะประกาศพูดถึงการมีคนอยู่ร้าน ไม่ได้พูดถึงประเภทการลา
create or replace function public.staff_same_role_away_count(
  p_staff_id uuid, p_date date, p_exclude_plan_id uuid
) returns int
language sql
stable
security definer
set search_path to 'public'
as $$
  select count(distinct sp.staff_id)::int
  from public.shift_plans sp
  join public.staff_members other on other.id = sp.staff_id
  join public.staff_members me    on me.id    = p_staff_id
  where sp.work_date = p_date
    and sp.plan is not null
    and sp.staff_id is not null
    and sp.staff_id <> p_staff_id
    and (p_exclude_plan_id is null or sp.id <> p_exclude_plan_id)
    and other.is_active
    and other.role = me.role
    and me.role = any (string_to_array(
          public.setting_text('coverage_required_roles', 'พนักงานต้อนรับ'), ','));
$$;

revoke all on function public.staff_same_role_away_count(uuid, date, uuid) from public, anon;
grant execute on function public.staff_same_role_away_count(uuid, date, uuid) to authenticated, service_role;

-- ── 3) ต่อสองด่านนี้เข้าทริกเกอร์เดิม ────────────────────────────────────
create or replace function public.shift_plans_leave_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_year int;
  v_entitled int;
  v_used int;
  v_month_used int;
  v_month_cap int;
  v_started date;
  v_confirmed date;
  v_probation_until date;
  v_role text;
  v_away int;
  v_blackout text;
begin
  if new.plan not in ('holiday_comp', 'personal', 'vacation') then
    return new;
  end if;

  if new.staff_id is null then
    raise exception 'วันหยุดชดเชย ลากิจ และลาพักร้อน เป็นสิทธิ์ของพนักงานที่รับเป็นเงินเดือน — พี่หมอนวดคิดค่ามือตามคิวที่ทำจริง ถ้าหยุดให้ลง "หยุด" หรือ "ลา" แทน';
  end if;

  v_year := extract(year from new.work_date)::int;
  select sm.started_on, sm.confirmed_on, sm.role
    into v_started, v_confirmed, v_role
    from public.staff_members sm where sm.id = new.staff_id;

  v_probation_until := public.staff_probation_until(v_started, v_confirmed);
  if new.plan in ('holiday_comp', 'personal')
     and v_probation_until is not null
     and new.work_date < v_probation_until then
    raise exception 'ยังอยู่ระหว่างทดลองงานถึง % — วันหยุดชดเชยกับลากิจใช้ได้เมื่อพ้นทดลองงาน (สิทธิ์ยังสะสมไว้ ไม่หาย)',
      to_char(v_probation_until, 'DD/MM/') || (extract(year from v_probation_until)::int + 543)::text;
  end if;

  if new.plan = 'holiday_comp' then
    if extract(isodow from new.work_date) >= 6 then
      raise exception 'วันหยุดชดเชยใช้ได้เฉพาะวันจันทร์–ศุกร์ (เสาร์-อาทิตย์เป็นวันที่ร้านแน่นที่สุด)';
    end if;

    -- ใหม่: ช่วงปีใหม่/สงกรานต์ ตามที่ประกาศเขียนไว้
    if public.is_leave_blackout(new.work_date) then
      v_blackout := public.leave_blackout_label(new.work_date);
      raise exception 'วันที่ % อยู่ใน% — วันหยุดชดเชยใช้ช่วงนี้ไม่ได้ ให้เลื่อนไปวันอื่น (สิทธิ์ไม่หาย)',
        to_char(new.work_date, 'DD/MM'), coalesce(' ' || v_blackout, 'ช่วงที่ร้านแน่น');
    end if;

    v_entitled := public.staff_holiday_comp_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
      raise exception 'ปี % ยังไม่มีสิทธิ์วันหยุดชดเชย (ระเบียบเริ่ม 1 ม.ค. 2570)', v_year + 543;
    end if;

    select count(*) into v_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan = 'holiday_comp'
       and extract(year from sp.work_date) = v_year
       and sp.id <> new.id;

    if v_used >= v_entitled then
      raise exception 'ใช้สิทธิ์วันหยุดชดเชยครบ % วันแล้วในปี %', v_entitled, v_year + 543;
    end if;
  end if;

  if new.plan = 'vacation' then
    v_entitled := public.staff_vacation_entitled(v_started, v_year);
    if coalesce(v_entitled, 0) <= 0 then
      if v_started is null then
        raise exception 'ยังไม่มีสิทธิ์ลาพักร้อน — ยังไม่ได้กรอกวันเริ่มงานของคนนี้ในระบบ';
      end if;
      raise exception 'ยังไม่มีสิทธิ์ลาพักร้อนในปี % — สิทธิ์เกิดเมื่อทำงานครบ 1 ปี', v_year + 543;
    end if;

    select count(*) into v_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan = 'vacation'
       and extract(year from sp.work_date) = v_year
       and sp.id <> new.id;

    if v_used >= v_entitled then
      raise exception 'ใช้สิทธิ์ลาพักร้อนครบ % วันแล้วในปี %', v_entitled, v_year + 543;
    end if;
  end if;

  if new.plan in ('holiday_comp', 'personal') then
    v_month_cap := ceil(public.setting_numeric('selectable_leave_days_per_month', 2))::int;

    select count(*) into v_month_used
      from public.shift_plans sp
     where sp.staff_id = new.staff_id
       and sp.plan in ('holiday_comp', 'personal')
       and date_trunc('month', sp.work_date) = date_trunc('month', new.work_date)
       and sp.id <> new.id;

    if v_month_used >= v_month_cap then
      raise exception 'เดือนนั้นใช้วันหยุดที่เลือกเองครบ % วันแล้ว (นับวันหยุดชดเชยกับลากิจรวมกัน) — เลือกเดือนอื่น', v_month_cap;
    end if;
  end if;

  -- ใหม่: ต้องเหลือคนตำแหน่งนั้นอยู่ร้านอย่างน้อย 1 คน
  -- ด่านนี้อยู่ท้ายสุดตั้งใจ เพื่อให้เหตุผลที่เป็นของตัวพนักงานเอง (ทดลองงาน/สิทธิ์หมด)
  -- ขึ้นก่อน คนกดจะได้รู้ปัญหาของตัวเองก่อนรู้ว่าติดคนอื่น
  v_away := public.staff_same_role_away_count(new.staff_id, new.work_date, new.id);
  if v_away > 0 then
    raise exception 'วันที่ % มี%คนอื่นหยุดอยู่แล้ว ต้องเหลืออยู่ร้านอย่างน้อย 1 คน — ใครแจ้งก่อนได้ก่อน ให้เลือกวันอื่น',
      to_char(new.work_date, 'DD/MM'), coalesce(v_role || ' ', '');
  end if;

  return new;
end;
$function$;
