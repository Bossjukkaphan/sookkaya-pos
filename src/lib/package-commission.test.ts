import { describe, expect, it } from "vitest"

import {
  parseSellerValue,
  sellerLabel,
  sellerOptions,
  setSellerError,
  splitSellers,
  therapistCommissionAllowed,
  THERAPIST_COMMISSION_START,
  poolShareDays,
  poolShareTotal,
  sortPoolShares,
  type PoolShareRow,
  type SellerRow,
} from "./package-commission"

describe("sellerLabel", () => {
  it("สองฝั่งตามที่เจ้าของร้านเรียก", () => {
    expect(sellerLabel("reception")).toBe("หน้าบ้าน")
    expect(sellerLabel("therapist")).toBe("หลังบ้าน")
  })

  // ช่วงที่ DB ใหม่กว่า app ค่าแปลกหน้าต้องไม่ทำให้หัวตารางว่าง
  it("ค่าแปลกหน้าคืนค่าดิบ", () => {
    expect(sellerLabel("weird")).toBe("weird")
    expect(sellerLabel("")).toBe("ไม่ทราบฝั่ง")
  })
})

describe("splitSellers", () => {
  const r = (
    kind: string,
    id: string,
    name: string | null,
    commission: number,
    goesToPool = true
  ): SellerRow => ({
    seller_kind: kind,
    seller_id: id,
    seller_name: name,
    topups: 1,
    sold_amount: commission * 100,
    commission,
    goes_to_pool: goesToPool,
  })

  it("แยกตามธงเข้ากอง เรียงคอมมากก่อน และรวมยอดแต่ละกลุ่ม", () => {
    const out = splitSellers([
      r("reception", "a", "กี้", 150),
      r("therapist", "t1", "หมอเอ", 300, false),
      r("reception", "b", "บูม", 450),
    ])
    expect(out.pooled.map((x) => x.seller_name)).toEqual(["บูม", "กี้"])
    expect(out.therapistPaid.map((x) => x.seller_name)).toEqual(["หมอเอ"])
    expect(out.pooledTotal).toBe(600)
    expect(out.therapistPaidTotal).toBe(300)
  })

  // บั๊กที่เคยเกิด (แก้ 2 ธ.ค. 2569): ใบที่พี่บูมขายได้วันลงเป็นหมอ ฝั่งคนขายเป็น
  // "หมอ" แต่คอมเข้ากองต้อนรับ ถ้าแยกด้วย seller_kind เงินก้อนนี้จะถูกโชว์เป็น
  // "เงินของหมอนวด" ด้วย ทั้งที่ถูกหารเข้ากองไปแล้ว = นับสองรอบบนหน้าจอ
  it("หมอที่เป็นพนักงานของร้าน (ธงเข้ากอง) ไม่ไปอยู่ฝั่งเงินของหมอ", () => {
    const out = splitSellers([r("therapist", "boom", "บูม พาร์ตไทม์", 900, true)])
    expect(out.pooled.map((x) => x.seller_name)).toEqual(["บูม พาร์ตไทม์"])
    expect(out.therapistPaid).toEqual([])
    expect(out.therapistPaidTotal).toBe(0)
  })

  // Supabase ส่ง numeric มาเป็นสตริง — ถ้าบวกตรง ๆ จะได้ "150150"
  it("numeric ที่มาเป็นสตริงต้องบวกเป็นเลข", () => {
    const rows = [
      { ...r("reception", "a", "กี้", 0), commission: "150" as unknown as number },
      { ...r("reception", "b", "บูม", 0), commission: "150" as unknown as number },
    ]
    expect(splitSellers(rows).pooledTotal).toBe(300)
  })

  it("ลิสต์ว่าง = ศูนย์ทั้งคู่", () => {
    expect(splitSellers([])).toEqual({
      pooled: [],
      therapistPaid: [],
      pooledTotal: 0,
      therapistPaidTotal: 0,
    })
  })

  // app ใหม่กว่า DB (ยังไม่มีคอลัมน์ธง) ต้องเทไปทางที่ปลอดภัย: นับเป็นผลงาน
  // ไม่ใช่เงินที่ใครได้รับ — หน้าจอห้ามอ้างเงินที่ไม่มีใครได้
  it("ไม่มีธงเข้ากอง = ถือว่าเข้ากอง ไม่ใช่เงินของหมอ", () => {
    const row = { ...r("therapist", "t9", "หมอใหม่", 99) }
    delete (row as { goes_to_pool?: boolean }).goes_to_pool
    const out = splitSellers([row])
    expect(out.pooled.map((x) => x.seller_name)).toEqual(["หมอใหม่"])
    expect(out.therapistPaid).toEqual([])
  })

  it("ฝั่งแปลกหน้าไม่หล่นหายเงียบ ๆ — ธงเป็นตัวตัดสิน ไม่ใช่ชื่อฝั่ง", () => {
    const out = splitSellers([r("weird", "x", "ใครไม่รู้", 99)])
    expect(out.pooled.map((x) => x.seller_name)).toEqual(["ใครไม่รู้"])
    expect(out.pooledTotal).toBe(99)
    expect(out.therapistPaid).toEqual([])
  })
})

