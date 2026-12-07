import { describe, expect, it } from "vitest"

import { cardFeeLabel, parseCardFeePct } from "./card-fee"

describe("อัตราค่าธรรมเนียมบัตรเครดิต", () => {
  it("อ่านตัวเลขล้วนและทศนิยมได้", () => {
    expect(parseCardFeePct("2")).toBe(2)
    expect(parseCardFeePct("2.5")).toBe(2.5)
    expect(parseCardFeePct(" 1.75 ")).toBe(1.75)
    expect(parseCardFeePct("0")).toBe(0)
  })

  it("ค่าที่ใช้ไม่ได้ตกไปที่ 2 ไม่ใช่ 0 — 0 แปลว่าไม่มีค่าธรรมเนียมซึ่งโกหกเงียบ", () => {
    for (const bad of ["", "   ", "abc", "2%", "-2", "2,5", "1e2", null, undefined]) {
      expect(parseCardFeePct(bad), `ค่า ${JSON.stringify(bad)}`).toBe(2)
    }
  })

  it("ป้ายบนหน้าจอตัดศูนย์ท้ายทศนิยมออก", () => {
    expect(cardFeeLabel("2")).toBe("2%")
    expect(cardFeeLabel("2.50")).toBe("2.5%")
    expect(cardFeeLabel("1.75")).toBe("1.75%")
    expect(cardFeeLabel("ขยะ")).toBe("2%")
  })
})
