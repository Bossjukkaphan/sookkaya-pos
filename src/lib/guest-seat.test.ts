import { describe, expect, it } from "vitest"

import {
  MAX_SEAT,
  OWNER_SEAT,
  countHeads,
  headKey,
  normalizeSeat,
  seatLabel,
  seatsForGroup,
  type HeadRow,
} from "./guest-seat"

const sale = (o: Partial<HeadRow> & { id: string }): HeadRow => ({
  customer_id: null,
  guest_seat: null,
  group_id: null,
  bill_id: null,
  ...o,
})

describe("normalizeSeat", () => {
  it("ข้อมูลเก่าที่ไม่มีที่นั่ง = เจ้าของบิล", () => {
    expect(normalizeSeat(null)).toBe(OWNER_SEAT)
    expect(normalizeSeat(undefined)).toBe(OWNER_SEAT)
  })

  it("ค่าขยะหรือต่ำกว่า 1 = เจ้าของบิล ไม่ใช่ error", () => {
    expect(normalizeSeat(0)).toBe(OWNER_SEAT)
    expect(normalizeSeat(-3)).toBe(OWNER_SEAT)
    expect(normalizeSeat("ก")).toBe(OWNER_SEAT)
    expect(normalizeSeat(Number.NaN)).toBe(OWNER_SEAT)
  })

  it("ทศนิยมปัดลง และเกินเพดานถูกตัดที่เพดาน", () => {
    expect(normalizeSeat(2.9)).toBe(2)
    expect(normalizeSeat(999)).toBe(MAX_SEAT)
  })
})

describe("seatLabel", () => {
  it("เจ้าของบิลไม่มีป้าย", () => {
    expect(seatLabel(null)).toBe("")
    expect(seatLabel(1)).toBe("")
  })

  it("คนที่มาด้วยมีเลขที่นั่ง", () => {
    expect(seatLabel(2)).toBe("คนที่ 2")
    expect(seatLabel(4)).toBe("คนที่ 4")
  })
})

describe("headKey / countHeads", () => {
  it("ลูกค้าคนเดิมมาสองรอบในวันเดียว = หัวเดียว", () => {
    const rows = [
      sale({ id: "a", customer_id: "c1" }),
      sale({ id: "b", customer_id: "c1" }),
    ]
    expect(countHeads(rows)).toBe(1)
  })

  it("คู่ที่ลงชื่อคนจ่ายคนเดียวแต่แยกที่นั่ง = สองหัว", () => {
    const rows = [
      sale({ id: "a", customer_id: "c1", group_id: "g1", guest_seat: 1 }),
      sale({ id: "b", customer_id: "c1", group_id: "g1", guest_seat: 2 }),
    ]
    expect(countHeads(rows)).toBe(2)
  })

  it("บ้านเดียวจองสี่คนในนามคนโทรจอง = สี่หัว แต่ลูกค้าในระบบคนเดียว", () => {
    const rows = [1, 2, 3, 4].map((seat) =>
      sale({ id: `s${seat}`, customer_id: "c1", group_id: "g1", guest_seat: seat })
    )
    expect(countHeads(rows)).toBe(4)
    expect(new Set(rows.map((r) => r.customer_id)).size).toBe(1)
  })

  it("คนจ่ายคนเดิมพาเพื่อนคนละคนมาเช้า-เย็น = สองหัวของคนที่มาด้วย ไม่ยุบรวม", () => {
    const rows = [
      sale({ id: "a", customer_id: "c1", group_id: "g-เช้า", guest_seat: 1 }),
      sale({ id: "b", customer_id: "c1", group_id: "g-เช้า", guest_seat: 2 }),
      sale({ id: "c", customer_id: "c1", group_id: "g-เย็น", guest_seat: 1 }),
      sale({ id: "d", customer_id: "c1", group_id: "g-เย็น", guest_seat: 2 }),
    ]
    // คนจ่าย 1 หัว + เพื่อนเช้า 1 + เพื่อนเย็น 1 = 3
    expect(countHeads(rows)).toBe(3)
  })

  it("คนเดิมทำสองคอร์สในบิลชุด (ที่นั่งเดิม) = หัวเดียว", () => {
    const rows = [
      sale({ id: "a", customer_id: "c1", bill_id: "b1", guest_seat: 1 }),
      sale({ id: "b", customer_id: "c1", bill_id: "b1", guest_seat: 1 }),
    ]
    expect(countHeads(rows)).toBe(1)
  })

  it("ลูกค้าเดินเข้าไม่ผูกระเบียน = นับหัวต่อแถว ไม่ยุบเป็นคนเดียว", () => {
    const rows = [sale({ id: "a" }), sale({ id: "b" })]
    expect(countHeads(rows)).toBe(2)
  })

  it("ข้อมูลเก่าที่ไม่มีที่นั่งเลย = นับเท่าลูกค้าไม่ซ้ำเหมือนเดิม (ไม่ทำตัวเลขย้อนหลังเพี้ยน)", () => {
    const rows = [
      sale({ id: "a", customer_id: "c1" }),
      sale({ id: "b", customer_id: "c1" }),
      sale({ id: "c", customer_id: "c2" }),
    ]
    expect(countHeads(rows)).toBe(2)
  })

  it("กุญแจของเจ้าของบิลกับคนที่มาด้วยไม่ชนกันเอง", () => {
    expect(headKey(sale({ id: "a", customer_id: "c1", guest_seat: 1 }))).not.toBe(
      headKey(sale({ id: "a", customer_id: "c1", guest_seat: 2 }))
    )
  })
})

describe("seatsForGroup", () => {
  it("กลุ่มคนละคนมาพร้อมกัน = ที่นั่งไล่ขึ้น", () => {
    expect(seatsForGroup([{}, {}, {}])).toEqual([1, 2, 3])
  })

  it("รายการต่อเวลา = คนเดิม ที่นั่งเดิม", () => {
    expect(
      seatsForGroup([{}, { sequential: true }, {}, { sequential: true }])
    ).toEqual([1, 1, 2, 2])
  })

  it("ติ๊กต่อเวลาที่คนแรกไม่มีความหมาย — ยังเป็นเจ้าของบิล", () => {
    expect(seatsForGroup([{ sequential: true }, {}])).toEqual([1, 2])
  })

  it("กลุ่มใหญ่เกินเพดานถูกตัดที่เพดาน ไม่พังทั้งกลุ่ม", () => {
    const seats = seatsForGroup(Array.from({ length: MAX_SEAT + 3 }, () => ({})))
    expect(seats[seats.length - 1]).toBe(MAX_SEAT)
  })
})
