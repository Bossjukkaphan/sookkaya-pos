/**
 * สรุปวันทำงานของทีม (หน้า /team) — คำนวณจาก attendance + sales
 * ดู docs/superpowers/specs/2026-07-27-hr-workdays-summary-design.md
 */

export type AttendanceInput = {
  personId: string
  workDate: string
  checkedInAt: string
  checkedOutAt: string | null
  /** เวลาที่เดามาจากบิลย้อนหลัง ไม่ใช่การตอกบัตรจริง */
  estimated: boolean
}

export type SaleInput = {
  therapistId: string
  saleDate: string
  commission: number
  netAmount: number
  isRequest: boolean
  customerId: string | null
}

export type PersonSummary = {
  personId: string
  name: string
  daysWorked: number
  daysAbsent: number
  hours: number
  hoursPerDay: number
  hasEstimatedTime: boolean
  /** จำนวน "รายการ" ที่หมอคนนี้ทำ (หนึ่งแถว sales = หนึ่งรายการ)
   *  ไม่ใช่จำนวนบิล — คู่ที่จ่ายรวมใบเดียวแต่หมอสองคน = 2 รายการ 1 ใบจ่ายเงิน */
  sessions: number
  revenue: number
  commission: number
  commissionPerDay: number
  requests: number
  /** สัดส่วนบิลที่ลูกค้าขอชื่อคนนี้ (%) */
  requestPct: number
  /** ลูกค้าที่กลับมาหาคนนี้ซ้ำ (≥2 ครั้งในช่วง) */
  repeatCustomers: number
  /** วันหยุดตามแผน/ลา ในช่วงที่ดู (เฟส 2) — แยกจากขาดงาน */
  daysPlannedOff: number
  /**
   * รวมรับจริงของเดือนนั้น (เงินเดือนหลังหัก + ค่ามือ + OT + ส่วนแบ่งคอม)
   *
   * ไม่ได้คิดที่นี่ — หน้า /team เติมค่าที่ `v_staff_month.total_income` ส่งมา
   * เฉพาะตอนที่ช่วงที่ดูเป็น "เดือนเต็ม" เพราะเงินเดือนเป็นก้อนรายเดือน
   * undefined = ยังไม่รู้ (ช่วงไม่ใช่เดือนเต็ม หรืออ่านไม่ได้) ซึ่งไม่ใช่ 0
   */
  monthIncome?: number
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * วันที่ถือว่า "ขาดงาน" ของคนหนึ่ง — กติกาเดียวของทั้งระบบ
 *
 * ขาด = วันที่ร้านเปิด อยู่ในช่วงที่คนนี้ยังทำงานอยู่จริง (ระหว่างวันแรกถึงวันสุดท้าย
 * ที่มีแถวเข้างานในช่วงที่ดู) ไม่มีแถวเข้างาน และไม่ได้วางแผนหยุด/ลาไว้
 *
 * ขอบเขต "ช่วงที่ยังทำงานอยู่" สำคัญ: คนเข้าใหม่กลางเดือน (ป้าลำดวนเริ่ม 12 พ.ย. 2569)
 * หรือคนที่ลาออกไปแล้ว ต้องไม่ถูกนับขาดในวันที่เขายังไม่มา/ไม่อยู่แล้ว
 *
 * ⚠️ หน้า /team (summarizeWorkdays) กับหน้า /attendance (buildAttendanceGrid)
 * ต้องเรียกตัวนี้ทั้งคู่ ห้ามเขียนเงื่อนไขซ้ำ — ไม่งั้นสองหน้าจะบอกเลขขาดงานไม่ตรงกัน
 */
export function absentDates({
  workedDates,
  plannedOffDates,
  openDays,
}: {
  workedDates: string[]
  plannedOffDates: string[]
  openDays: string[]
}): string[] {
  const worked = new Set(workedDates)
  const sorted = [...worked].sort()
  if (sorted.length === 0) return []
  const firstDay = sorted[0]
  const lastDay = sorted[sorted.length - 1]
  const plannedOff = new Set(plannedOffDates)
  return openDays.filter(
    (d) => d >= firstDay && d <= lastDay && !worked.has(d) && !plannedOff.has(d)
  )
}

export function summarizeWorkdays({
  people,
  attendance,
  sales,
  openDays,
  plannedOffDays = {},
  paidCommission,
}: {
  people: { id: string; name: string }[]
  attendance: AttendanceInput[]
  sales: SaleInput[]
  /** วันที่ร้านเปิดในช่วงที่ดู (มีบิลอย่างน้อย 1 ใบ) */
  openDays: string[]
  /** เฟส 2: วันที่วางแผนหยุดไว้ต่อคน — ไม่นับเป็นขาดงาน */
  plannedOffDays?: Record<string, string[]>
  /**
   * ค่ามือที่ร้าน "จ่ายจริง" ต่อคนในช่วงนี้ — มาจาก v_therapist_daily.total_income
   *
   * ⚠️ ห้ามคิดค่ามือจาก sales.commission ตรง ๆ (เคยเป็นบั๊ก เจอ 5 ธ.ค. 2569):
   * เงินที่จ่ายจริงมีสองอย่างที่ไม่อยู่ในคอลัมน์นั้น — ประกันมือขั้นต่ำ 500/วัน
   * (GREATEST) และค่ารีเควส · พ.ย. 69 ต่างกัน 6,470 ฿ และทำให้ลำดับหมอสลับกัน
   * สูตรเงินอยู่ใน view ที่เดียว ฝั่งนี้แค่รับตัวเลขมาแสดง
   *
   * ไม่ส่งมา = ไม่มีฝั่งเงิน (ตารางพนักงานต้อนรับ) → ค่ามือเป็น 0
   */
  paidCommission?: Record<string, number>
}): PersonSummary[] {
  return people.map((person) => {
    const mine = attendance.filter((a) => a.personId === person.id)
    const workedDays = new Set(mine.map((a) => a.workDate))

    // ขาดงาน: กติกาอยู่ใน absentDates() ที่เดียว (หน้า /attendance ใช้ตัวเดียวกัน)
    const plannedOff = new Set(plannedOffDays[person.id] ?? [])
    const daysAbsent = absentDates({
      workedDates: [...workedDays],
      plannedOffDates: [...plannedOff],
      openDays,
    }).length

    const hours = mine.reduce((sum, a) => {
      if (!a.checkedOutAt) return sum
      const ms = Date.parse(a.checkedOutAt) - Date.parse(a.checkedInAt)
      return ms > 0 ? sum + ms / 3_600_000 : sum
    }, 0)

    const mySales = sales.filter((s) => s.therapistId === person.id)
    // ผลงาน (บิล/ยอดขาย/รีเควส/ลูกค้าซ้ำ) นับจากบิลได้ แต่ "เงิน" ต้องมาจาก view
    const commission = Number(paidCommission?.[person.id] ?? 0)
    const requests = mySales.filter((s) => s.isRequest).length

    // ลูกค้าที่กลับมาหาคนนี้ซ้ำ — บิลที่ไม่ผูกชื่อลูกค้าเอามานับไม่ได้
    const visitsByCustomer = new Map<string, number>()
    for (const s of mySales) {
      if (!s.customerId) continue
      visitsByCustomer.set(s.customerId, (visitsByCustomer.get(s.customerId) ?? 0) + 1)
    }

    const daysWorked = workedDays.size
    return {
      personId: person.id,
      name: person.name,
      daysWorked,
      daysAbsent,
      hours: round1(hours),
      hoursPerDay: daysWorked > 0 ? round1(hours / daysWorked) : 0,
      hasEstimatedTime: mine.some((a) => a.estimated),
      sessions: mySales.length,
      revenue: mySales.reduce((sum, s) => sum + s.netAmount, 0),
      commission,
      commissionPerDay: daysWorked > 0 ? Math.round(commission / daysWorked) : 0,
      requests,
      requestPct: mySales.length > 0 ? Math.round((requests / mySales.length) * 100) : 0,
      repeatCustomers: [...visitsByCustomer.values()].filter((v) => v >= 2).length,
      daysPlannedOff: plannedOff.size,
    }
  })
}

export type Stars = {
  topCommission: PersonSummary | null
  topRequests: PersonSummary | null
  mostDiligent: PersonSummary | null
  topRepeat: PersonSummary | null
}

/** ดาวเด่นประจำช่วง — ใช้ประกาศหน้าร้าน/ให้รางวัล (ไม่มีข้อมูล = ไม่โชว์การ์ด) */
export function pickStars(rows: PersonSummary[]): Stars {
  const best = (
    valueOf: (r: PersonSummary) => number,
    tieBreak: (r: PersonSummary) => number = () => 0
  ): PersonSummary | null => {
    const eligible = rows.filter((r) => valueOf(r) > 0)
    if (eligible.length === 0) return null
    return eligible.reduce((best, r) => {
      const diff = valueOf(r) - valueOf(best)
      if (diff > 0) return r
      if (diff === 0 && tieBreak(r) > tieBreak(best)) return r
      return best
    })
  }

  // ขยันที่สุด: ขาดน้อยสุดในกลุ่มคนที่มาทำงานจริง — เสมอกันเอาคนที่มามากวันกว่า
  const worked = rows.filter((r) => r.daysWorked > 0)
  const mostDiligent =
    worked.length === 0
      ? null
      : worked.reduce((best, r) => {
          if (r.daysAbsent < best.daysAbsent) return r
          if (r.daysAbsent === best.daysAbsent && r.daysWorked > best.daysWorked) return r
          return best
        })

  return {
    topCommission: best((r) => r.commission),
    topRequests: best((r) => r.requests, (r) => r.requestPct),
    mostDiligent,
    topRepeat: best((r) => r.repeatCustomers),
  }
}