describe("sellerOptions", () => {
  it("คนที่เข้างานวันนั้นขึ้นก่อน และไม่ซ้ำกับลิสต์ท้าย", () => {
    const out = sellerOptions({
      staff: [
        { id: "s1", name: "กี้" },
        { id: "s2", name: "เค้ก" },
      ],
      therapists: [{ id: "t1", name: "หมอเอ" }],
      workedStaffIds: ["s2"],
      workedTherapistIds: ["t1"],
    })
    expect(out.filter((o) => o.worked).map((o) => o.id)).toEqual(["s2", "t1"])
    expect(out.every((o) => o.retired === false)).toBe(true)
    expect(out.map((o) => o.id)).toEqual(["s2", "t1", "s1"])
    expect(out.find((o) => o.id === "t1")?.kind).toBe("therapist")
  })

  it("ไม่มีใครเข้างาน = คืนทุกคนตามลำดับเดิม", () => {
    const out = sellerOptions({
      staff: [{ id: "s1", name: "กี้" }],
      therapists: [],
      workedStaffIds: [],
      workedTherapistIds: [],
    })
    expect(out).toEqual([
      { kind: "reception", id: "s1", name: "กี้", worked: false, retired: false },
    ])
  })

  // ใบเก่าของคนที่ลาออกไปแล้วต้องยังระบุคนเชียร์ได้ — ไม่งั้นเติมย้อนหลังไม่ได้เลย
  // และ "คนที่เคยอยู่" ต้องไปอยู่ท้ายลิสต์พร้อมป้ายบอก ไม่ใช่หายไปเฉย ๆ
  it("คนที่ออกไปแล้วยังอยู่ในลิสต์ แต่อยู่ท้ายสุดและมีป้าย", () => {
    const out = sellerOptions({
      staff: [
        { id: "s1", name: "กี้" },
        { id: "s2", name: "ดา", retired: true },
      ],
      therapists: [
        { id: "t1", name: "หมอเอ", retired: true },
        { id: "t2", name: "หมอบี" },
      ],
      workedStaffIds: ["s2"],
      workedTherapistIds: [],
    })
    // คนที่เข้างานวันนั้นมาก่อนเสมอ แม้ตอนนี้จะออกไปแล้ว
    expect(out.map((o) => o.id)).toEqual(["s2", "s1", "t2", "t1"])
    expect(out.find((o) => o.id === "t1")?.retired).toBe(true)
    expect(out.find((o) => o.id === "s1")?.retired).toBe(false)
  })

  it("ลิสต์ว่างทั้งหมดไม่พัง", () => {
    expect(
      sellerOptions({
        staff: [],
        therapists: [],
        workedStaffIds: ["ไม่มีตัวตน"],
        workedTherapistIds: [],
      })
    ).toEqual([])
  })
})

