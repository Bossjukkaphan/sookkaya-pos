import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

/**
 * ห้ามส่ง "ฟังก์ชัน" เป็น prop จาก server component ไปหา client component
 *
 * เจอจริง 2–5 ธ.ค. 2569: หน้า /team ส่ง `hrefOf={(personId) => ...}` ให้ <TeamTable>
 * ซึ่งเป็น "use client" → React ซีเรียลไลซ์ไม่ได้ หน้าพังทั้งหน้าเป็น
 * "มีบางอย่างผิดพลาด" ทั้งที่ build ผ่าน เทสต์ผ่าน และ TypeScript ไม่ฟ้องเลย
 * (prop type เป็นฟังก์ชันถูกต้องตามชนิดทุกประการ) · ด่านนี้คือตาข่ายชั้นเดียว
 * ที่จับได้ก่อนขึ้นจริง
 *
 * ขอบเขต: จับรูปแบบที่เขียนฟังก์ชันคาที่ prop (`p={(x) => ...}` · `p={function ...}`)
 * ซึ่งเป็นรูปที่พลาดกันจริง · ส่งชื่อฟังก์ชันที่ประกาศไว้ข้างบน (`p={buildHref}`)
 * ด่านนี้จับไม่ได้ — ถ้าจะส่งอะไรข้ามเส้น ให้ส่งค่าที่ซีเรียลไลซ์ได้เสมอ
 * (ข้อความ ตัวเลข อาร์เรย์ อ็อบเจกต์ธรรมดา) แล้วให้ฝั่ง client ประกอบเอง
 */

const SRC = path.resolve(process.cwd(), "src")

/** prop ที่ค่าเป็นฟังก์ชันเขียนคาที่ — `p={(a) => ...}` · `p={async (a) => ...}` · `p={function ...}` */
const FUNCTION_PROP =
  /\b[A-Za-z_$][\w$]*=\{\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/

function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...tsxFiles(full))
    else if (entry.name.endsWith(".tsx")) out.push(full)
  }
  return out
}

/** ไฟล์ที่ประกาศ "use client" ไว้บนสุด (ข้าม comment กับบรรทัดว่างได้) */
function isClientComponent(text: string): boolean {
  for (const line of text.split("\n").slice(0, 10)) {
    const t = line.trim()
    if (t === "" || t.startsWith("//") || t.startsWith("/*") || t.startsWith("*")) continue
    return /^["']use client["']/.test(t)
  }
  return false
}

describe("เส้นแบ่ง server/client component", () => {
  it("ไม่มี server component ไหนส่งฟังก์ชันเป็น prop", () => {
    const offenders: string[] = []
    for (const file of tsxFiles(SRC)) {
      const text = readFileSync(file, "utf8")
      if (isClientComponent(text)) continue
      text.split("\n").forEach((line, i) => {
        if (FUNCTION_PROP.test(line)) {
          offenders.push(`${path.relative(SRC, file)}:${i + 1} ${line.trim()}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })
})
