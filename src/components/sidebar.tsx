"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { can, ROLES, type Perm, type Role } from "@/lib/const";

const MENU: { href: string; label: string; perm?: Perm; group?: string }[] = [
  { href: "/", label: "거래처 통합검색", group: "거래처" },
  { href: "/clients", label: "거래처 전체목록" },
  { href: "/clients/recent", label: "거래처 상세정보" },
  { href: "/consultations", label: "상담 및 메모" },
  { href: "/notes", label: "특이사항 관리" },
  { href: "/filings", label: "세무신고 이력", group: "세무신고" },
  { href: "/schedule", label: "세무신고 일정표" },
  { href: "/dashboard", label: "업무진행 현황판" },
  { href: "/tax/vat", label: "부가가치세", group: "세목별 관리" },
  { href: "/tax/income", label: "종합소득세" },
  { href: "/tax/corp", label: "법인세" },
  { href: "/tax/withhold", label: "원천세" },
  { href: "/tax/statement", label: "지급명세서" },
  { href: "/journal", label: "분개장", group: "회계" },
  { href: "/analysis", label: "재무제표 분석" },
  { href: "/import", label: "세무사랑Pro 엑셀 연동", perm: "excel.import", group: "관리" },
  { href: "/staff", label: "담당자 관리" },
  { href: "/users", label: "사용자 관리", perm: "user.manage" },
  { href: "/settings", label: "시스템 설정" },
];

export function Sidebar({ name, role, alerts, logout }: { name: string; role: string; alerts: number; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (h: string) =>
    h === "/" || h === "/clients" ? path === h || (h === "/clients" && path === "/clients/new")
      : h === "/clients/recent" ? /^\/clients\/(\d+|recent)/.test(path) : path.startsWith(h);
  return (
    <aside className="shrink-0 bg-navy-900 text-slate-200 md:sticky md:top-0 md:flex md:h-screen md:w-52 md:flex-col">
      <div className="flex items-center justify-between px-4 py-3.5">
        <Link href="/" className="font-bold text-white">세무 거래처 관리</Link>
        <button className="rounded border border-white/30 px-2 py-1 text-xs md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>메뉴</button>
      </div>
      <nav className={`${open ? "block" : "hidden"} flex-1 overflow-y-auto pb-3 md:block`} onClick={() => setOpen(false)}>
        {MENU.filter((m) => !m.perm || can(role, m.perm)).map((m) => (
          <div key={m.href}>
            {m.group && <p className="px-4 pb-1 pt-3 text-[11px] text-slate-400">{m.group}</p>}
            <Link href={m.href} prefetch={false} aria-current={active(m.href) ? "page" : undefined}
              className={`flex items-center justify-between px-4 py-2 text-[13px] hover:bg-white/10 ${active(m.href) ? "bg-navy-600 font-semibold text-white" : ""}`}>
              {m.label}
              {m.href === "/schedule" && alerts > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[11px] text-white" title="지연·마감 임박">{alerts}</span>}
            </Link>
          </div>
        ))}
      </nav>
      <div className={`${open ? "flex" : "hidden"} items-center justify-between border-t border-white/10 px-4 py-3 text-xs md:flex`}>
        <span>{name}<span className="ml-1 text-slate-400">{ROLES[role as Role]}</span></span>
        <form action={logout}><button className="text-slate-300 hover:text-white">로그아웃</button></form>
      </div>
    </aside>
  );
}
