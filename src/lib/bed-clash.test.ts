import { describe, expect, it } from "vitest"

import {
  clashLabel,
  firstBedClash,
  firstClash,
  firstSeatClash,
  suggestSeat,
  seatClashMessage,
  type ClashRow,
  type SeatClashRow,
} from "./bed-clash"

const row = (o: Partial<ClashRow> & { id: string }): ClashRow => ({
  customer_name: null,
  service_name: "นวดไทย",
  duration_min: 60,
  start_time: "10:00:00",
  started_at: null,
  ...o,
})

describe("firstClash", () => {
  it("ไม่มีใครใช้ช่วงเวลานี้ → null", () => {
    const rows = [row({ id: "a", start_time: "10:00:00", duration_min: 60 })]
    expect(firstClash(rows, 11 * 60, 60, [])).toBeNull()
  })

  it("เวลาทับกัน → คืนแถวที่ชน", () => {
    const rows = [row({ id: "a", start_time: "10:00:00", duration_min: 60 })]
    expect(firstClash(rows, 10 * 60 + 30, 60, [])?.id).toBe("a")
  })

  it("ชนขอบพอดี (จบ 11:00 เริ่ม 11:00) ไม่นับชน — กติกาเดียวกับบอร์ดคิว", () => {
    const rows = [row({ id: "a", start_time: "10:00:00", duration_min: 60 })]
    expect(firstClash(rows, 11 * 60, 60, [])).toBeNull()
  })

  it("ใบที่ยกเว้น (ใบตัวเอง) ไม่นับ", () => {
    const rows = [row({ id: "a", start_time: "10:00:00", duration_min: 60 })]
    expect(firstClash(rows, 10 * 60, 60, ["a"])).toBeNull()
  })

  it("เริ่มนวดจริงแล้ว → ยึดเวลาเริ่มจริง ไม่ใช่เวลาจอง (มาสายเตียงติดนานขึ้น)", () => {
    // จอง 10:00 แต่เริ่มจริง 11:00 → ครองเตียงถึง 12:00
    const rows = [
      row({
        id: "a",
        start_time: "10:00:00",
        duration_min: 60,
        started_at: "2026-08-09T04:00:00+00:00", // 11:00 เวลาไทย
      }),
    ]
    expect(firstClash(rows, 10 * 60, 30, [])).toBeNull()
    expect(firstClash(rows, 11 * 60 + 30, 30, [])?.id).toBe("a")
  })

  it("ชนหลายใบ → คืนใบแรกที่เจอ", () => {
    const rows = [
      row({ id: "a", start_time: "09:00:00", duration_min: 30 }),
      row({ id: "b", start_time: "10:00:00", duration_min: 60 }),
      row({ id: "c", start_time: "10:30:00", duration_min: 60 }),
    ]
    expect(firstClash(rows, 10 * 60 + 15, 30, [])?.id).toBe("b")
  })
})

describe("clashLabel", () => {
  it("บอกช่วงเวลาและชื่อลูกค้าที่ครองอยู่", () => {
    expect(
      clashLabel(row({ id: "a", start_time: "13:55:00", duration_min: 120, customer_name: "เอ็ม" }))
    ).toBe("13:55–15:55 (คิวคุณเอ็ม)")
  })

  it("ไม่มีชื่อลูกค้า → ใช้ชื่อเมนูแทน", () => {
    expect(clashLabel(row({ id: "a", start_time: "10:00:00", service_name: "นวดเท้า" }))).toBe(
      "10:00–11:00 (คิวนวดเท้า)"
    )
  })

  it("เริ่มนวดจริงช้ากว่าจอง → ป้ายบอกช่วงที่ครองเตียงจริง", () => {
    expect(
      clashLabel(
        row({
          id: "a",
          start_time: "10:00:00",
          duration_min: 60,
          started_at: "2026-08-09T04:00:00+00:00",
          customer_name: "ก้อย",
        })
      )
    ).toBe("11:00–12:00 (คิวคุณก้อย)")
  })
})

