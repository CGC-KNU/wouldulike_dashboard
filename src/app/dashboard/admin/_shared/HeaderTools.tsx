"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IconArrowLeft, IconArrowRight, IconSearch } from "@tabler/icons-react";

/**
 * 위쪽 줄 가운데 — 슬랙처럼 ‹ › · 검색 (1121 민열님). 「리브라에게 물어보기」는 뺐다(1218 민열님: 굳이 필요 없음).
 *
 * 위쪽 줄(AdminHeader)은 레이아웃에 있어서 지금 어느 툴 · 어느 탭인지 모른다. 그래서 줄에는 빈 자리(#sat-header-center)만 두고,
 * 상태를 아는 page 가 이 묶음을 그 자리에 꽂는다(portal).
 *   ‹ › — 브라우저 뒤로 · 앞으로. 툴 · 탭을 옮길 때마다 주소가 기록되므로(page.syncUrl) 그대로 먹는다.
 *   검색 — 누르면(또는 ⌘K) 화면 · 파트너 매장 · 후보를 찾는 창(CommandPalette)이 열린다. `satellite:search` 이벤트로 연다.
 */
export default function HeaderTools() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById("sat-header-center")); }, []);
  if (!slot) return null;

  const ghost = "w-7 h-7 rounded-md grid place-items-center text-white/60 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60";

  return createPortal(
    <div className="flex items-center justify-end gap-1.5 w-full max-w-[720px] min-w-0">
      <div className="hidden md:flex items-center gap-0.5 shrink-0">
        <button type="button" onClick={() => history.back()} aria-label="뒤로" title="뒤로" className={ghost}><IconArrowLeft size={17} stroke={2} aria-hidden="true" /></button>
        <button type="button" onClick={() => history.forward()} aria-label="앞으로" title="앞으로" className={ghost}><IconArrowRight size={17} stroke={2} aria-hidden="true" /></button>
      </div>
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("satellite:search"))} aria-label="검색 — 화면 · 매장 · 후보"
        className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center gap-2 text-left text-[12.5px] text-white/55 hover:text-white hover:bg-white/10 md:shrink md:w-auto md:flex-1 md:min-w-0 md:h-7 md:justify-start md:rounded-md md:px-2.5 md:text-white/70 md:bg-white/[0.14] md:hover:bg-white/[0.2] md:border md:border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
        <IconSearch stroke={2} aria-hidden="true" className="shrink-0 w-4 h-4 md:w-3.5 md:h-3.5" />
        <span className="hidden md:inline truncate">세틀라이트에서 검색 — 화면 · 매장 · 후보</span>
        <kbd className="ml-auto hidden md:inline text-[10.5px] font-semibold text-white/55">⌘K</kbd>
      </button>
    </div>,
    slot,
  );
}
