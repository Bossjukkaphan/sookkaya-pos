import { describe, expect, it } from "vitest"

import {
  parseSellerValue,
  sellerLabel,
  sellerOptions,
  splitSellers,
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
    commission: number
  ): SellerRow => ({
    seller_kind: kind,
    seller_id: id,
    seller_name: name,
    topups: 1,
    sold_amount: commission * 100,
    commission,
  })

  it("แยกสองกลุ่ม เรียงคอมมากก่อน และรวมยอดแต่ละกลุ่ม", () => {
    const out = splitSellers([
      r("reception", "a", "กี้", 150),
      r("therapist", "t1", "หมอเอ", 300),
      r("reception", "b", "บูม", 450),
    ])
    expect(out.reception.map((x) => x.seller_name)).toEqual(["บูม", "กี้"])
    expect(out.therapist.map((x) => x.seller_name)).toEqual(["หมอเอ"])
    expect(out.receptionTotal).toBe(600)
    expect(out.therapistTotal).toBe(300)
  })

  // Supabase ส่ง numeric มาเป็นสตริง — ถ้าบวกตรง ๆ จะได้ "150150"
  it("numeric ที่มาเป็นสตริงต้องบวกเป็นเลข", () => {
    const rows = [
      { ...r("reception", "a", "กี้", 0), commission: "150" as unknown as number },
      { ...r("reception", "b", "บูม", 0), commission: "150" as unknown as number },
    ]
    expect(splitSellers(rows).receptionTotal).toBe(300)
  })

  it("ลิสต์ว่าง = ศูนย์ทั้งคู่", () => {
    expect(splitSellers([])).toEqual({
      reception: [],
      therapist: [],
      receptionTotal: 0,
      therapistTotal: 0,
    })
  })

  it("ฝั่งแปลกหน้าไม่หล่นหายเงียบ ๆ — ไม่เข้าทั้งสองกลุ่มแต่ไม่ทำให้พัง", () => {
    const out = splitSellers([r("weird", "x", "ใครไม่รู้", 99)])
    expect(out.reception).toEqual([])
    expect(out.therapist).toEqual([])
    expect(out.receptionTotal).toBe(0)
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
    expect(out).toEqual([{ kind: "reception", id: "s1", name: "กี้", worked: false }])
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
  it("สองฝั่งที่ถูกต้อง", () => {
    expect(parseSellerValue("reception:s1")).toEqual({ kind: "reception", id: "s1" })
    expect(parseSellerValue("therapist:t1")).toEqual({ kind: "therapist", id: "t1" })
  })

  // ฟอร์มที่ส่งค่าเพี้ยนมาต้องไม่ทำให้การเติมเงินของลูกค้าล้ม — ถือว่า "ไม่ระบุ"
  it("ค่าว่าง/เพี้ยน/ไม่มี id = ไม่ระบุ", () => {
    expect(parseSellerValue("")).toBeNull()
    expect(parseSellerValue(null)).toBeNull()
    expect(parseSellerValue(undefined)).toBeNull()
    expect(parseSellerValue("reception:")).toBeNull()
    expect(parseSellerValue("weird:s1")).toBeNull()
    expect(parseSellerValue("s1")).toBeNull()
  })

  it("id ที่มี ':' ปนมาไม่ถูกตัดทิ้งเงียบ ๆ จนกลายเป็นคนอื่น", () => {
    // split(":") คืนสองตัวแรก — id ที่มี ':' จะได้แค่ส่วนหน้า ซึ่งจะไม่ตรง uuid ไหนเลย
    // และ FK ในฐานข้อมูลจะปฏิเสธ ไม่ใช่ผูกคอมผิดคน
    expect(parseSellerValue("reception:a:b")).toEqual({ kind: "reception", id: "a" })
  })
})
