"use client";

import type { ReactNode } from "react";
import { add, md, mk, mon, TEAM, type Road, type TeamKey } from "@/lib/teamroad";
import { magLine, type CampNow, type MagPost, type TopUse } from "@/lib/home";
import { Dot, until } from "../roadmap/parts";

const nf = new Intl.NumberFormat("ko-KR");

/** 못 읽은 칸은 「–」와 이유. old = 지난번에 본 값 */
export interface Cell { label: string; value: string | undefined; sub: ReactNode; old?: boolean; go: string }
export function NumStrip({ cells, onGo }: { cells: Cell[]; onGo: (t: string) => void }) {
  return (
    <section className="hm-c hm-num sat-glass" aria-label="앱과 계약 숫자">
      {cells.map((c) => <button key={c.label} type="button" onClick={() => onGo(c.go)}><small>{c.label}</small><b className={c.old ? "hm-old" : ""}>{c.value ?? "–"}</b><span>{c.sub}</span></button>)}
    </section>
  );
}

/** 견준 말 — 늘면 초록, 줄면 빨강. 못 견주면 아무 말도 안 한다 */
export function Change({ pct, than }: { pct: number | null | undefined; than: string }) {
  if (pct === null || pct === undefined) return null;
  return pct === 0 ? <>{than}과 같음</> : <>{than}보다 <span className={`!inline ${pct > 0 ? "hm-up" : "hm-dn"}`}>{Math.abs(pct)}% {pct > 0 ? "증가" : "감소"}</span></>;
}

const SHOW: TeamKey[] = ["the", "sal", "dev"];
export function Teams({ road, today, onRoad }: { road: Road; today: string; onRoad: () => void }) {
  const end = add(mon(today), 6), month = mk(end);
  return (
    <section aria-label="팀 상황" className="hm-c hm-tms sat-glass">
      {SHOW.map((k) => {
        const L = road.items.filter((x) => x.team === k && x.st !== "done"), goal = road.goals[`${k}:${month}`];
        const now = L.filter((x) => x.st === "doing" || x.st === "block" || (x.e && x.e <= end)).sort((a, b) => Number(b.st === "block") - Number(a.st === "block") || (a.e || "9").localeCompare(b.e || "9"));
        const ask = L.filter((x) => !x.e).length;
        return (
          <div key={k} className={`hm-tc ${k}`}>
            <h3>{TEAM[k].n}</h3>
            <p className={`hm-gl${goal ? "" : " e"}`}>{goal ? `${+month.slice(5)}월 목표: ${goal}` : `${+month.slice(5)}월 목표를 팀에서 정하는 중`}</p>
            {now.slice(0, 3).map((x) => <button key={x.id} type="button" className="rd-mi" onClick={onRoad}><Dot x={x} /><span>{x.t}<small className={x.st === "block" ? "w" : ""}>{x.st === "block" ? "막힘, " : ""}{x.who.join(", ") || "담당 정하기"}, {x.e ? `${until(x).replace(" 예상", "")}까지${x.fix ? "" : " 예상"}` : "날짜 정하기"}</small></span></button>)}
            {!now.length && <p className="hm-non">이번 주에 걸린 일이 없습니다.</p>}
            <p className="hm-st">{now.length > 3 && <>그 밖에 하는 일 <b>{now.length - 3}</b>, </>}날짜 정할 일 <b>{ask}</b></p>
          </div>
        );
      })}
    </section>
  );
}

export function Partners({ total, paid, unpaid, unbilled, month, bills, free: loose, top, topWhy, why, old, onGo }: {
  /** 담당이 없는 매장 할 일 — 처리는 Astro 에서 */
  free: number;
  total?: number; paid?: number; unpaid?: number; bills?: number; /** 그중 이번 달 청구를 만들지 않은 곳 */ unbilled: number; month: string; top?: TopUse[]; topWhy: string;
  /** 못 읽은 이유 */
  why: string; old: boolean; onGo: (t: string) => void;
}) {
  const free = total !== undefined && paid !== undefined ? total - paid : undefined, dim = old ? "hm-old" : "";
  return (
    <section aria-labelledby="h-pt" className="hm-c sat-glass">
      <div className="hm-h"><h2 id="h-pt">파트너 현황</h2><button type="button" className="hm-lk" onClick={() => onGo("astro-home")}>Astro 열기</button></div>
      <div className="hm-pt"><b className={dim}>{total === undefined ? "–" : `${total}곳`}</b><span>{total === undefined ? why : "계약한 매장"}</span></div>
      {total !== undefined && free !== undefined && <>
        <div className="hm-bar" role="img" aria-label={`유료 ${paid}곳, 무료 ${free}곳`}><i style={{ width: `${total ? (paid! / total) * 100 : 0}%` }} /></div>
        <div className="hm-lg"><span><i />유료 <b>{paid}</b></span><span><i className="f" />무료 <b>{free}</b></span></div>
      </>}
      <button type="button" className="hm-rw" onClick={() => onGo("astro-billing")}><span>입금 확인할 곳{unbilled > 0 && <small>{unbilled}곳은 {month} 청구를 아직 만들지 않았습니다</small>}</span><b>{unpaid === undefined ? "–" : `${unpaid}곳`}</b></button>
      <button type="button" className="hm-rw" onClick={() => onGo("astro-tax")}><span>계산서 보낼 곳</span><b>{bills === undefined ? "–" : `${bills}곳`}</b></button>
      {loose > 0 && <button type="button" className="hm-rw" onClick={() => onGo("astro-home")}><span>담당이 없는 매장 할 일</span><b>{loose}곳</b></button>}
      {total !== undefined && (unpaid === undefined || bills === undefined) && <p className="hm-non !pt-0">청구를 읽지 못했습니다.</p>}
      <div className="hm-rw"><span>이번 달 많이 쓴 매장 세 곳</span></div>
      {top?.length ? <ol className="hm-top">{top.map((t) => <li key={t.id}><span>{t.name}</span><em>{nf.format(t.n)}번</em></li>)}</ol> : <p className="hm-non !pt-0">{top ? "이번 달에 쓴 매장이 아직 없습니다." : topWhy}</p>}
    </section>
  );
}

