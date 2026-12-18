"use client";

import { useEffect, useRef, useState } from "react";
import { IconHome, IconLayoutGrid, IconX } from "@tabler/icons-react";
import { TOOLS, slackUrl } from "@/lib/satellite";
import { AppIcon, orderApps, TOP_APPS, WORK_APPS, type AppItem } from "./apps";
import LibraHelp from "./LibraHelp";
import { focusRing } from "./ui";

/**
 * 폰 아래 바 (1218 민열님: "모바일 기준 하단에 레일 일부분이나 앱 목록 볼 수 있는 버튼").
 *
 *   홈 · 자주 쓰는 앱 셋 · 앱(전체 목록)
 *
 * 왼쪽 레일이 안 뜨는 폭(768px 미만)에서만. 메인 · 툴 어디서든 같은 자리라 메인의 「바로 가기」와
 * 툴 안의 옛 도크(앱 아홉 개가 가로로 밀리던 것)를 둘 다 대신한다.
 * 지금 앱이 셋 안에 없으면 셋째 칸이 지금 앱으로 바뀐다 — 어디 있는지 늘 보이게.
 */
const PINS = ["astro", "papillon", "campaign"];

export default function AppBar({ items, active, onHome, onSelect, badge }: {
  items: AppItem[]; active: string | null; onHome: () => void; onSelect: (key: string) => void; badge?: (key: string) => number;
}) {
  const [open, setOpen] = useState(false);
  const [libra, setLibra] = useState(false);
  const top = orderApps(items, TOP_APPS);
  const work = orderApps(items, WORK_APPS);
  const all = [...top, ...work];

  let pins = PINS.flatMap((k) => all.filter((a) => a.key === k));
  const here = all.find((a) => a.key === active);
  if (here && !pins.some((p) => p.key === here.key)) pins = [...pins.slice(0, 2), here];

  const pick = (key: string) => { setOpen(false); onSelect(key); };

  return (
    <>
      <nav aria-label="앱 바꾸기" className="md:hidden fixed inset-x-3 bottom-3 z-30">
        <ul className="mx-auto flex max-w-[440px] items-stretch gap-1 rounded-[24px] border border-white/70 bg-white/85 p-1.5 backdrop-blur-2xl shadow-[0_1px_2px_rgba(16,24,40,0.08),0_20px_40px_-20px_rgba(5,0,114,0.5)]">
          <Slot label="홈" on={active === null} onClick={onHome}><IconHome size={24} stroke={1.9} aria-hidden="true" /></Slot>
          {pins.map((p) => (
            <Slot key={p.key} label={p.name} on={active === p.key} onClick={() => pick(p.key)} count={badge?.(p.key) ?? 0}>
              <AppIcon k={p.key} size={26} surface="light" />
            </Slot>
          ))}
          <Slot label="앱" on={open} onClick={() => setOpen(true)} popup><IconLayoutGrid size={24} stroke={1.9} aria-hidden="true" /></Slot>
        </ul>
      </nav>
      {open && <Sheet top={top} work={work} active={active} badge={badge} onPick={pick} onClose={() => setOpen(false)} onLibra={() => { setOpen(false); setLibra(true); }} />}
      <LibraHelp open={libra} onClose={() => setLibra(false)} channelUrl={slackUrl(TOOLS.libra)} />
    </>
  );
}

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10.5px] font-bold tabular-nums grid place-content-center">{n > 99 ? "99+" : n}</span>;
}

function Slot({ label, on, onClick, count = 0, popup, children }: { label: string; on: boolean; onClick: () => void; count?: number; popup?: boolean; children: React.ReactNode }) {
  return (
    <li className="min-w-0 flex-1">
      <button type="button" onClick={onClick} aria-current={on && !popup ? "page" : undefined} aria-haspopup={popup ? "dialog" : undefined} aria-expanded={popup ? on : undefined}
        className={`flex h-[52px] w-full flex-col items-center justify-center gap-1 rounded-[18px] touch-manipulation transition-[background-color,transform] duration-150 active:scale-[0.97] ${focusRing} ${on ? "bg-navy/[0.08] text-navy" : "text-gray-600"}`}>
        <span className="relative grid h-[26px] place-items-center">{children}<Count n={count} /></span>
        <span className="max-w-full truncate px-0.5 text-[10.5px] font-semibold leading-none">{label}</span>
      </button>
    </li>
  );
}

/** 앱 전체 목록 — 레일과 같은 순서 */
function Sheet({ top, work, active, badge, onPick, onClose, onLibra }: {
  top: AppItem[]; work: AppItem[]; active: string | null; badge?: (key: string) => number;
  onPick: (key: string) => void; onClose: () => void; onLibra: () => void;
}) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    // 창을 넓히면 레일이 대신한다 — 목록만 덩그러니 남지 않게 닫는다
    const wide = window.matchMedia("(min-width: 768px)");
    wide.addEventListener("change", onClose);
    document.addEventListener("keydown", key);
    return () => { wide.removeEventListener("change", onClose); document.removeEventListener("keydown", key); back?.focus?.({ preventScroll: true }); };
    // 열릴 때 한 번만 — 뒤에서 화면이 다시 그려져도 초점을 다시 뺏지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const grid = (apps: AppItem[]) => (
    <ul className="grid grid-cols-4 gap-y-3">
      {apps.map((a) => (
        <li key={a.key}>
          <button type="button" onClick={() => onPick(a.key)} aria-current={active === a.key ? "page" : undefined}
            className={`flex w-full flex-col items-center gap-1.5 rounded-[16px] py-2 touch-manipulation transition-transform duration-150 active:scale-[0.97] ${focusRing} ${active === a.key ? "bg-navy/[0.08]" : ""}`}>
            <span className="relative"><AppIcon k={a.key} size={46} surface="light" /><Count n={badge?.(a.key) ?? 0} /></span>
            <span className="text-[12px] font-semibold leading-tight text-gray-800">{a.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="md:hidden fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label="앱 목록">
      <button type="button" tabIndex={-1} aria-label="닫기" onClick={onClose} className="absolute inset-0 cursor-default bg-gray-900/25 backdrop-blur-[2px] animate-[scrim-in_200ms_ease-out] motion-reduce:animate-none" />
      <div className="relative max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-white px-4 pb-6 pt-4 shadow-[0_-8px_40px_-12px_rgba(16,24,40,0.25)] animate-[slideover-in_220ms_cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none">
        <div className="mb-2 flex items-center justify-between pl-2">
          <h2 className="text-[17px] font-bold text-gray-900">앱</h2>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="닫기" className={`grid h-10 w-10 place-items-center rounded-full text-gray-500 ${focusRing}`}><IconX size={20} aria-hidden="true" /></button>
        </div>
        {top.length > 0 && grid(top)}
        {top.length > 0 && work.length > 0 && <div aria-hidden="true" className="mx-2 my-3 h-px bg-black/[0.06]" />}
        {grid(work)}
        <button type="button" onClick={onLibra} className={`mt-4 h-11 w-full rounded-[14px] bg-libra/10 text-[13.5px] font-semibold text-libra-deep ${focusRing}`}>{TOOLS.libra.name} 사용법</button>
      </div>
    </div>
  );
}
