import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

/**
 * แถบเมนูล่างบนมือถือห้ามลอยค้างกลางจอ — ด่านเฝ้ากติกาสามข้อ
 *
 * อาการนี้กลับมาแล้วสองรอบ ทุกรอบคือ "แถบที่ควรติดขอบล่าง ไปโผล่กลางจอ"
 * แต่คนละสาเหตุ จึงต้องมีครบทั้งสามอย่าง ถอดอันใดอันหนึ่งออกอาการจะกลับมา:
 *
 *   1. fixed bottom-0 — 5 ก.ย. 2569: เคยใช้ sticky แล้วบน iOS ตอนไถแรงๆ
 *      (momentum scroll) แถบหลุดไปค้างกลางจอแล้วเด้งกลับ
 *   2. transform-gpu — 6 ธ.ค. 2569: บอร์ดคิวความสูงขยับเองทุกนาที (เส้นเวลา
 *      ปัจจุบัน + realtime) ระหว่างที่ไถอยู่ แถบถูกวาดค้างที่ตำแหน่งเก่า
 *      ถ้าดันขึ้นเลเยอร์ของตัวเอง compositor จะขยับตามจอทุกเฟรม
 *   3. overscroll-behavior-y: none — 6 ธ.ค. 2569: ตอนหน้าเด้งเลยขอบล่าง
 *      (rubber-band) iOS เลื่อน layout viewport ทั้งก้อน แถบ fixed จึงถูกลาก
 *      ขึ้นมาพร้อมเนื้อหา เหลือพื้นที่ว่างใต้แถบ
 *
 * ด่านนี้ตรวจแค่ว่า "กติกายังอยู่ในโค้ด" ไม่ได้พิสูจน์ว่าบน iPhone หายจริง
 * ของจริงต้องให้เจ้าของร้านเปิดบอร์ดคิวบนมือถือแล้วไถดูเท่านั้น
 */

const ROOT = process.cwd()

function read(rel: string): string {
  return readFileSync(path.resolve(ROOT, rel), "utf8")
}

describe("แถบเมนูล่างบนมือถือ", () => {
  it("ตรึงกับขอบล่างจอด้วย fixed และอยู่บนเลเยอร์ของตัวเอง", () => {
    const shell = read("src/components/app-shell.tsx")
    const navClass = shell.match(/"fixed inset-x-0 bottom-0[^"]*"/)?.[0]

    expect(navClass, "ไม่เจอคลาสของแถบล่าง — เปลี่ยนโครงแล้วต้องอัปเดตด่านนี้ด้วย")
      .toBeTruthy()
    expect(navClass).toContain("z-40")
    expect(navClass).toContain("transform-gpu")
    // sticky bottom เคยทำให้แถบหลุดกลางจอบน iOS — ห้ามกลับไปใช้บนจอแคบ
    expect(shell).not.toMatch(/"sticky[^"]*bottom-0/)
  })

  it("หน้าไม่เด้งเลยขอบ (ปิด rubber-band overscroll แนวตั้ง)", () => {
    const css = read("src/app/globals.css")
    expect(css).toMatch(/overscroll-behavior-y:\s*none/)
  })

  it("คอลัมน์เนื้อหายังกันที่ว่างใต้หน้าให้แถบล่างเสมอ", () => {
    // ไม่มี padding นี้ บรรทัดสุดท้ายของทุกหน้าจะโดนแถบเมนูบัง
    const layout = read("src/app/(app)/layout.tsx")
    expect(layout).toContain("pb-[calc(4rem+env(safe-area-inset-bottom))]")
  })
})
