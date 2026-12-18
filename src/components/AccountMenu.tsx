"use client";

import { useEffect, useRef, useState } from "react";
import { BusinessCardButton } from "./BusinessCard";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle/50";

/**
 * 내 계정 — 슬랙 맨 아래 얼굴처럼. 누르면 이름 · 직함, 파트너 화면, 명함, 로그아웃.
 * 레일 맨 아래(rail)와 폰 위쪽 줄(header)이 같이 쓴다. 폰에서는 밝기 전환도 이 안에 있다(1218 — 위쪽 줄이 넘쳐서 겹쳤다).
 */
export default function AccountMenu({ user, placement = "rail", theme, onToggleTheme }: {
  user: { name: string; title?: string | null; role?: string | null }; placement?: "rail" | "header";
  theme?: string; onToggleTheme?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const header = placement === "header";
  const item = `w-full flex items-center gap-2.5 px-3 ${header ? "h-11 text-[14px]" : "h-9 text-[13px]"} font-semibold text-gray-800 hover:bg-navy/[0.05] text-left ${ring}`;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true" aria-label={`내 계정 — ${user.name}`} title={user.name}
        className={`w-8 h-8 rounded-[9px] bg-white text-navy text-[14px] font-bold grid place-items-center ring-2 ring-white/20 hover:ring-white/50 ${ring}`}>
        {(user.name || "?").trim().slice(0, 1)}
      </button>
      {open && (
        <div role="menu" className={`absolute ${header ? "right-0 top-10" : "left-full bottom-0 ml-3"} w-[220px] bg-white rounded-[14px] border border-black/[0.08] shadow-[0_16px_48px_-16px_rgba(5,0,114,0.45)] overflow-hidden z-50 py-1`}>
          <div className="px-3 py-2 border-b border-black/[0.06]">
            <p className="text-[13.5px] font-bold text-gray-900 truncate">{user.name}</p>
            <p className="text-[11.5px] text-gray-500 truncate">{[user.title, user.role].filter(Boolean).join(" · ")}</p>
          </div>
          <a href="/dashboard/owner" role="menuitem" className={item}>파트너 화면으로 보기</a>
          {onToggleTheme && <button type="button" role="menuitem" onClick={() => { onToggleTheme(); setOpen(false); }} className={item}>{theme === "dark" ? "라이트 모드로" : "다크 모드로"}</button>}
          {/* 명함 이스터에그(1002) — 버튼은 아이콘뿐이라 남색 원 안에 두고 글을 옆에 */}
          <div className={`flex items-center gap-1 pl-1.5 pr-3 ${header ? "h-11" : "h-9"} hover:bg-navy/[0.05]`}>
            <span className="rounded-lg bg-navy"><BusinessCardButton /></span>
            <span className="text-[13px] font-semibold text-gray-800">내 명함</span>
          </div>
          <a href="/api/auth/logout" role="menuitem" className={`${item} text-red-600 border-t border-black/[0.06] mt-1`}>로그아웃</a>
        </div>
      )}
    </div>
  );
}
