"use client";

import { useEffect, useMemo, useState } from "react";
import { IconAlertTriangle, IconCheck, IconFlag, IconLayoutGrid, IconTimeline } from "@tabler/icons-react";
import { fetchJson } from "./fetchJson";
import LibraAdvice from "./LibraAdvice";
import { SlideOver, agoLabel, focusRing } from "./ui";

/**
 * 유스타티아 로드맵 — 메인 맨 아래, 업무 대시보드 자리 (1216 민열님: 「업무 대시보드 지우고 유스타티아 로드맵으로 대체, 리브라 앱과 동기화」).
 *
 * 정본은 리브라 data/roadmap.json(유스타티아 탭). 리브라가 바뀔 때마다 백엔드 `home:roadmap` 에 통째로 올리고(core/eus_push.py),
 * 여기는 읽기만 한다. 날짜 · 진행 상태라 이 공개 저장소에는 내용이 없다.
 * 모양은 리브라 화면과 같다 — 두 갈래(a 점주 운영 툴 · b 캠퍼스 라이프 플랫폼) × 지금 · 다음 · 그다음, 그리고 타임라인.
 * 타임라인 축은 리브라와 같은 기준: 0 = 2026년 12월 1일, 1칸 = 한 달, 13칸(27년 12월 말까지).
 */

type Phase = "now" | "next" | "later";
type St = "done" | "doing" | "plan" | "check";
interface Item {
  id: string; ph: Phase; pri?: number; short: string; meta?: string; label?: string; st?: St;
  type?: "bar" | "ms"; s?: number; e?: number; ms?: number; steps?: string[]; done?: number;
  when?: string; check?: boolean; q?: string; note?: string; upd?: string;
}
interface Lane { name?: string; short?: string; lat?: string; sub?: string; items: Item[] }
interface Doc { roadmap?: { a: Lane; b: Lane }; nextMilestones?: { iso: string; d: string; t: string }[]; pending?: string[]; updated?: string; synced_at?: string }

