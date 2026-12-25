"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  IconChartArrowsVertical,
  IconTicket,
  IconLayoutKanban,
  IconActivity,
  IconAlertTriangle,
  IconArrowsExchange,
  IconBuildingStore,
  IconCalendarMonth,
  IconCash,
  IconChartBar,
  IconChevronDown,
  IconChevronLeft,
  IconCoins,
  IconWallet,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconChartAreaLine,
  IconBook2,
  IconUsersGroup,
  IconClipboardList,
  IconClockHour4,
  IconDeviceMobile,
  IconUserPlus,
  IconQrcode,
  IconBug,
  IconWorld,
  IconActivityHeartbeat,
  IconMap2,
  IconTimelineEvent,
  IconZoomQuestion,
  IconPhotoSearch,
  IconFileDescription,
  IconFileInvoice,
  IconFiles,
  IconFolder,
  IconGift,
  IconHeartHandshake,
  IconHome,
  IconLayoutGrid,
  IconBell,
  IconBrandInstagram,
  IconMessage2,
  IconMessageChatbot,
  IconMovie,
  IconFileText,
  IconPencil,
  IconFlask,
  IconPhoto,
  IconPresentationAnalytics,
  IconSettings,
  IconSitemap,
  IconTags,
  IconTargetArrow,
  IconUserCircle,
  IconFileDollar,
} from "@tabler/icons-react";
import { focusRing } from "./ui";

/**
 * 세틀라이트 툴 공용 셸 (Astro · Probe · Castor · Aether).
 *
 * 애딧 Pitchr 의 구조를 따른다: 흰 사이드바(아이콘 + 라벨) · 활성 항목만 색 · 하단에 사용자.
 * 예전 네이비 블록 사이드바는 화면 안에서 가장 진한 덩어리라 눈이 먼저 거기로 갔다.
 * 사이드바는 길잡이지 주인공이 아니다. 주인공은 오른쪽 표와 숫자다.
 *
 * 0914 민열님: Papillon · Aether 도 같은 메뉴로 통일한다("빠삐용 메뉴창도 이렇게 통일할까요?" — 아윤님 동의).
 * **생김새만 맞춘다.** 항목·순서·구분선·권한(리드 전용)·화면은 전부 그대로다.
 */

export interface ToolNavItem {
  key: string;
  label: string;
  /** 묶음 이름만 적는 줄 — 화면이 아니다. 좁은 화면(가로 메뉴줄)에서는 숨긴다. (Probe 「운영 / 지표」가 쓰던 것, 1130 부터 안 씀) */
  heading?: boolean;
  /** 위에 가는 선을 하나 긋는다 — Papillon 목업의 묶음 구분을 그대로 살린다. */
  sepBefore?: boolean;
  /**
   * 접고 펼 수 있는 묶음 (민열님 0928: "파트너 관리(매장·계약·후보) · 정산(입금 현황·세금계산서)").
   * 묶음 자체는 화면이 아니다 — 누르면 접히고 펴진다. 안에 있는 화면이 열려 있으면 저절로 펴진다.
   * 접힌 동안 배지는 안쪽 것을 합쳐 묶음에 단다. 접힘 상태는 이 브라우저에 남는다.
   */
  children?: ToolNavItem[];
  /**
   * 이 칸이 함께 맡는 다른 화면들 — 그 화면이 열려 있어도 이 칸이 켜지고, 배지는 합쳐 단다.
   * 묶음 안 화면을 본문 위 탭으로 고르는 메뉴(Probe 1130)용. 누르면 key 화면이 열린다.
   */
  also?: string[];
  /** 아이콘을 key 대신 이 이름으로 고른다 (NAV_ICON 키) */
  icon?: string;
}

const GROUPS_KEY = "toolshell.groups.v1";
function readGroups(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "{}") as Record<string, boolean>; } catch { return {}; }
}

