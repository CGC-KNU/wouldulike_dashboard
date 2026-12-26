"use client";

import { useEffect } from "react";
import { IconHome } from "@tabler/icons-react";
import NotificationBell from "@/components/NotificationBell";
import AccountMenu from "@/components/AccountMenu";
import { useThemeToggle } from "@/components/ThemeClock";
import { AppIcon, orderApps, TOP_APPS, WORK_APPS } from "./apps";
import { focusRing } from "./ui";

/**
 * 왼쪽 앱 레일 — 슬랙 맨 왼쪽 줄처럼 (1121 민열님).
 *
 *   위: 홈 · 허브(1209, 앱과 반전된 흰 아이콘) · 앱들 — 이름은 **원래 앱 이름**(Astro · Papillon …, 1121 2차: "영업 · 마케팅 이런 게 아니라 원래 앱 이름으로")
 *   아래: 알림 · 밝기 · 내 계정 (리브라는 1121 2차에 위쪽 줄 검색창 옆으로)(파트너 화면 · 명함 · 로그아웃) — 위쪽 줄(AdminHeader)에 있던 것을 슬랙처럼 여기로 옮겼다.
 *        레일이 떠 있는 동안 body[data-rail="1"] 을 달고, 위쪽 줄은 그걸 보고 오른쪽 묶음을 숨긴다.
 *
 * 768px 이상이면 창을 줄여도 그대로 보인다(1218 — 전에는 1024px 부터라 창을 줄이면 사라졌다). 그보다 좁으면 아래 바(AppBar).
 * 앱 목록 · 순서 · 아이콘은 apps.tsx 한 곳.
 */

export interface RailItem { key: string; name: string }
export interface RailUser { name: string; title?: string | null; role?: string | null }

export default function AppRail({ items, active, onHome, onSelect, badge, user }: {
  items: RailItem[]; active: string | null; onHome: () => void; onSelect: (key: string) => void;
  badge?: (key: string) => number;
  user?: RailUser;
}) {
  const { theme, toggle } = useThemeToggle();
  const top = orderApps(items, TOP_APPS);
  const list = orderApps(items, WORK_APPS);

  // 위쪽 줄이 오른쪽 묶음을 숨기는 신호
  useEffect(() => {
    document.body.dataset.rail = "1";
    return () => { delete document.body.dataset.rail; };
  }, []);


  return (
    // 펼침(알림 · 내 계정)이 레일 밖으로 나가야 해서 nav 자체는 넘침을 자르지 않는다 — 앱 목록만 스크롤
    <nav aria-label="앱" className="sat-navy-glass hidden md:flex fixed left-2.5 top-[var(--sat-top)] bottom-2.5 z-30 w-[66px] flex-col items-center rounded-[20px] border">
      <div className="w-full flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] flex flex-col items-center gap-0.5 pt-2 rounded-t-[20px]">
        <RailButton label="홈" on={active === null} onClick={onHome}>
          <span className="w-8 h-8 rounded-[9px] grid place-items-center bg-white/10 text-white"><IconHome size={17} stroke={1.9} aria-hidden="true" /></span>
        </RailButton>
        {/* 허브(1209) · 캠페인(1213) · 허블 V2(1214) — 홈 바로 아래, 앱 아이콘과 반대로 흰 바탕 남색 선 */}
        {top.map((t) => (
          <RailButton key={t.key} label={t.name} on={active === t.key} onClick={() => onSelect(t.key)} count={badge?.(t.key) ?? 0}><AppIcon k={t.key} /></RailButton>
        ))}
        {list.length > 0 && <span aria-hidden="true" className="w-8 h-px bg-white/15 my-1.5 shrink-0" />}
        {list.map((t) => (
          <RailButton key={t.key} label={t.name} on={active === t.key} onClick={() => onSelect(t.key)} count={badge?.(t.key) ?? 0}><AppIcon k={t.key} /></RailButton>
        ))}
      </div>

      {/* 아래 — 위쪽 줄에서 옮겨 온 것 */}
      <div className="w-full flex flex-col items-center gap-1 py-2 border-t border-white/10">
        <NotificationBell placement="rail" />
        <button type="button" onClick={toggle} aria-label={theme === "dark" ? "라이트 모드로" : "다크 모드로"} title={theme === "dark" ? "라이트 모드로 (오늘만)" : "다크 모드로 (오늘만)"}
          className={`w-8 h-8 rounded-[9px] grid place-items-center text-white/55 hover:text-white hover:bg-white/10 transition-colors ${focusRing}`}>
          {theme === "dark"
            ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
            : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/></svg>}
        </button>
        {user && <AccountMenu user={user} />}
      </div>
    </nav>
  );
}

function RailButton({ label, on, onClick, count = 0, children }: { label: string; on: boolean; onClick: () => void; count?: number; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-current={on ? "page" : undefined}
      className={`group relative w-[56px] shrink-0 flex flex-col items-center gap-0.5 py-1 rounded-[12px] transition-colors ${focusRing} ${on ? "bg-white/[0.14]" : "hover:bg-white/[0.08]"}`}>
      <span className={`relative transition-transform duration-150 group-active:scale-95 ${on ? "" : "opacity-85 group-hover:opacity-100"}`}>
        {children}
        {count > 0 && <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10.5px] font-bold tabular-nums grid place-content-center ring-2 ring-[#050072]">{count}</span>}
      </span>
      <span className={`text-[10.5px] font-semibold leading-tight ${on ? "text-white" : "text-white/70 group-hover:text-white"}`}>{label}</span>
    </button>
  );
}