const PHASES: { k: Phase; ko: string; sub: string }[] = [
  { k: "now", ko: "지금", sub: "12~2월" },
  { k: "next", ko: "다음", sub: "1학기" },
  { k: "later", ko: "그다음", sub: "하반기" },
];
const ST: Record<St, { ko: string; cls: string }> = {
  done: { ko: "끝남", cls: "bg-emerald-500/10 text-emerald-800" },
  doing: { ko: "진행 중", cls: "bg-navy/[0.07] text-navy" },
  plan: { ko: "계획", cls: "bg-black/[0.04] text-gray-600" },
  check: { ko: "확인 필요", cls: "bg-amber-500/15 text-amber-800" },
};
const BASE = { y: 2026, m: 11 }; // 2026년 12월(0부터 세는 달) — 리브라 eus2.js MONTHS 와 같다
const SPAN = 13;
const MONTHS = ["12", "27·1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
const AXIS: [number, number, string, string][] = [[0, 3, "NUNC", "지금 · 방학"], [3, 7, "I", "1학기 3~6월"], [7, 13, "II", "하반기 7~12월"]];
const LANES = ["a", "b"] as const;

function todayPos(now = new Date()): number {
  const months = (now.getFullYear() - BASE.y) * 12 + (now.getMonth() - BASE.m);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return months + (now.getDate() - 1) / days;
}
const pct = (x: number) => `${(Math.max(0, Math.min(SPAN, x)) / SPAN) * 100}%`;

export default function RoadmapBoard() {
  const [doc, setDoc] = useState<Doc | null | undefined>(undefined);
  const [view, setView] = useState<"grid" | "time">("grid");
  const [pick, setPick] = useState<{ lane: (typeof LANES)[number]; it: Item } | null>(null);
  useEffect(() => { fetchJson<Doc>("/api/roadmap").then(setDoc); }, []);
  const road = doc?.roadmap;
  const nowCount = road ? LANES.reduce((n, k) => n + road[k].items.filter((x) => x.ph === "now").length, 0) : 0;

  return (
    <section aria-labelledby="h-road" className="mt-8">
      <div className="flex items-end justify-between gap-3 mb-3 flex-wrap">
        <div>
          <p className="text-[11px] font-bold tracking-[0.14em] text-periwinkle">ROADMAP · 유스타티아</p>
          <h2 id="h-road" className="text-[18px] font-bold text-gray-900 tracking-[-0.015em] mt-0.5">
            로드맵 {road && <span className="ml-1.5 align-middle text-[12px] font-semibold text-navy bg-navy/[0.07] rounded-full px-2 py-0.5">지금 {nowCount}</span>}
          </h2>
          <p className="text-[12px] text-gray-500 mt-0.5">리브라 유스타티아 로드맵과 같은 내용입니다. 리브라에서 바뀌면 여기도 따라 바뀝니다. 항목을 누르면 자세히 봅니다.</p>
        </div>
        <div className="flex items-center gap-2">
          {(doc?.updated || doc?.synced_at) && <span className="text-[11.5px] text-gray-400">{doc?.updated ? `${doc.updated.slice(5)} 수정` : `${agoLabel(doc?.synced_at)} 동기화`}</span>}
          <div role="tablist" aria-label="로드맵 보기" className="inline-flex rounded-full bg-black/[0.05] p-0.5">
            {([["grid", "단계", IconLayoutGrid], ["time", "타임라인", IconTimeline]] as const).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={view === k} type="button" onClick={() => setView(k)}
                className={`h-8 px-3 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1 ${focusRing} ${view === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>
                <Icon size={14} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {doc === null && <p className="mb-2 text-[12px] text-red-600">로드맵을 읽지 못했습니다 — 새로고침해 주세요.</p>}

      {doc?.nextMilestones?.length ? (
        <ol aria-label="다음 마일스톤" className="mb-2.5 flex flex-wrap gap-1.5">
          {doc.nextMilestones.map((m) => (
            <li key={m.iso + m.t} className="inline-flex items-center gap-1.5 h-8 pl-2 pr-3 rounded-full bg-white/80 border border-white/70 text-[12.5px] text-gray-800">
              <IconFlag size={14} className="text-navy" aria-hidden="true" /><b className="tabular-nums text-navy">{m.d}</b>{m.t}
            </li>
          ))}
        </ol>
      ) : null}

      <div className="rounded-[22px] p-3 sm:p-4 bg-[linear-gradient(160deg,rgba(5,0,114,0.05),rgba(99,102,224,0.08))] border border-white/70 overflow-x-auto">
        {doc === undefined ? <p className="text-[12.5px] text-gray-500 px-1 py-6">읽는 중…</p>
          : !road ? <p className="text-[12.5px] text-gray-500 px-1 py-6">아직 리브라가 로드맵을 올리지 않았습니다.</p>
          : view === "grid" ? <Grid road={road} onPick={(lane, it) => setPick({ lane, it })} />
          : <Timeline road={road} onPick={(lane, it) => setPick({ lane, it })} />}
      </div>

      {doc?.pending?.length ? (
        <div className="mt-3 rounded-[18px] bg-white/70 border border-white/70 px-4 py-3">
          <p className="text-[12.5px] font-bold text-gray-700 inline-flex items-center gap-1.5"><IconAlertTriangle size={15} className="text-amber-600" aria-hidden="true" />확인 대기 {doc.pending.length}</p>
          <ul className="mt-1.5 space-y-1">{doc.pending.map((p, i) => <li key={i} className="text-[12.5px] text-gray-700 leading-snug">· {p}</li>)}</ul>
        </div>
      ) : null}

      <LibraAdvice />

      <SlideOver open={Boolean(pick)} onClose={() => setPick(null)} width="md"
        title={pick ? pick.it.label || pick.it.short : ""}
        subtitle={pick && road ? `${road[pick.lane].name ?? ""} · ${PHASES.find((p) => p.k === pick.it.ph)?.ko ?? ""}` : ""}>
        {pick && <ItemPanel it={pick.it} />}
      </SlideOver>
    </section>
  );
}

function LaneHead({ lane, k }: { lane: Lane; k: string }) {
  return (
    <div className="relative overflow-hidden rounded-[16px] text-white px-4 py-3 bg-[linear-gradient(150deg,#1512a3_0%,#050072_100%)] shadow-[0_14px_30px_-20px_rgba(5,0,114,0.8)]">
      <span aria-hidden="true" className="absolute -right-2 -bottom-5 text-[64px] font-black leading-none text-white/[0.07] uppercase">{k}</span>
      {lane.lat && <p className="text-[11px] font-bold tracking-[0.14em] text-[#B9BBF5]">{lane.lat}</p>}
      <p className="text-[15px] font-bold leading-snug mt-0.5">{lane.name}</p>
      {lane.sub && <p className="text-[12px] text-white/70 mt-0.5">{lane.sub}</p>}
    </div>
  );
}

function Grid({ road, onPick }: { road: { a: Lane; b: Lane }; onPick: (lane: (typeof LANES)[number], it: Item) => void }) {
  return (
    <div className="min-w-[760px] grid grid-cols-[96px_repeat(2,minmax(0,1fr))] gap-2.5">
      <div />
      {LANES.map((k) => <LaneHead key={k} k={k} lane={road[k]} />)}
      {PHASES.map((p) => (
        <Row key={p.k} p={p} road={road} onPick={onPick} />
      ))}
    </div>
  );
}

function Row({ p, road, onPick }: { p: (typeof PHASES)[number]; road: { a: Lane; b: Lane }; onPick: (lane: (typeof LANES)[number], it: Item) => void }) {
  return (
    <>
      <div className="px-2 py-2">
        <p className={`text-[14px] font-bold ${p.k === "now" ? "text-navy" : "text-gray-700"}`}>{p.ko}</p>
        <p className="text-[11px] text-gray-500">{p.sub}</p>
      </div>
      {LANES.map((k) => {
        const its = road[k].items.filter((x) => x.ph === p.k).sort((x, y) => (x.pri ?? 9) - (y.pri ?? 9));
        return (
          <ul key={k} className={`rounded-[16px] p-2 grid gap-1.5 content-start ${p.k === "now" ? "bg-white/70 border border-white/70" : "bg-white/40"}`}>
            {its.length === 0 ? <li className="text-[11.5px] text-gray-400 px-2 py-1.5">—</li> : its.map((it) => (
              <li key={it.id}><ItemCard it={it} strong={p.k === "now"} onClick={() => onPick(k, it)} /></li>
            ))}
          </ul>
        );
      })}
    </>
  );
}

function ItemCard({ it, strong, onClick }: { it: Item; strong: boolean; onClick: () => void }) {
  const st = ST[it.st ?? "plan"] ?? ST.plan;
  const steps = it.steps?.length ?? 0;
  return (
    <button type="button" onClick={onClick}
      className={`w-full text-left rounded-[12px] bg-white/85 border border-white/70 px-3 py-2 hover:border-navy/20 hover:-translate-y-px transition-[transform,border-color] duration-150 ${focusRing} ${it.st === "done" ? "opacity-70" : ""}`}>
      <span className="flex items-center gap-1.5 min-w-0">
        <span className={`text-[13.5px] font-semibold text-gray-900 truncate ${it.st === "done" ? "line-through decoration-gray-400" : ""}`}>{it.short}</span>
        {it.check && <span title="확인 필요" className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
        <span className={`ml-auto shrink-0 text-[10.5px] font-semibold rounded-full px-1.5 py-0.5 ${st.cls}`}>{st.ko}</span>
      </span>
      {(strong || it.meta) && (
        <span className="mt-0.5 flex items-center gap-2 text-[11.5px] text-gray-500 min-w-0">
          <span className="truncate">{it.meta}</span>
          {steps > 0 && (
            <span className="ml-auto shrink-0 inline-flex items-center gap-0.5" aria-label={`${it.done ?? 0}/${steps}단계`}>
              {it.steps!.map((_, i) => <span key={i} className={`w-3 h-1 rounded-full ${i < (it.done ?? 0) ? "bg-navy" : "bg-black/[0.08]"}`} />)}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function Timeline({ road, onPick }: { road: { a: Lane; b: Lane }; onPick: (lane: (typeof LANES)[number], it: Item) => void }) {
  const today = useMemo(() => todayPos(), []);
  return (
    <div className="min-w-[880px]">
      <div className="grid grid-cols-[168px_minmax(0,1fr)] gap-2">
        <div />
        <div className="relative h-11">
          {AXIS.map(([s, e, b, t]) => (
            <span key={b} className="absolute top-0 h-5 px-2 rounded-full bg-white/70 text-[11px] text-gray-600 truncate leading-5" style={{ left: pct(s), width: `calc(${pct(e - s)} - 4px)` }}>
              <b className="text-navy mr-1">{b}</b>{t}
            </span>
          ))}
          {MONTHS.map((m, i) => (
            <span key={i} className={`absolute top-6 text-[10.5px] tabular-nums -translate-x-1/2 ${i === 1 ? "font-bold text-navy" : "text-gray-500"}`} style={{ left: pct(i + 0.5) }}>{m}</span>
          ))}
        </div>
      </div>
      {LANES.map((k) => {
        const its = [...road[k].items].sort((x, y) => (x.s ?? x.ms ?? 0) - (y.s ?? y.ms ?? 0));
        return (
          <div key={k} className="mt-2">
            <p className="text-[12px] font-bold text-navy px-1 mb-1">{road[k].lat && <span className="tracking-[0.12em] mr-1.5">{road[k].lat}</span>}{road[k].name}</p>
            <div className="grid grid-cols-[168px_minmax(0,1fr)] gap-x-2 gap-y-1 rounded-[16px] bg-white/60 border border-white/70 p-2">
              {its.map((it) => {
                const st = it.st ?? "plan";
                const s = it.s ?? it.ms ?? 0;
                const e = it.type === "ms" ? s : it.e ?? s + 0.5;
                // 막대 위 글(1216 민열님 「왜 글이 안 보여」) — 설명(meta), 없으면 시기(when). 넓은 막대는 안에, 좁으면 옆에(끝 쪽이면 왼쪽에)
                const text = it.meta || it.when || "";
                const inside = it.type !== "ms" && e - s >= 2.5;
                const tone = st === "done" ? "bg-emerald-500/70" : st === "doing" ? "bg-navy" : st === "check" ? "bg-amber-500/25 border border-dashed border-amber-600" : "bg-navy/25";
                return (
                  <div key={it.id} className="contents">
                    <button type="button" onClick={() => onPick(k, it)} className={`text-left text-[12.5px] font-semibold text-gray-800 truncate rounded px-1 hover:text-navy ${focusRing}`} title={it.label || it.short}>{it.short}</button>
                    <button type="button" onClick={() => onPick(k, it)} aria-label={`${it.short} · ${it.when ?? ""}`} className={`relative h-7 rounded ${focusRing}`}>
                      {MONTHS.map((_, i) => <span key={i} aria-hidden="true" className="absolute top-0 bottom-0 border-l border-black/[0.05]" style={{ left: pct(i) }} />)}
                      {it.type === "ms"
                        ? <span className={`absolute top-1/2 w-3 h-3 rotate-45 -translate-x-1/2 -translate-y-1/2 ${tone}`} style={{ left: pct(s) }} />
                        : <span className={`absolute top-1 bottom-1 rounded-full overflow-hidden ${tone}`} style={{ left: pct(s), width: pct(Math.max(0.15, e - s)) }}>
                            {typeof it.ms === "number" && <span className="absolute top-1/2 w-2 h-2 rotate-45 -translate-x-1/2 -translate-y-1/2 bg-white border border-navy" style={{ left: `${((it.ms - s) / Math.max(0.15, e - s)) * 100}%` }} />}
                            {text && inside && <span className={`absolute inset-0 flex items-center pl-3 pr-2 text-[11.5px] font-semibold truncate ${st === "doing" || st === "done" ? "text-white" : "text-gray-800"}`}>{text}</span>}
                          </span>}
                      {text && !inside && (
                        <span className="absolute top-0 bottom-0 flex items-center text-[11.5px] font-medium text-gray-600 whitespace-nowrap"
                          style={e <= 9.5 ? { left: `calc(${pct(e)} + ${it.type === "ms" ? 12 : 8}px)` } : { right: `calc(100% - ${pct(s)} + ${it.type === "ms" ? 12 : 8}px)` }}>{text}</span>
                      )}
                      <span aria-hidden="true" className="absolute top-0 bottom-0 w-px bg-red-500/70" style={{ left: pct(today) }} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="mt-2 text-[11px] text-gray-500 flex flex-wrap gap-x-3 gap-y-1 px-1">
        <span className="inline-flex items-center gap-1"><span className="w-4 h-2 rounded-full bg-navy" />진행 중</span>
        <span className="inline-flex items-center gap-1"><span className="w-4 h-2 rounded-full bg-navy/25" />계획</span>
        <span className="inline-flex items-center gap-1"><span className="w-4 h-2 rounded-full bg-amber-500/25 border border-dashed border-amber-600" />확인 필요</span>
        <span className="inline-flex items-center gap-1"><span className="w-4 h-2 rounded-full bg-emerald-500/70" />끝남</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rotate-45 bg-navy" />마일스톤</span>
        <span className="inline-flex items-center gap-1"><span className="w-px h-3 bg-red-500/70" />오늘</span>
      </p>
    </div>
  );
}

function ItemPanel({ it }: { it: Item }) {
  const st = ST[it.st ?? "plan"] ?? ST.plan;
  const steps = it.steps ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`text-[12px] font-semibold rounded-full px-2 py-0.5 ${st.cls}`}>{st.ko}</span>
        {it.when && <span className="text-[12px] font-semibold text-gray-700 bg-black/[0.04] rounded-full px-2 py-0.5">{it.when}</span>}
        {it.meta && <span className="text-[12px] text-gray-600">{it.meta}</span>}
      </div>
      {steps.length > 0 && (
        <div>
          <p className="text-[11.5px] font-bold text-gray-500 mb-1.5">단계 · {it.done ?? 0}/{steps.length}</p>
          <ol className="space-y-1.5">
            {steps.map((s, i) => {
              const done = i < (it.done ?? 0);
              return (
                <li key={i} className="flex items-center gap-2 text-[13.5px] text-gray-800">
                  <span className={`w-5 h-5 rounded-full grid place-items-center shrink-0 text-[11px] font-bold ${done ? "bg-navy text-white" : "bg-black/[0.05] text-gray-500"}`}>{done ? <IconCheck size={12} stroke={3} aria-hidden="true" /> : i + 1}</span>
                  <span className={done ? "text-gray-500" : ""}>{s}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {it.q && (
        <div className="rounded-[14px] bg-amber-500/10 px-3.5 py-2.5">
          <p className="text-[11.5px] font-bold text-amber-800 mb-0.5">확인 필요</p>
          <p className="text-[13px] text-gray-800">{it.q}</p>
        </div>
      )}
      {it.note && <div><p className="text-[11.5px] font-bold text-gray-500 mb-1">메모</p><p className="text-[13.5px] text-gray-800 leading-relaxed">{it.note}</p></div>}
      <p className="text-[11.5px] text-gray-400">고치는 곳은 리브라 유스타티아 탭입니다{it.upd ? ` · 마지막 수정 ${it.upd}` : ""}.</p>
    </div>
  );
}