const NAV_ICON: Record<string, typeof IconBuildingStore> = {
  "astro-home": IconHome,
  "astro-notices": IconBell,
  "probe-home": IconHome,
  "probe-agent": IconMessageChatbot,
  "castor-home": IconHome,
  "atlas-team": IconSitemap,
  "atlas-mission": IconTargetArrow,
  "atlas-tools": IconLayoutGrid,
  "atlas-history": IconClockHour4,
  "probe-app": IconDeviceMobile,
  "probe-web": IconWorld,
  "probe-signups": IconUserPlus,
  "probe-qr": IconQrcode,
  "probe-errors": IconBug,
  "probe-live": IconActivityHeartbeat,
  "astro-calendar": IconCalendarMonth,
  "astro-spots": IconMovie,
  "astro-ops": IconActivity,
  "astro-partners": IconUsersGroup,
  "astro-finance": IconCoins,
  restaurants: IconBuildingStore,
  "astro-leads": IconTargetArrow,
  "astro-contracts": IconFileText,
  "astro-billing": IconCash,
  "astro-docs": IconFiles,
  "astro-tax": IconFileInvoice,
  "astro-quotes": IconFileDollar,
  "probe-metrics": IconChartBar,
  "probe-quality": IconAlertTriangle,
  "probe-mileage": IconGift,
  "probe-surveys": IconClipboardList,
  "probe-reports": IconFileDescription,
  "probe-insta": IconBrandInstagram,
  "probe-g-store": IconBuildingStore,
  "probe-g-users": IconUsersGroup,
  "hubble-map": IconMap2,
  "hubble-watch": IconTimelineEvent,
  "orbit-board": IconLayoutKanban,
  "castor-map": IconSitemap,
  "castor-flow": IconChartArrowsVertical,
  "castor-screen": IconDeviceMobile,
  "castor-research": IconZoomQuestion,
  "castor-refs": IconPhotoSearch,
  "castor-changes": IconLayoutKanban,
  "castor-experiments": IconArrowsExchange,
  content: IconPhoto,
  "aether-alerts": IconBell,
  "aether-finance": IconWallet,
  "aether-coupons": IconTicket,
  "coupon-codes": IconTicket,
  "finance-overview": IconChartAreaLine,
  "finance-glossary": IconBook2,
  "finance-income": IconArrowDownLeft,
  "finance-expense": IconArrowUpRight,
  notifications: IconBell,
  "restaurant-notifications": IconBuildingStore,
  settings: IconSettings,
  // Papillon (마케팅) — 라벨과 순서는 그대로 두고 아이콘만 같은 집합으로 바꾼다
  calendar: IconCalendarMonth,
  sponsorship: IconHeartHandshake,
  "content-list": IconMessage2,
  "editor-list": IconPencil,
  refs: IconFlask,   // 레퍼런스 (실험실) 1030
  overview: IconPresentationAnalytics,
  mine: IconUserCircle,
  "post-list": IconClipboardList,
  attendance: IconClockHour4,
  tagging: IconTags,
  banner: IconPhoto,
};

/** 툴 아이콘. `00_레퍼런스_네이밍/툴_아이콘` 앱판(네이비 배경 + 흰 선). 없으면 격자 아이콘. */
function ToolIcon({ k }: { k?: string }) {
  if (!k) {
    return (
      <span className="w-8 h-8 rounded-lg bg-navy text-white flex items-center justify-center shrink-0">
        <IconLayoutGrid size={16} stroke={2} aria-hidden="true" />
      </span>
    );
  }
  return <img src={`/satellite/${k}_app.svg`} alt="" width={32} height={32} className="w-8 h-8 rounded-lg shrink-0" aria-hidden="true" />;
}

/**
 * 켜진 탭의 색. 기본은 네이비인데 **스팟 제작만 핫핑크**다 (민열님 0914).
 *
 * 스팟은 윤지님 혼자 쓰는 탭이라 영업 흐름과 색으로 갈라 둔다 —
 * 옆 사람 화면을 흘깃 봐도 지금 무슨 일을 하는 중인지 구분된다.
 * 색을 늘릴 거면 **쓰는 사람이 갈리는 탭에만** 준다. 탭마다 색이면 아무 뜻이 없다.
 */
const ACCENT_DEFAULT = "bg-[linear-gradient(180deg,#1512a3,#050072)] text-white shadow-[0_6px_16px_-8px_rgba(5,0,114,0.7)]";
const ACCENT: Record<string, string> = {
  "astro-spots": "bg-[linear-gradient(180deg,#FF2D8A,#D6006E)] text-white shadow-[0_6px_16px_-8px_rgba(214,0,110,0.75)]",
};

