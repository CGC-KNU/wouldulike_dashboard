"use client";

import { focusRing } from "../_shared/ui";

/**
 * 캠페인(1213 민열님) — 아윤(Marketing Lead)이 만든 「연간 캠페인 보드」를 세틀라이트 안에서 연다.
 * 캠페인 일정 · 콘셉트 · 매장 · 혜택의 정본은 이 보드 하나(세일즈는 매장 · 쿠폰을 여기에 입력).
 * 보드 자체는 아윤의 GitHub Pages + 공유 DB 라 여기서는 화면만 그대로 띄운다.
 */
export const CAMPAIGN_BOARD_URL = "https://ayun-jeong.github.io/wouldulike-campaign/";

export default function CampaignBoard() {
  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 h-10 px-4 flex items-center justify-between border-b border-black/[0.06] bg-white">
        <p className="text-[12.5px] text-gray-600">
          <b className="text-gray-900">캠페인 보드</b> · 캠페인 일정 · 콘셉트 · 매장 · 혜택은 여기 한 곳에 적어요 (담당 아윤)
        </p>
        <a href={CAMPAIGN_BOARD_URL} target="_blank" rel="noopener noreferrer"
          className={`text-[12.5px] font-semibold text-navy hover:underline ${focusRing}`}>새 창에서 열기</a>
      </div>
      <iframe src={CAMPAIGN_BOARD_URL} title="연간 캠페인 보드" className="flex-1 w-full border-0 bg-white" />
    </div>
  );
}