describe("firstBedClash — เข้าใจการ์ดที่ย้ายห้องกลางคัน", () => {
  // เคสจริง 9 ส.ค. 2026 ที่ reconciliation ฟ้องมาสองวัน:
  // เอ็ม เมธี เมนู 120 นาที เริ่ม 13:55 บนเก้าอี้ 3 แล้วย้ายเตียงไทยตอน 14:55
  // กอล์ฟฟี่ เมนู 90 นาที เริ่ม 15:00 บนเก้าอี้ 3 — ไม่ได้ชนเลย พนักงานทำถูกมาตลอด
  const emm = {
    id: "emm", customer_name: "เอ็ม เมธี", service_name: "นวดคลายเท้า & คอบ่าไหล่ 120 นาที",
    duration_min: 120, start_time: "13:55", started_at: null,
    bed_id: "chair3", bed_id_2: "thai2",
  }

  it("การ์ดที่ย้ายห้องแล้ว — ห้องแรกว่างตั้งแต่ครึ่งทาง คิวถัดไปจองได้", () => {
    // กอล์ฟฟี่ 15:00 (900) 90 นาที บนเก้าอี้ 3 — เอ็มออกจากเก้าอี้ตอน 14:55 (895)
    expect(firstBedClash([emm], "chair3", 900, 90, [])).toBeNull()
  })

  it("การ์ดเดียวกันแต่ไม่ได้ระบุห้องที่สอง — ยังชนเหมือนเดิม (พฤติกรรมเดิมไม่เปลี่ยน)", () => {
    const oneRoom = { ...emm, bed_id_2: null }
    expect(firstBedClash([oneRoom], "chair3", 900, 90, [])?.id).toBe("emm")
  })

  it("ครึ่งหลังของการ์ดชนกับคิวใหม่บนเตียงไทย — ต้องจับได้", () => {
    // เอ็มอยู่เตียงไทย 14:55–15:55 (895–955) · คิวใหม่ 15:30 (930) 60 นาที
    expect(firstBedClash([emm], "thai2", 930, 60, [])?.id).toBe("emm")
  })

  it("ห้องที่ไม่เกี่ยวกับการ์ดนี้เลย — ไม่ชน", () => {
    expect(firstBedClash([emm], "thai5", 900, 60, [])).toBeNull()
  })

  it("ชนขอบพอดีไม่นับชน — เหมือนกติกาเดิม", () => {
    // ครึ่งแรกของเอ็มจบ 14:55 (895) คิวใหม่เริ่ม 14:55 พอดี
    expect(firstBedClash([emm], "chair3", 895, 60, [])).toBeNull()
  })

  it("ใบที่อยู่ใน excludeIds ไม่นับ — ใช้ตอนแก้การ์ดของตัวเอง", () => {
    expect(firstBedClash([emm], "thai2", 930, 60, ["emm"])).toBeNull()
  })
})

const card = (o: Partial<SeatClashRow> & { id: string }): SeatClashRow => ({
  therapist_id: "t1",
  start_time: "10:00:00",
  duration_min: 60,
  started_at: null,
  guest_seat: null,
  customer_name: null,
  service_name: "นวดไทย 60 นาที",
  ...o,
})

describe("firstSeatClash", () => {
  it("ที่นั่งเดียวกัน เวลาทับ หมอคนละคน = ลงผิด", () => {
    const rows = [card({ id: "a", therapist_id: "t1", start_time: "10:00:00" })]
    expect(
      firstSeatClash(rows, {
        therapistId: "t2",
        startMin: 10 * 60 + 15,
        durationMin: 90,
        seat: 1,
      })?.id
    ).toBe("a")
  })

  it("คนละที่นั่ง (คนที่มาด้วย) = ผ่าน", () => {
    const rows = [card({ id: "a", therapist_id: "t1", guest_seat: 1 })]
    expect(
      firstSeatClash(rows, {
        therapistId: "t2",
        startMin: 10 * 60,
        durationMin: 60,
        seat: 2,
      })
    ).toBeNull()
  })

  it("หมอคนเดียวกัน = ไม่ใช่เรื่องที่นั่ง (ปล่อยให้ด่านเตียงจัดการ)", () => {
    const rows = [card({ id: "a", therapist_id: "t1" })]
    expect(
      firstSeatClash(rows, {
        therapistId: "t1",
        startMin: 10 * 60,
        durationMin: 60,
        seat: 1,
      })
    ).toBeNull()
  })

  it("เวลาไม่ทับกัน (ต่อคอร์ส) = ผ่าน", () => {
    const rows = [card({ id: "a", start_time: "10:00:00", duration_min: 60 })]
    expect(
      firstSeatClash(rows, {
        therapistId: "t2",
        startMin: 11 * 60,
        durationMin: 60,
        seat: 1,
      })
    ).toBeNull()
  })

  it("ใบตัวเอง (ตอนแก้บิล) ไม่นับว่าชนตัวเอง", () => {
    const rows = [card({ id: "a", therapist_id: "t1" })]
    expect(
      firstSeatClash(
        rows,
        { therapistId: "t2", startMin: 10 * 60, durationMin: 60, seat: 1 },
        ["a"]
      )
    ).toBeNull()
  })

  it("ยังไม่เลือกหมอ = ตัดสินไม่ได้ ไม่บล็อกเงิน", () => {
    const rows = [card({ id: "a", therapist_id: "t1" })]
    expect(
      firstSeatClash(rows, {
        therapistId: null,
        startMin: 10 * 60,
        durationMin: 60,
        seat: 1,
      })
    ).toBeNull()
  })

  it("ใบที่เริ่มนวดจริงช้า ยึดเวลาเริ่มจริง", () => {
    const rows = [
      card({
        id: "a",
        therapist_id: "t1",
        start_time: "10:00:00",
        duration_min: 60,
        started_at: "2026-12-11T04:00:00.000Z", // 11:00 เวลาไทย
      }),
    ]
    // 10:00–11:00 ตามจองไม่ทับ แต่เริ่มจริง 11:00–12:00 ทับ
    expect(
      firstSeatClash(rows, {
        therapistId: "t2",
        startMin: 11 * 60 + 30,
        durationMin: 60,
        seat: 1,
      })?.id
    ).toBe("a")
  })
})