export default function ToolShell({
  product,
  navItems,
  activeKey,
  onSelect,
  onBack,
  user,
  badges = {},
  children,
}: {
  product: { key?: string; name: string; subtitle: string };
  navItems: ToolNavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  onBack?: () => void;
  user: { name: string; role: string };
  /** 사이드바 배지 — "지금 막힌 것" 수. 애딧 콘솔의 "캠페인 관리 39 · 정산 관리 3" 차용. */
  badges?: Record<string, number>;
  children: ReactNode;
}) {
  /** 접힌 묶음. 첫 렌더는 서버와 같게(모두 펼침) 두고, 브라우저에 남긴 값은 마운트 뒤에 읽는다 — 아니면 hydration 이 어긋난다. */
  const [groups, setGroups] = useState<Record<string, boolean>>({});
  useEffect(() => { setGroups(readGroups()); }, []);
  const toggleGroup = (key: string, open: boolean) => {
    setGroups((g) => { const next = { ...g, [key]: open }; try { localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch { /* 무시 */ } return next; });
  };
  return (
    <div className={`grid grid-cols-1 md:grid-cols-[52px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)] gap-0 md:gap-4 xl:gap-6 items-start pb-24 md:pb-8`}>
      <aside className="md:sticky md:top-16 bg-white/70 backdrop-blur-xl rounded-[18px] border border-white/60 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_16px_40px_-28px_rgba(5,0,114,0.35)] overflow-hidden">
        {/* 제품 표시 + 메인(런처)으로 돌아가기 — 폰에서는 위에 '메인으로'가 이미 있어 숨기고 메뉴줄만 남긴다 (0929) */}
        <div className="hidden md:block px-3 md:max-xl:px-1 pt-3 pb-2 border-b border-black/[0.05]">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className={`w-full flex items-center md:max-xl:justify-center gap-2 rounded-lg px-2 md:max-xl:px-0 py-1.5 text-left hover:bg-gray-50 ${focusRing}`}
            >
              <ToolIcon k={product.key} />
              <span className="min-w-0 md:max-xl:hidden">
                <span className="block text-[14px] font-bold text-gray-900 leading-tight tracking-[-0.01em]">{product.name}</span>
                <span className="block text-[11px] text-gray-500 leading-tight">{product.subtitle}</span>
              </span>
              <span className="ml-auto md:max-xl:hidden inline-flex items-center gap-0.5 text-[11px] font-semibold text-gray-400 shrink-0">
                <IconChevronLeft size={14} aria-hidden="true" />메인
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2 px-2 py-1.5">
              <ToolIcon k={product.key} />
              <span className="min-w-0 md:max-xl:hidden">
                <span className="block text-[13px] font-bold text-gray-900 leading-tight">{product.name}</span>
                <span className="block text-[11px] text-gray-500 leading-tight">{product.subtitle}</span>
              </span>
            </div>
          )}
        </div>

        <nav aria-label={`${product.name} 메뉴`} className="p-2">
          {/* 좁은 화면에서는 탭이 가로줄이 된다 — 오른쪽에 더 있다는 그늘을 둔다 (0914) */}
          <ul className="flex md:flex-col gap-0.5 overflow-x-auto md:overflow-visible bg-[linear-gradient(to_right,rgb(var(--card)),rgb(var(--card))),linear-gradient(to_right,rgb(var(--card)),rgb(var(--card))),linear-gradient(to_right,rgba(16,24,40,0.10),rgba(16,24,40,0)),linear-gradient(to_left,rgba(16,24,40,0.10),rgba(16,24,40,0))] bg-[length:22px_100%,22px_100%,14px_100%,14px_100%] bg-[position:left_center,right_center,left_center,right_center] bg-no-repeat [background-attachment:local,local,scroll,scroll] md:bg-none">
            {navItems.map((n) => {
              if (n.heading) return <li key={n.key} role="presentation" className="hidden xl:block px-3 pt-3 pb-1 text-[11px] font-semibold text-gray-500">{n.label}</li>;
              if (n.children?.length) {
                const inside = n.children.some((c) => c.key === activeKey);
                const open = inside || (groups[n.key] ?? true);
                const sum = n.children.reduce((m, c) => m + (badges[c.key] ?? 0), 0);
                const GIcon = NAV_ICON[n.key] ?? IconLayoutGrid;
                return (
                  <li key={n.key} className="shrink-0 md:shrink contents md:block">
                    {n.sepBefore && <div className="hidden md:block h-px bg-black/[0.06] my-1.5 mx-2" aria-hidden="true" />}
                    {/* 묶음 머리 — 좁은 화면(가로줄)에서는 숨기고 안쪽 항목만 늘어놓는다 */}
                    <button
                      type="button"
                      onClick={() => toggleGroup(n.key, !open)}
                      aria-expanded={open}
                      aria-controls={`nav-group-${n.key}`}
                      className={`hidden md:flex w-full items-center md:max-xl:justify-center gap-2.5 h-9 px-3 md:max-xl:px-0 rounded-[10px] text-[13px] font-semibold whitespace-nowrap transition-[background-color,color] duration-150 ${focusRing} ${inside && !open ? "text-navy" : "text-gray-600"} hover:bg-navy/[0.05] hover:text-gray-900`}
                    >
                      <GIcon size={18} stroke={1.75} className={inside ? "text-navy" : "text-gray-400"} aria-hidden="true" />
                      <span className="md:max-xl:sr-only">{n.label}</span>
                      {!open && sum ? <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center bg-red-50 text-red-600" aria-label={`${sum}건`}>{sum}</span> : null}
                      <IconChevronDown size={15} stroke={2} className={`md:max-xl:hidden ${!open && sum ? "ml-1" : "ml-auto"} text-gray-400 transition-transform duration-150 ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
                    </button>
                    <ul id={`nav-group-${n.key}`} className={`contents md:block md:pl-3 md:max-xl:pl-0 md:space-y-0.5 ${open ? "" : "md:hidden md:max-xl:!block"}`}>
                      {n.children.map((c) => <NavLeaf key={c.key} n={c} on={activeKey === c.key} badge={badges[c.key]} onSelect={onSelect} nested />)}
                    </ul>
                  </li>
                );
              }
              const keys = [n.key, ...(n.also ?? [])];
              const badge = keys.reduce((m, k) => m + (badges[k] ?? 0), 0);
              return <NavLeaf key={n.key} n={n} on={keys.includes(activeKey)} badge={badge || undefined} onSelect={onSelect} />;
            })}
          </ul>
        </nav>

        <div className="hidden xl:flex items-center gap-2.5 px-4 py-3 border-t border-black/[0.05]">
          <span className="w-7 h-7 rounded-full bg-[linear-gradient(135deg,#6366E0,#050072)] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
            {user.name.slice(0, 1)}
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-gray-900 truncate">{user.name}</span>
            <span className="block text-[11px] text-gray-500 truncate">{user.role}</span>
          </span>
        </div>
      </aside>

      <main className="min-w-0 mt-4 md:mt-0">{children}</main>

    </div>
  );
}

/** 사이드바 한 줄 — 묶음 안팎이 같은 모양이라 한 곳에서 그린다. */
function NavLeaf({ n, on, badge, onSelect, nested }: { n: ToolNavItem; on: boolean; badge?: number; onSelect: (key: string) => void; nested?: boolean }) {
  const Icon = NAV_ICON[n.icon ?? n.key] ?? IconLayoutGrid;
  /* 폰의 가로 메뉴줄에서 지금 탭이 화면 밖이면 보이게 민다 — 탭이 바뀔 때만 (0929) */
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = btn.current, row = el?.closest("ul.overflow-x-auto") as HTMLElement | null;
    if (!on || !el || !row || window.innerWidth >= 768) return;
    // 처음 그릴 때는 메뉴가 다 안 채워져 밀 거리가 없다 — 자리 잡는 동안 몇 번 더 맞춘다.
    const center = () => {
      const x = el.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      row.scrollLeft = Math.max(0, x - row.clientWidth / 2 + el.clientWidth / 2);
    };
    const timers = [0, 150, 600, 1500].map((ms) => setTimeout(center, ms));
    return () => timers.forEach(clearTimeout);
  }, [on]);
  return (
    <li className="shrink-0 md:shrink">
      {n.sepBefore && <div className="hidden md:block h-px bg-black/[0.06] my-1.5 mx-2" aria-hidden="true" />}
      <button
        type="button"
        onClick={() => onSelect(n.key)}
        aria-current={on ? "page" : undefined}
        ref={btn}
        title={n.label}
        className={`relative w-full flex items-center gap-2.5 md:max-xl:justify-center md:max-xl:px-0 h-9 px-3 rounded-[10px] text-[13px] font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 touch-manipulation ${focusRing} ${
          on ? (ACCENT[n.key] ?? ACCENT_DEFAULT) : "text-gray-600 hover:bg-navy/[0.05] hover:text-gray-900"
        }`}
      >
        <Icon size={nested ? 16 : 18} stroke={1.75} className={on ? "text-white/90" : "text-gray-400"} aria-hidden="true" />
        {/* 768~1199px 에서는 아이콘 줄로 접는다 — 본문 폭을 지킨다. 이름은 스크린리더 · 툴팁으로 남긴다 */}
        <span className="md:max-xl:sr-only">{n.label}</span>
        {badge ? <span className={`ml-auto md:max-xl:ml-0 md:max-xl:absolute md:max-xl:top-0.5 md:max-xl:right-0.5 md:max-xl:min-w-[16px] md:max-xl:h-4 md:max-xl:px-1 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${on ? "bg-white/20 text-white" : "bg-red-50 text-red-600"}`} aria-label={`${badge}건`}>{badge}</span> : null}
      </button>
    </li>
  );
}
