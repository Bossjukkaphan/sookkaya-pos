import { describe, expect, it } from "vitest"

import { RECONCILE_ASPECTS, msgPosReconcile, parseReconcileReport } from "./pos-reconcile"

const issue = {
  date: "2026-12-07",
  time: "18:00",
  customer: "ฮันฮัน",
  amount: 750,
  topic: "ช่องทางชำระเงิน",
  sookkaya: "QR Code",
  thaihand: "บัตรเครดิต",
}
const ALL = RECONCILE_ASPECTS.map((a) => a.key)
const row = (
  status: string,
  issues: unknown,
  service_count: number | null = 23,
  checked: unknown = ALL
) => ({ status, service_count, issues, checked })

describe("parseReconcileReport", () => {
  it("รับผลตรงกันและไม่ตรงกัน", () => {
    expect(parseReconcileReport(row("match", []))?.status).toBe("match")
    expect(parseReconcileReport(row("mismatch", [issue]))?.issues).toHaveLength(1)
  })
  it("ข้อมูลขัดกันหรือไม่ครบ ต้องไม่กลายเป็นตรงกัน", () => {
    expect(parseReconcileReport(row("match", [issue]))).toBeNull()
    expect(parseReconcileReport(row("mismatch", []))).toBeNull()
    expect(parseReconcileReport(row("match", [], null))).toBeNull()
    expect(parseReconcileReport(row("match", null))).toBeNull()
    expect(parseReconcileReport(row("อื่น", []))).toBeNull()
    expect(parseReconcileReport(row("mismatch", [{ ...issue, thaihand: "" }]))).toBeNull()
  })
  it("ตัดฟิลด์แปลกปลอมเช่นเบอร์โทรทิ้ง", () => {
    const r = parseReconcileReport(row("mismatch", [{ ...issue, phone: "0900000000" }]))
    expect(msgPosReconcile("2026-12-07", r)).not.toContain("0900000000")
  })
})

describe("msgPosReconcile", () => {
  it("ตรงกัน = สั้น", () => {
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("match", [])))
    expect(m).toContain("ตรงกันทั้ง 23 รายการ")
  })
  it("ไม่ตรง = บอกสองฝั่งครบ", () => {
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("mismatch", [issue])))
    for (const s of ["วันนี้ 23 รายการ · รบกวนแก้ 1 จุด", "18:00 · ฮันฮัน · 750 บาท", "SOOKKAYA: QR Code", "Thaihand: บัตรเครดิต"])
      expect(m).toContain(s)
  })
  it("จุดค้างเป็นของเมื่อวานทั้งหมด = ยังต้องบอกว่าวันนี้ตรงกัน", () => {
    const m = msgPosReconcile("2026-12-08", parseReconcileReport(row("mismatch", [issue])))
    expect(m).toContain("✅ วันนี้สองระบบตรงกันทั้ง 23 รายการ")
    expect(m).toContain("ค้างจากวันก่อน 1 จุด")
    expect(m).toContain("7 ธ.ค. 2569 18:00")
  })
  it("จุดของวันนี้ขึ้นก่อนจุดของวันก่อน", () => {
    const today = { ...issue, date: "2026-12-08", customer: "วันนี้" }
    const m = msgPosReconcile("2026-12-08", parseReconcileReport(row("mismatch", [issue, today])))
    expect(m.indexOf("วันนี้ ·")).toBeLessThan(m.indexOf("ฮันฮัน"))
    expect(m.indexOf("ค้างจากวันก่อน")).toBeLessThan(m.indexOf("ฮันฮัน"))
  })
  it("ไม่มีผลหรือตรวจล้มเหลว ห้ามบอกว่าตรงกัน", () => {
    for (const r of [null, parseReconcileReport(row("failed", [], null))]) {
      const m = msgPosReconcile("2026-12-07", r)
      expect(m).toContain("ไม่สำเร็จ")
      expect(m).not.toContain("✅")
    }
  })
  it("จุดต่างเยอะยังไม่เกินเพดานของ LINE", () => {
    const long = { ...issue, topic: "ก".repeat(500), customer: "ข".repeat(500) }
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("mismatch", Array(40).fill(long))))
    expect(m).toContain("และอีก 30 จุด")
    expect(m.length).toBeLessThan(5000)
  })
})

describe("ด้านที่ตรวจ — ห้ามให้ 'ไม่ได้ตรวจ' อ่านเป็น 'ตรงกัน'", () => {
  // 24 คืนแรกของระบบ (8-31 ธ.ค. 69) ไม่มีช่องบอกว่าคืนนั้นตรวจด้านไหน
  // พนักงานจึงได้ "✅ สองระบบตรงกัน" ทุกคืนที่ไม่เจอจุดต่าง ทั้งที่ช่องทางชำระเงิน
  // ถูกตรวจจริงแค่ 2 คืน และยอดเครดิตคงเหลือรายคนไม่เคยถูกตรวจเลย
  it("ตรวจครบทุกด้าน = บอกว่าตรงกันได้", () => {
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("match", [])))
    expect(m).toContain("ตรงกันทั้ง 23 รายการ")
    expect(m).not.toContain("ยังไม่ได้ตรวจ")
  })

  it("ตรวจแค่บางด้าน = ต้องบอกชื่อด้านที่ยังไม่ได้ตรวจ", () => {
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("match", [], 23, ["bills"])))
    expect(m).toContain("ยังไม่ได้ตรวจ")
    for (const a of RECONCILE_ASPECTS.filter((x) => x.key !== "bills"))
      expect(m).toContain(a.label)
  })

  it("แถวเก่าที่ไม่มีช่องนี้ = ถือว่ายังไม่ได้ตรวจ ไม่ใช่ตรวจครบ", () => {
    const old = parseReconcileReport({ status: "match", service_count: 23, issues: [] })
    expect(old?.checked).toEqual([])
    expect(msgPosReconcile("2026-12-07", old)).toContain("ยังไม่ได้ตรวจ")
  })

  it("ชื่อด้านที่ไม่รู้จักหรือรูปแบบผิด = ทั้งแถวใช้ไม่ได้ ห้ามเดา", () => {
    expect(parseReconcileReport(row("match", [], 23, ["bills", "ด้านที่ไม่มีจริง"]))).toBeNull()
    expect(parseReconcileReport(row("match", [], 23, "bills"))).toBeNull()
    expect(parseReconcileReport(row("match", [], 23, [1]))).toBeNull()
  })

  it("สองด้านที่เจ้าของร้านสั่งเพิ่ม 31 ธ.ค. 69 ต้องอยู่ในรายการบังคับตรวจ", () => {
    const keys = RECONCILE_ASPECTS.map((a) => a.key)
    expect(keys).toContain("payment")
    expect(keys).toContain("credit")
    expect(keys).toContain("balance")
  })

  it("ไม่ตรงกันก็ยังต้องบอกด้านที่ยังไม่ได้ตรวจ", () => {
    const m = msgPosReconcile("2026-12-07", parseReconcileReport(row("mismatch", [issue], 23, ["bills"])))
    expect(m).toContain("รบกวนแก้ 1 จุด")
    expect(m).toContain("ยังไม่ได้ตรวจ")
  })
})