describe("seatClashMessage", () => {
  it("บอกช่วงเวลาที่ชนและทางออกทั้งสองทาง", () => {
    const msg = seatClashMessage(
      card({ id: "a", start_time: "10:15:00", duration_min: 90 })
    )
    expect(msg).toContain("10:15–11:45")
    expect(msg).toContain("คนที่มาด้วย")
    // ต้องชี้ชื่อช่องจริงบนจอ ไม่งั้นพนักงานหาไม่เจอว่าต้องกดที่ไหน
    expect(msg).toContain("ใครมานวด")
    expect(msg).toContain("แก้เวลา")
  })
})

describe("suggestSeat — การ์ดที่ไม่มีที่นั่งติดมา (จองไลน์/คีย์ทีละใบ)", () => {
  it("ไม่มีการ์ดอื่นของลูกค้าคนนี้ → เจ้าของบิล (1)", () => {
    expect(suggestSeat([], { therapistId: "th1", startMin: 600, durationMin: 60 })).toBe(1)
  })

  it("มีการ์ดของคนเดียวกันเวลาทับ หมอคนอื่น ที่นั่ง 1 → เสนอที่นั่ง 2", () => {
    const rows = [card({ id: "a", therapist_id: "th-อื่น", start_time: "10:00", duration_min: 60, guest_seat: 1 })]
    expect(suggestSeat(rows, { therapistId: "th1", startMin: 600, durationMin: 60 })).toBe(2)
  })

  it("จองไลน์ 3 คนพร้อมกัน ใบที่สาม → เสนอที่นั่ง 3", () => {
    const rows = [
      card({ id: "a", therapist_id: "th-a", start_time: "10:00", duration_min: 60, guest_seat: 1 }),
      card({ id: "b", therapist_id: "th-b", start_time: "10:00", duration_min: 60, guest_seat: 2 }),
    ]
    expect(suggestSeat(rows, { therapistId: "th-c", startMin: 600, durationMin: 60 })).toBe(3)
  })

  it("การ์ดเดิมของตัวเอง (excludeIds) ไม่ทำให้ขยับที่นั่ง", () => {
    const rows = [card({ id: "self", therapist_id: "th-อื่น", start_time: "10:00", duration_min: 60, guest_seat: 1 })]
    expect(suggestSeat(rows, { therapistId: "th1", startMin: 600, durationMin: 60 }, ["self"])).toBe(1)
  })

  it("คนเดิมต่อคอร์สคนละเวลา → ยังเป็นเจ้าของบิล ไม่กลายเป็นคนใหม่", () => {
    const rows = [card({ id: "a", therapist_id: "th-อื่น", start_time: "08:00", duration_min: 60, guest_seat: 1 })]
    expect(suggestSeat(rows, { therapistId: "th1", startMin: 600, durationMin: 60 })).toBe(1)
  })

  it("ยังไม่ระบุหมอ → เจ้าของบิล (ยังตัดสินไม่ได้ว่าชนใคร)", () => {
    const rows = [card({ id: "a", therapist_id: "th-อื่น", start_time: "10:00", duration_min: 60, guest_seat: 1 })]
    expect(suggestSeat(rows, { therapistId: null, startMin: 600, durationMin: 60 })).toBe(1)
  })
})