describe("parseSellerValue", () => {
  const STAFF_ID = "e41fbbc3-4e23-42ba-9617-fdd2a7db0b7b"
  const THERAPIST_ID = "04b172e3-e506-43d4-b56c-a4691795ae8b"

  it("สองฝั่งที่ถูกต้อง", () => {
    expect(parseSellerValue(`reception:${STAFF_ID}`)).toEqual({
      kind: "reception",
      id: STAFF_ID,
    })
    expect(parseSellerValue(`therapist:${THERAPIST_ID}`)).toEqual({
      kind: "therapist",
      id: THERAPIST_ID,
    })
  })

  // ฟอร์มที่ส่งค่าเพี้ยนมาต้องไม่ทำให้การเติมเงินของลูกค้าล้ม — ถือว่า "ไม่ระบุ"
  it("ค่าว่าง/เพี้ยน/ไม่มี id = ไม่ระบุ", () => {
    expect(parseSellerValue("")).toBeNull()
    expect(parseSellerValue(null)).toBeNull()
    expect(parseSellerValue(undefined)).toBeNull()
    expect(parseSellerValue("reception:")).toBeNull()
    expect(parseSellerValue(`weird:${STAFF_ID}`)).toBeNull()
    expect(parseSellerValue(STAFF_ID)).toBeNull()
  })

  // ของเดิมปล่อย id ที่ไม่ใช่ uuid ผ่านไปให้ฐานข้อมูลปฏิเสธ ซึ่งแปลว่า
  // "การเติมเงินของลูกค้าล้มทั้งใบเพราะช่องคอมที่ไม่บังคับ" — ตรงข้ามกับที่ตั้งใจ
  it("id ที่ไม่ใช่ uuid = ไม่ระบุ (ห้ามปล่อยไปให้ insert ล้ม)", () => {
    expect(parseSellerValue("reception:a:b")).toBeNull()
    expect(parseSellerValue("reception:abc")).toBeNull()
    expect(parseSellerValue("therapist:123")).toBeNull()
  })

  it("uuid จริงผ่าน (ตัวพิมพ์ใหญ่ก็ได้)", () => {
    expect(parseSellerValue("therapist:04B172E3-E506-43D4-B56C-A4691795AE8B")).toEqual({
      kind: "therapist",
      id: "04B172E3-E506-43D4-B56C-A4691795AE8B",
    })
  })
})

// ── หมอนวดเริ่มมีสิทธิ์ได้คอม 1 ธ.ค. 2569 (เจ้าของร้านตัดสิน 30 พ.ย. 2569) ──
describe("therapistCommissionAllowed", () => {
  it("วันเริ่มคือ 1 ธ.ค. 2569 และวันนั้นได้เลย", () => {
    expect(THERAPIST_COMMISSION_START).toBe("2026-12-01")
    expect(therapistCommissionAllowed("2026-12-01")).toBe(true)
  })

  // 30 พ.ย. คือวันที่ตัดสินกติกา แต่ใบของวันนั้นยังไม่เข้าเกณฑ์
  it("ใบก่อนวันเริ่มไม่ได้", () => {
    expect(therapistCommissionAllowed("2026-11-30")).toBe(false)
    expect(therapistCommissionAllowed("2026-08-11")).toBe(false)
  })

  it("ไม่มีวัน = ไม่ได้ (ห้ามเดาให้ผ่าน)", () => {
    expect(therapistCommissionAllowed(null)).toBe(false)
    expect(therapistCommissionAllowed(undefined)).toBe(false)
    expect(therapistCommissionAllowed("")).toBe(false)
  })
})

describe("sellerOptions กับวันของใบ", () => {
  const staff = [{ id: "s1", name: "กี้" }]
  const therapists = [{ id: "t1", name: "หมอแพท" }]
  const args = { staff, therapists, workedStaffIds: [], workedTherapistIds: [] }

  it("ใบ พ.ย. ไม่เสนอหมอนวดเลย — ตัวเลือกที่กดแล้วเด้งคือตัวเลือกที่หลอกคนกด", () => {
    const options = sellerOptions({ ...args, topupDate: "2026-11-30" })
    expect(options.map((o) => o.kind)).toEqual(["reception"])
  })

  it("ใบ ธ.ค. เสนอทั้งสองฝั่ง", () => {
    const options = sellerOptions({ ...args, topupDate: "2026-12-01" })
    expect(options.map((o) => o.kind).sort()).toEqual(["reception", "therapist"])
  })

  // หน้าอื่นที่ยังไม่ส่งวันมาต้องไม่เปลี่ยนพฤติกรรมเงียบ ๆ
  it("ไม่ส่งวันมา = เสนอทุกคนตามเดิม", () => {
    expect(sellerOptions(args).map((o) => o.kind).sort()).toEqual([
      "reception",
      "therapist",
    ])
  })
})

