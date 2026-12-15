-- แก้รูของด่าน "เครดิตสมาชิก + Happy Hour" ที่ตั้งไว้เมื่อเช้าวันเดียวกัน (20261215120000)
--
-- รูที่เจอ (ทดสอบบน production แบบ rollback แล้ว ทั้งสองข้อ):
--  1) ด่านเดิมเทียบ promo_key(coupon_promo) กับคำว่า 'happyhours' ตรงๆ แต่ตัวตนของโปร
--     ในระบบนี้คือ promotion_aliases.raw_key → promotions.id · ตาราง alias จับคู่ทั้ง
--     'happyhour' (เอกพจน์ 14 บิลในอดีต) และ 'happyhours' เข้าโปรตัวเดียวกัน
--     → พิมพ์ "Happy Hour" หรือ "🔥Happy Hour🔥" แล้วตัดเครดิต = หลุดด่าน
--     → เปลี่ยนชื่อโปรในหน้าตั้งค่าเมื่อไหร่ ด่านก็เลิกทำงานเงียบๆ ทั้งร้าน
--  2) CHECK ของเดิมบังคับกับ "ทุกการแก้แถว" รวมแถวเก่า 2 แถวของคุณดิวที่เจ้าของร้านสั่ง
--     ให้ปล่อยไว้ → แค่ผู้จัดการกดแก้ช่องทางชำระของบิลนั้นก็เจอ error ดิบจากฐานข้อมูล
--
-- ทางแก้: ย้ายกติกาไปอยู่กับ "ตัวโปร" (ธงในตาราง promotions) แล้วใช้ทริกเกอร์แทน CHECK
-- เพราะ CHECK มองข้ามตารางอื่นไม่ได้ และแยกไม่ออกว่าแถวนี้ผิดมาก่อนหรือเพิ่งทำผิด

alter table public.promotions
  add column if not exists blocks_member_credit boolean not null default false;

comment on column public.promotions.blocks_member_credit is
  'โปรนี้ใช้ร่วมกับการตัดเครดิตสมาชิกไม่ได้ (เจ้าของร้านสั่ง 15/12/2569 — ปัจจุบันมีแค่ Happy Hours)';

update public.promotions
   set blocks_member_credit = true
 where public.promo_key(name) in ('happyhour', 'happyhours');

-- ตัวตัดสินตัวเดียวของทั้งระบบ: ข้อความที่พนักงานพิมพ์ → โปรจริง → ธง
-- security definer เพราะ promotions/promotion_aliases เปิด RLS อยู่ — ด่านต้องมองเห็นเสมอ
-- ไม่งั้นวันหนึ่งมีสิทธิ์ที่เขียนบิลได้แต่อ่านตารางโปรไม่ได้ ด่านจะเงียบแทนที่จะกัน
create or replace function public.promo_blocks_member_credit(txt text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1
    from public.promotions p
    where p.blocks_member_credit
      and coalesce(txt, '') <> ''
      and (
        public.promo_key(p.name) = public.promo_key(txt)
        or exists (
          select 1
          from public.promotion_aliases a
          where a.promotion_id = p.id
            and a.raw_key = public.promo_key(txt)
        )
      )
  )
$$;

comment on function public.promo_blocks_member_credit(text) is
  'ข้อความโปรที่พิมพ์มา ชนกฎห้ามใช้กับเครดิตสมาชิกหรือไม่ (เทียบผ่าน promotion_aliases ไม่ใช่ชื่อตรงๆ)';

create or replace function public.sales_guard_credit_promo()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if coalesce(new.credit_used, 0) <= 0
     or not public.promo_blocks_member_credit(new.coupon_promo) then
    return new;
  end if;

  -- แถวที่ผิดกฎอยู่ก่อนแล้ว (ก่อนตั้งกฎ 15/12/2569) ยังแก้เรื่องอื่นได้ตามปกติ
  -- ตราบใดที่ไม่เปลี่ยนโปรและไม่เพิ่มเครดิต — ห้ามเฉพาะ "ทำผิดเพิ่ม" เท่านั้น
  if tg_op = 'UPDATE'
     and coalesce(old.credit_used, 0) > 0
     and public.promo_blocks_member_credit(old.coupon_promo)
     and public.promo_key(new.coupon_promo) = public.promo_key(old.coupon_promo)
     and coalesce(new.credit_used, 0) <= coalesce(old.credit_used, 0) then
    return new;
  end if;

  raise exception using
    errcode = '23514',
    message = 'เครดิตสมาชิกใช้ร่วมกับ ' || coalesce(nullif(btrim(new.coupon_promo), ''), 'โปรโมชั่นนี้')
      || ' ไม่ได้ — เลือกอย่างใดอย่างหนึ่ง: ตัดเครดิตในราคาเต็ม หรือ รับเงินสด/โอน/บัตร แล้วใช้ราคาโปรฯ';
end
$$;

drop trigger if exists sales_guard_credit_promo on public.sales;
create trigger sales_guard_credit_promo
  before insert or update on public.sales
  for each row execute function public.sales_guard_credit_promo();

-- CHECK เดิมถูกแทนที่ด้วยทริกเกอร์ข้างบน (กว้างกว่า และไม่ล็อกแถวเก่าจนแก้อะไรไม่ได้)
alter table public.sales drop constraint if exists sales_credit_not_with_happy_hour;