export interface MagNum { label: string; value?: number; sub: ReactNode; old?: boolean }
export interface Flow { values: number[]; from: string; to: string; label: string }
export function Magazine({ nums, flow, posts, usual, why, old, onGo }: { nums: MagNum[]; flow?: Flow; posts?: MagPost[]; usual?: number; why: string; old: boolean; onGo: (t: string) => void }) {
  const max = Math.max(1, ...(posts ?? []).map((p) => p.reach ?? 0)), line = posts && magLine(posts, usual);
  return (
    <section aria-labelledby="h-mg" className="hm-c sat-glass">
      <div className="hm-h"><h2 id="h-mg">매거진 인사이트</h2><button type="button" className="hm-lk" onClick={() => onGo("satellite")}>Papillon 열기</button></div>
      <div className="hm-mz">
        <div className="hm-kv">{nums.map((n) => <div key={n.label}>{n.label}<b className={n.old ? "hm-old" : ""}>{n.value === undefined ? "–" : nf.format(n.value)}</b><span>{n.sub}</span></div>)}</div>
        {flow && <Spark flow={flow} />}
      </div>
      {posts?.length ? <div className={`hm-ps ${old ? "hm-old" : ""}`}>{posts.map((p) => (
        <div key={p.url || p.title} className="hm-po">
          <a href={p.url || undefined} target="_blank" rel="noopener noreferrer"><b>{p.title}</b><small>{md(p.day)}</small></a>
          <i aria-hidden="true">{p.reach !== undefined && <u className={usual !== undefined && p.reach < usual ? "lo" : ""} style={{ width: `${Math.max(3, (p.reach / max) * 100)}%` }} />}</i>
          <em>도달 {p.reach === undefined ? "–" : nf.format(p.reach)}</em><em>저장 {p.saved === undefined ? "–" : nf.format(p.saved)}</em>
        </div>
      ))}</div> : <p className="hm-non">{posts ? "최근 글이 없습니다." : why}</p>}
      {posts?.length ? line ? <p className="hm-nx !mt-1">{line}</p> : posts.every((p) => p.reach === undefined) ? <p className="hm-nx !mt-1">글마다의 도달을 읽지 못했습니다.</p> : null : null}
    </section>
  );
}

function Spark({ flow: { values, from, to, label } }: { flow: Flow }) {
  const w = 520, h = 74, lo = Math.min(...values), hi = Math.max(...values), span = Math.max(1, hi - lo);
  const x = (i: number) => 6 + (i * (w - 12)) / (values.length - 1), y = (v: number) => h - 8 - ((v - lo) / span) * (h - 18);
  const p = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg className="hm-sp" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`${label}, ${nf.format(values[0])}에서 ${nf.format(values[values.length - 1])}`}>
        <polygon points={`${x(0)},${h} ${p} ${x(values.length - 1)},${h}`} fill="var(--peri)" opacity=".12" />
        <polyline points={p} fill="none" stroke="var(--peri)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="hm-spx"><span>{from}</span><span>{label}</span><span>{to}</span></div>
    </div>
  );
}

export function Campaigns({ live, next, state, onGo }: { live: CampNow[]; next?: { name: string; start: string }; state: "load" | "ok" | "down"; onGo: (t: string) => void }) {
  return (
    <section aria-labelledby="h-cp" className="hm-c hm-cp sat-glass">
      <h2 id="h-cp">지금 캠페인</h2>
      <ul>
        {live.slice(0, 3).map((c) => <li key={c.name}><b>{c.name}</b><span>{c.left}</span><small>{c.about}</small></li>)}
        {live.length > 3 && <li><small>그 밖에 {live.length - 3}개</small></li>}
        {!live.length && <li><small>{state === "load" ? "읽는 중입니다." : state === "down" ? "캠페인을 읽지 못했습니다." : next ? `지금 하는 캠페인이 없습니다. 다음은 ${next.name}, ${md(next.start)}부터입니다.` : "지금 하는 캠페인이 없습니다."}</small></li>}
      </ul>
      <button type="button" className="hm-lk" onClick={() => onGo("campaign")}>Campaign 열기</button>
    </section>
  );
}
