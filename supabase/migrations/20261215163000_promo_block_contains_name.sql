-- เก็บรูสุดท้ายของด่านเครดิต+โปร: ข้อความที่พนักงานพิมพ์เองและยังไม่ได้จับคู่ใน promotion_aliases
-- ของจริงที่เคยพิมพ์มาแล้ว: '🔥Happy Hour🔥' (6 บิล ก.ค. 2569) และ
-- 'มีเครดิตคงเหลือเดิม 300 และใช้ happy hour' (1 บิล 3 ก.ย. 2569)
-- สองแบบนี้ระบบยังไม่รู้จักว่าเป็นโปรอะไร (หน้าตั้งค่ามีเมนูจับคู่ให้อยู่แล้ว) แต่ด่านเงินไม่ควรรอ
--
-- ใช้ position() ไม่ใช่ like เพราะ raw_key ของโปรบางตัวมี % อยู่จริง ('ลด15%')
-- ถ้าใช้ like มันจะกลายเป็น wildcard แล้วบล็อกมั่วทันทีที่มีใครติดธงให้โปรนั้น
--
-- แลกมาด้วย: ถ้าวันหนึ่งติดธงให้โปรที่ชื่อสั้นหรือกว้าง (เช่น "Member") ข้อความที่มีคำนั้น
-- แทรกอยู่จะโดนบล็อกไปด้วย — ยอมรับได้เพราะทางที่ผิดคือ "ขายไม่ได้จนกว่าจะเลือกอย่างใดอย่างหนึ่ง"
-- ไม่ใช่ "แถมเงินให้ลูกค้าเงียบๆ"
create or replace function public.promo_blocks_member_credit(txt text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  with k as (select public.promo_key(txt) as key)
  select exists (
    select 1
    from public.promotions p, k
    where p.blocks_member_credit
      and k.key <> ''
      and (
        position(public.promo_key(p.name) in k.key) > 0
        or exists (
          select 1
          from public.promotion_aliases a
          where a.promotion_id = p.id
            and position(a.raw_key in k.key) > 0
        )
      )
  )
$$;

comment on function public.promo_blocks_member_credit(text) is
  'ข้อความโปรที่พิมพ์มา ชนกฎห้ามใช้กับเครดิตสมาชิกหรือไม่ — เทียบผ่าน promotions/promotion_aliases (รวมข้อความที่มีชื่อโปรแทรกอยู่) ไม่ใช่ชื่อตรงๆ';