describe("setSellerError", () => {
  it("ด่านวันเริ่มของหมอนวด → บอกว่าเริ่มเดือน ธ.ค.", () => {
    const msg = setSellerError(
      "23514",
      'new row violates check constraint "member_topups_therapist_seller_start"'
    )
    expect(msg).toContain("1 ธ.ค. 2569")
  })

  // สอง check คืน 23514 เหมือนกัน แยกด้วยชื่อ constraint ไม่ใช่รหัส
  it("ด่านคนเชียร์ฝั่งเดียว → บอกคนละเรื่องกัน", () => {
    const msg = setSellerError(
      "23514",
      'new row violates check constraint "member_topups_one_seller"'
    )
    expect(msg).toBe("ใบเดียวมีคนเชียร์ได้คนเดียว")
  })

  it("error อื่นคืนข้อความเดิม และข้อความว่างมีข้อความสำรอง", () => {
    expect(setSellerError("42501", "permission denied")).toBe("permission denied")
    expect(setSellerError(undefined, "")).toBe("บันทึกคนเชียร์ขายไม่สำเร็จ")
  })
})

// ── กองคอมฝั่งต้อนรับ หารตามวันทำงาน (1 ธ.ค. 2569) ──
//
// การหารอยู่ใน SQL (v_package_pool_share) เทสต์ตรงนี้คุมเฉพาะสิ่งที่ฝั่งจอทำเอง:
// ลำดับที่โชว์ และการบวกตัวเลข numeric ที่ Supabase ส่งมาเป็นสตริง
describe("ส่วนแบ่งกองคอมต้อนรับ", () => {
  const rows: PoolShareRow[] = [
    { staff_id: "b", name: "บูม", days: 20, share: 1845 },
    { staff_id: "k", name: "กี้", days: 24, share: 2216 },
  ]

  it("เรียงคนที่มาทำงานมากก่อน", () => {
    expect(sortPoolShares(rows).map((r) => r.name)).toEqual(["กี้", "บูม"])
  })

  it("ไม่แก้ลิสต์เดิม", () => {
    const before = rows.map((r) => r.name)
    sortPoolShares(rows)
    expect(rows.map((r) => r.name)).toEqual(before)
  })

  // เศษปัดอาจทำให้คนที่มาน้อยกว่าได้เงินมากกว่า 1 บาท ลำดับต้องยังยึดวัน ไม่ใช่เงิน
  it("วันเท่ากันเรียงตามชื่อ และเรียงตามวันไม่ใช่ตามเงิน", () => {
    const tie: PoolShareRow[] = [
      { staff_id: "1", name: "ขวัญ", days: 10, share: 500 },
      { staff_id: "2", name: "กมล", days: 10, share: 501 },
      { staff_id: "3", name: "จอย", days: 11, share: 499 },
    ]
    expect(sortPoolShares(tie).map((r) => r.name)).toEqual(["จอย", "กมล", "ขวัญ"])
  })

  // numeric ของ Postgres มาเป็นสตริง ถ้าไม่ Number() จะได้การต่อสตริง ("18452216")
  it("บวกยอดและวันจาก numeric ที่มาเป็นสตริงได้", () => {
    const asText = [
      { staff_id: "b", name: "บูม", days: "20", share: "1845" },
      { staff_id: "k", name: "กี้", days: "24", share: "2216" },
    ] as unknown as PoolShareRow[]
    expect(poolShareTotal(asText)).toBe(4061)
    expect(poolShareDays(asText)).toBe(44)
  })

  it("เดือนที่ไม่มีใครร่วมแบ่ง ได้ศูนย์ ไม่ใช่ NaN", () => {
    expect(poolShareTotal([])).toBe(0)
    expect(poolShareDays([])).toBe(0)
    expect(sortPoolShares([])).toEqual([])
  })
})
