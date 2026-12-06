"use client"

import { Fragment } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { MoreHorizontal } from "lucide-react"

import { cn } from "@/lib/utils"
import { usePendingQueue } from "@/components/queue-notifications"
import { MOBILE_PRIMARY_HREFS, NAV_SECTIONS, allNavLinks, canSeeNav } from "@/lib/nav"

const MORE_LINK = {
  href: "/more",
  label: "เพิ่มเติม",
  icon: MoreHorizontal,
}

export function AppShell({
  role,
  pendingCount: initialPendingCount,
}: {
  role: string
  /** ค่าจาก server ตอนโหลดหน้า — ใช้จนกว่าตัวแจ้งเตือนสด (realtime) จะพร้อม */
  pendingCount?: number
}) {
  const pathname = usePathname()
  // ป้ายเมนู "คิว" อ่านจาก store สด — คำขอใหม่/ถูกอนุมัติจากเครื่องอื่นเห็นทันที
  // ไม่ต้องรอเปลี่ยนหน้า (นอก provider เช่นหน้า preview → ใช้ค่า server แทน)
  const live = usePendingQueue()
  const pendingCount = live ? live.pendingCount : initialPendingCount

  // แถบล่างมือถือหยิบจาก NAV_SECTIONS ด้วย href — ชื่อกับไอคอนจึงมาจากที่เดียว
  const links = allNavLinks()
  const primary = MOBILE_PRIMARY_HREFS.flatMap((h) => {
    const link = links.find((l) => l.href === h)
    return link && canSeeNav(link, role) ? [link] : []
  })
  const sections = NAV_SECTIONS.map((s) => ({
    ...s,
    links: s.links.filter((l) => canSeeNav(l, role)),
  })).filter((s) => s.links.length > 0)

  function isActive(href: string): boolean {
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <nav
      className={cn(
        // จอแคบ: ตรึงกับขอบล่างจอด้วย fixed — ห้ามใช้ sticky bottom ตรงนี้:
        // บน iOS ตอนไถหน้าจอแรงๆ (momentum scroll / แถบ URL ยุบ-ขยาย) sticky จะหลุด
        // ไปค้างกลางจอแล้วเด้งกลับ (เจอจริงบนบอร์ดคิว 5/9/2569) — fixed ไม่มีอาการนี้
        // ที่ว่างใต้เนื้อหาถูกกันไว้ให้แล้วที่ layout.tsx (pb ของคอลัมน์เนื้อหา)
        // padding ล่างด้วย safe-area-inset-bottom: กันแถบ home ของ iPhone ทับปุ่มแถวล่าง
        // (ใช้คู่ viewport-fit=cover) · ห้ามเขียนชื่อคลาสแบบย่อที่มีวงเล็บเหลี่ยมในคอมเมนต์
        // — Tailwind v4 สแกนข้อความทุกบรรทัดรวมคอมเมนต์ แล้วจะ generate คลาสที่ค่าเป็น
        // ค่า env ที่มีจุดสามจุด ซึ่งเป็น CSS ที่พาร์สไม่ได้ ทำให้ stylesheet ทั้งไฟล์ล้มตอน dev
        // z-40: ต้องสูงกว่าคอลัมน์ชื่อหมอของบอร์ดคิว (sticky z-20) ไม่งั้นชื่อหมอทับแถบเมนูบนมือถือ
        // และสูงกว่าการ์ดที่กำลังลาก (z-30) แต่ยังต่ำกว่า Dialog/toast (z-50) ที่ต้องคลุมทั้งจอ
        // transform-gpu: ดันแถบขึ้นเลเยอร์ของตัวเองให้ compositor ขยับตามจอทุกเฟรม
        // ไม่งั้นบน iOS แถบจะถูกวาดค้างที่ตำแหน่งเก่า (ghost) เมื่อหน้าถูกเลื่อน/สูงเปลี่ยน
        // ระหว่างที่ไถอยู่ — บอร์ดคิวเป็นหน้าเดียวที่ความสูงขยับเองทุกนาที (เส้นเวลา
        // ปัจจุบัน + realtime) และมีกล่องเลื่อนแนวนอนที่มีคอลัมน์ sticky ซ้อนอยู่
        "fixed inset-x-0 bottom-0 z-40 transform-gpu border-t bg-white pb-[env(safe-area-inset-bottom)]",
        // จอกว้าง: แถบข้างแนวตั้งติดซ้าย เลื่อนได้เมื่อรายการยาวเกินจอ
        "sm:sticky sm:inset-x-auto sm:top-0 sm:bottom-auto sm:h-dvh sm:w-56 sm:shrink-0 sm:overflow-y-auto sm:border-t-0 sm:border-r sm:pb-0"
      )}
      aria-label="เมนูหลัก"
    >
      <ul className="flex sm:flex-col sm:gap-0.5 sm:p-3">
        {/* มือถือ: แถบล่าง — จอกว้างซ่อน (ลิงก์ชุดเดียวกันไปอยู่ในหมวดข้างล่างแทน) */}
        {primary.map(({ href, label, icon: Icon }) => (
          <li key={href} className="flex-1 sm:hidden">
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors",
                isActive(href)
                  ? "font-semibold text-[#664343]"
                  : "text-slate-500 hover:text-slate-900"
              )}
            >
              <Icon className="size-5" aria-hidden />
              <span className="flex items-center gap-1">
                {label}
                {href === "/queue" && pendingCount ? (
                  <span className="rounded-full bg-sky-500 px-1.5 text-[10px] text-white">
                    {pendingCount}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}

        {/* ปุ่มเพิ่มเติมมีไว้สำหรับมือถือเท่านั้น จอกว้างกางรายการจริงให้เห็นแทน */}
        <li className="flex-1 sm:hidden">
          <Link
            href={MORE_LINK.href}
            aria-current={isActive(MORE_LINK.href) ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors",
              isActive(MORE_LINK.href)
                ? "font-semibold text-[#664343]"
                : "text-slate-500 hover:text-slate-900"
            )}
          >
            <MORE_LINK.icon className="size-5" aria-hidden />
            {MORE_LINK.label}
          </Link>
        </li>

        {/* จอกว้าง: เมนูจัดหมวด หน้าร้าน → ข้อมูล → ผู้บริหาร → ระบบ */}
        {sections.map((section, si) => (
          <Fragment key={section.title}>
            <li className={cn("hidden sm:block", si > 0 && "sm:mt-3")}>
              <p className="px-3 pb-1 text-[10px] font-semibold tracking-wide text-[#795757]/70 uppercase">
                {section.title}
              </p>
            </li>
            {section.links.map(({ href, label, icon: Icon }) => (
              <li key={href} className="hidden sm:block">
                <Link
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                    isActive(href)
                      ? "font-semibold text-[#664343] sm:bg-[#FFF0D1]/70"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                  {href === "/queue" && pendingCount ? (
                    <span className="rounded-full bg-sky-500 px-1.5 text-[10px] text-white">
                      {pendingCount}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
    </nav>
  )
}
