-- วันเข้างานที่ใช้หารกองคอม ต้องนับวันที่ลงเป็นหมอด้วย (เจ้าของร้านสั่ง 5 ธ.ค. 2569)
--
-- บั๊กที่แก้: v_package_pool_share นับวันจาก attendance.staff_id อย่างเดียว
-- (`where a.staff_id is not null`) แต่พนักงานที่ลงได้สองฝั่ง — พี่บูม — วันที่ลงเป็นหมอ
-- จะเก็บแถว attendance ด้วย therapist_id และปล่อย staff_id ว่าง (กติกาวันละหนึ่งบทบาท)
-- วันนั้นจึงหายไปจากตัวหารของกอง ทั้งที่เป็นวันที่เขามาทำงานจริง
--
-- ของจริง ธ.ค. 2569 ตอนเจอ: พี่บูมเข้างาน 4 วัน (2·4 ลงต้อนรับ · 3·5 ลงเป็นหมอ)
-- แต่กองหารด้วย 2 วัน → กี้ 200 ฿ / บูม 100 ฿ ทั้งที่มาทำงานเท่ากัน
-- หลังแก้: วัน 8 → 150 ฿ / 150 ฿ · เงินของพี่บูมเข้ากองต้อนรับเหมือนเดิมทุกใบ
-- (กติกา "ใบนี้เข้ากองไหม" ไม่ได้แตะ ยังอยู่ที่ package_topup_is_pooled ที่เดียว)
--
-- เงื่อนไขที่ใช้นับวันคือตัวเดียวกับ v_staff_month_days (`a.staff_id = sm.id
-- or a.therapist_id = sm.therapist_id`) สองหน้าจอจึงเลิกเถียงกันว่าบูมมากี่วัน ·
-- count(distinct work_date) กัน double นับถ้าวันหนึ่งมีทั้งสองแถว
--
-- ไม่กระทบเงินเดือน: การหักวันที่ไปเป็นหมอออกจากเงินเดือน (staff_net_salary)
-- ยังใช้ therapist_days เหมือนเดิม ตั้งใจให้ต่าง — วันนั้นเขารับเป็นค่ามือแทนเงินเดือน
-- แต่ "มาทำงาน" ก็คือมาทำงาน จึงยังร่วมแบ่งกอง

create or replace view public.v_package_pool_share
with (security_invoker = true) as
with members as (
  select
    date_trunc('month', a.work_date)::date  as month,
    sm.id                                   as staff_id,
    count(distinct a.work_date)::int        as days
  from public.staff_members sm
  join public.attendance a
    on a.staff_id = sm.id
    or (sm.therapist_id is not null and a.therapist_id = sm.therapist_id)
  where sm.shares_package_pool
  group by 1, 2
),
joined as (
  select
    m.month,
    m.staff_id,
    m.days,
    p.pool,
    sum(m.days) over (partition by m.month)                                      as total_days,
    floor(p.pool * m.days / sum(m.days) over (partition by m.month))             as floor_share,
    row_number() over (partition by m.month order by m.days desc, m.staff_id)    as rn
  from members m
  join public.v_package_reception_pool p on p.month = m.month
)
select
  j.month,
  j.staff_id,
  sm.name,
  j.days,
  j.total_days,
  j.pool,
  j.floor_share
    + case
        when j.rn = 1
        then j.pool - sum(j.floor_share) over (partition by j.month)
        else 0
      end                                                                        as share
from joined j
join public.staff_members sm on sm.id = j.staff_id;

comment on view public.v_package_pool_share is
  'ส่วนแบ่งกองคอมแพ็กเกจของแต่ละคนในทีมต้อนรับ — หารตามวันที่มาทำงาน (นับวันที่ลงเป็นหมอด้วย สำหรับคนที่ลงได้สองฝั่ง) เศษไปที่คนที่มามากสุด · ผลรวม = กองพอดี';
