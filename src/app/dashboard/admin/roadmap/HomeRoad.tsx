"use client";

import { mon, add } from "@/lib/teamroad";
import { focusRing, todayLocal } from "../_shared/ui";
import { Axis } from "./AllView";
import { useRoad } from "./useRoad";
import "./roadmap.css";

/** 홈에 두는 짧은 판 — 방향 한 줄, 준비하는 것, 지금 볼 숫자. 고치기는 로드맵에서. 아직 연결 전이면 자리를 차지하지 않는다 */
export default function HomeRoad({ onGo }: { onGo: (t: string) => void }) {
  const { road } = useRoad(60000);
  if (!road) return null;
  const today = todayLocal(), end = add(mon(today), 6), go = () => onGo("roadmap");
  const live = road.items.filter((x) => x.st !== "done"), block = live.filter((x) => x.st === "block").length, week = live.filter((x) => x.e && x.e <= end).length;
  return (
    <section aria-labelledby="h-road" className="rd sat-glass mt-4 rounded-[16px] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="h-road" className="text-[15px] font-bold text-gray-900">팀 로드맵 <span className="ml-1 text-[12px] font-medium text-gray-500">이번 주까지 {week}건{block ? <>, <b className="text-red-700">막힘 {block}</b></> : null}{road.me.boss && road.appr_n ? <>, <b className="text-navy">결재 {road.appr_n}</b></> : null}</span></h2>
        <button type="button" onClick={go} className={`shrink-0 text-[12.5px] font-semibold text-navy hover:underline rounded ${focusRing}`}>로드맵 열기</button>
      </div>
      {road.dir.all && <p className="mt-1.5 mb-3 text-[17px] font-bold leading-snug tracking-[-0.02em] text-gray-900 break-keep">{road.dir.all}</p>}
      <Axis road={road} today={today} onFlow={go} />
    </section>
  );
}
