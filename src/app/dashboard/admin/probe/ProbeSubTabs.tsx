"use client";

import { focusRing } from "../_shared/ui";
import type { ProbeGroup } from "./nav";

/**
 * 묶음 안 화면 고르기 — 사이드바 한 칸(매장 · 사용자 …) 안의 화면을 본문 위에서 고른다 (1130).
 * 화면 안의 거름 단추(알약 모양)와 헷갈리지 않게 밑줄 탭으로 그린다. 화면이 하나뿐인 묶음은 그리지 않는다.
 */
export default function ProbeSubTabs({ group, active, badges = {}, onSelect }: {
  group: ProbeGroup | undefined;
  active: string;
  badges?: Record<string, number>;
  onSelect: (tab: string) => void;
}) {
  if (!group || group.items.length < 2) return null;
  return (
    <nav aria-label={`${group.label} 화면`} className="mb-5 border-b border-black/[0.07]">
      <ul className="flex gap-1 overflow-x-auto -mb-px">
        {group.items.map((it) => {
          const on = it.tab === active;
          const n = badges[it.tab];
          return (
            <li key={it.tab} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(it.tab)}
                aria-current={on ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 h-10 px-3 border-b-2 text-[13px] font-semibold whitespace-nowrap touch-manipulation transition-colors duration-150 ${focusRing} ${
                  on ? "border-navy text-navy [:root[data-theme=dark]_&]:border-[#9A9CF2]" : "border-transparent text-gray-500 hover:text-gray-900"
                }`}
              >
                {it.label}
                {n ? <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center bg-red-50 text-red-600" aria-label={`${n}건`}>{n}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
