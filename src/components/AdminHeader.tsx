"use client";

import { useEffect, useState } from "react";
import NotificationBell from "./NotificationBell";
import AccountMenu from "./AccountMenu";
import { useThemeToggle } from "./ThemeClock";
import { fetchAdminMe } from "@/lib/adminMe";

type Department = "SUPERADMIN" | "ADMIN" | "MARKETING" | "SALES";

interface Me {
  display_name: string;
  /** 대외 직함 (PO·CEO / TL·CTO / ML). 권한(department)과 다른 축이라 따로 온다. */
  title?: string;
  username: string;
  department: Department;
  department_label: string;
  satellite_role: "LEAD" | "MEMBER";
}

/** 직무별 뱃지 색. 한눈에 계열이 구분되도록 서로 다른 톤을 쓴다. */
const DEPT_BADGE: Record<Department, string> = {
  SUPERADMIN: "bg-white text-navy",
  ADMIN: "bg-white/20 text-white",
  MARKETING: "bg-gold/90 text-white",
  SALES: "bg-emerald-400/90 text-white",
};

export default function AdminHeader() {
  const [me, setMe] = useState<Me | null>(null);
  const { theme, toggle } = useThemeToggle();

  useEffect(() => {
    fetchAdminMe<Me>().then(setMe);
  }, []);

  return (
    /* 0914 민열님: 상단을 한 줄로. 애딧 콘솔처럼 얇고 조용하게 — 이름·역할은 왼쪽, 뷰 전환·사람은 오른쪽.
       '관리자 모드' 띠를 따로 두지 않고 뷰 전환 세그먼트가 그 역할을 한다. */
    <header className="sat-navy-glass sticky top-0 z-40 h-11 text-white border-b flex md:top-2 md:mx-2.5 md:mt-2 md:h-[42px] md:rounded-[16px] md:border items-center gap-2 md:gap-3 px-4">
      {/* 마크와 이름을 누르면 메인(런처)으로 — 어느 툴에 있든 집으로 가는 길 */}
      <a href="/dashboard/admin" aria-label="메인으로"
         className="flex items-center gap-2 min-w-0 rounded-xl px-1.5 -mx-1.5 py-1 hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
        <img src="/satellite/satellite_app.svg" alt="" width={22} height={22} className="w-[22px] h-[22px] rounded-[7px] shrink-0 ring-1 ring-white/25" aria-hidden="true" />
        {/* 0914 민열님: 이 바의 이름은 **툴 이름**이다. 회사 이름은 설명으로 내린다 —
            "우주라이크"가 크게 박혀 있으면 이게 회사 홈인지 툴인지 구분이 안 됐다. */}
        <span className="text-[14px] font-bold tracking-[-0.01em] shrink-0">세틀라이트</span>
        <span className="hidden lg:inline text-[12px] font-medium text-white/45 shrink-0">우주라이크 업무 시스템</span>
      </a>

      <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-white/15" />

      {me ? (
        <div className="hidden sm:flex items-center gap-1.5 min-w-0">
          <span className={`text-[11px] font-semibold px-2 py-[3px] rounded-full shrink-0 ${DEPT_BADGE[me.department] ?? DEPT_BADGE.ADMIN}`}>
            {me.department_label}
          </span>
        </div>
      ) : (
        <span className="hidden sm:block bg-white/10 rounded-full w-16 h-5 animate-pulse" />
      )}

      {/* 가운데 — ‹ › · 검색. 지금 화면을 아는 page 가 HeaderTools 로 채운다(1121, 슬랙처럼) */}
      <div id="sat-header-center" className="flex-1 min-w-0 flex justify-end md:justify-center md:px-2" />

      {/* 왼쪽 레일이 없을 때(폰 · 앱이 하나뿐인 사람)만 — 레일이 있으면 같은 것이 레일 아래에 있다. 알림과 내 계정만. 파트너 화면 · 밝기 · 명함 · 로그아웃은 계정 메뉴 안 (1218 — 다 늘어놓아 이름 위로 겹쳤다) */}
      <div className="flex items-center gap-1.5 shrink-0 md:[body[data-rail='1']_&]:hidden">
        <NotificationBell />
        <AccountMenu placement="header" theme={theme} onToggleTheme={toggle} user={{ name: me?.display_name || me?.username || "", title: me?.title, role: me?.department_label }} />
      </div>
    </header>
  );
}
