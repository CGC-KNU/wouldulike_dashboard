"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { add, clashes, diff, md, mk, mon, nextMonth, TEAM, TEAMS, type Item, type ItemPatch, type Road, type TeamKey } from "@/lib/teamroad";
import { Dot, People, SlackLink } from "./parts";

export interface TimelineHandle { today: () => void }
interface Props {
  road: Road; today: string; z: number; team: TeamKey | ""; hit: (x: Item) => boolean; sel: string;
  onOpen: (id: string) => void; onGoal: (t: TeamKey, m: string) => void; onDir: (t: TeamKey) => void; onAsk: () => void; onAdd: (t: TeamKey) => void;
  onMove: (id: string, p: ItemPatch) => void; onHold: (on: boolean) => void;
}

/** 팀별 일정 — 가로가 날짜. 막대를 끌면 옮겨지고 오른쪽 끝을 끌면 기간이 바뀐다. 날짜 없는 일은 끌어다 놓으면 일주일로 놓인다 */
const Timeline = forwardRef<TimelineHandle, Props>(function Timeline({ road, today, z, team, hit, sel, onOpen, onGoal, onDir, onAsk, onAdd, onMove, onHold }, fwd) {
  const stage = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), corner = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(0);
  const { A, N } = useMemo(() => {
    const starts = road.items.filter((x) => x.s).map((x) => x.s).sort(), first = starts[0] && starts[0] < today ? starts[0] : today;
    const a = mon(add(first < add(today, -120) ? add(today, -120) : first, -14));
    const end = [add(today, 365), ...road.items.filter((x) => x.e).map((x) => add(x.e, 60))].sort().at(-1)!;
    return { A: a, N: Math.ceil(Math.min(diff(a, end), 900) / 7) * 7 };
  }, [road.items, today]);
  const X = useCallback((d: string) => diff(A, d) * z, [A, z]);

  useLayoutEffect(() => {
    const el = stage.current!, ro = new ResizeObserver(() => setView(el.clientWidth));
    setView(el.clientWidth); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const goTo = useCallback((d: string) => {
    if (stage.current) stage.current.scrollLeft = Math.max(0, z < 8 ? diff(A, `${mk(d)}-01`) * z : (diff(A, d) - (z > 20 ? 3 : 7)) * z);
  }, [A, z]);
  useImperativeHandle(fwd, () => ({ today: () => goTo(today) }), [goTo, today]);
  // 크기를 바꿔도 보던 날짜에 머문다. 첫 화면은 오늘. 앞쪽 날짜가 늘어나 시작이 바뀌어도 보던 곳은 그대로
  const seen = useRef<{ A: string; z: number } | null>(null);
  useLayoutEffect(() => {
    const el = stage.current!, was = seen.current;
    seen.current = { A, z };
    if (!was) return goTo(today);
    if (was.z !== z) goTo(add(was.A, Math.round(el.scrollLeft / was.z) + (z > 20 ? 3 : 7)));
    else if (was.A !== A) el.scrollLeft += diff(A, was.A) * z;
  }, [A, z, goTo, today]);

  /* ── 끌기: 옮기는 동안은 이 화면에서만 바뀌고, 놓을 때 한 번 보낸다 ── */
  const [ghost, setGhost] = useState<{ id: string; s: string; e: string } | null>(null);
  const drag = useRef<{ x: Item; x0: number; sl: number; end: boolean; d: number } | null>(null);
  const spot = (x: Item, end: boolean, d: number) => ({ id: x.id, s: end ? x.s : add(x.s, d), e: add(x.e, d) });
  const down = (e: React.PointerEvent<HTMLButtonElement>, x: Item) => {
    if (e.button) return;
    drag.current = { x, x0: e.clientX, sl: stage.current!.scrollLeft, end: (e.target as HTMLElement).tagName === "I", d: 0 };
    e.currentTarget.setPointerCapture(e.pointerId); onHold(true);
  };
  const moveTo = (e: React.PointerEvent) => {
    const g = drag.current; if (!g) return;
    let d = Math.round((e.clientX - g.x0 + stage.current!.scrollLeft - g.sl) / z);
    if (g.end) d = Math.max(d, -diff(g.x.s, g.x.e));
    if (d !== g.d) { g.d = d; setGhost(spot(g.x, g.end, d)); }
  };
  const finish = (ok: boolean) => {
    const g = drag.current; if (!g) return;
    drag.current = null; onHold(false); setGhost(null);
    if (!ok) return;
    if (g.d) { const p = spot(g.x, g.end, g.d); onMove(g.x.id, g.end ? { e: p.e } : { s: p.s, e: p.e }); } else onOpen(g.x.id);
  };
  const keys = (e: React.KeyboardEvent, x: Item) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const p = spot(x, e.shiftKey, e.key === "ArrowLeft" ? -1 : 1);
    if (p.e >= p.s) onMove(x.id, e.shiftKey ? { e: p.e } : { s: p.s, e: p.e });
  };
  /* 날짜 없는 일 끌어 놓기 */
  const [drop, setDrop] = useState<{ id: string; d: string } | null>(null);
  const lift = useRef("");
  const dayAt = (cx: number) => {
    const el = stage.current!, x = cx - el.getBoundingClientRect().left - (corner.current?.offsetWidth ?? 0);
    return x < 0 ? "" : add(A, Math.floor((x + el.scrollLeft) / z));
  };

  /* ── 앞뒤로 이어진 일 선 ── */
  const rel = useMemo(() => {
    const x = road.items.find((k) => k.id === sel); if (!x) return null;
    const pairs = [...x.dep.map((i) => [i, x.id]), ...road.items.filter((y) => y.dep.includes(x.id)).map((y) => [x.id, y.id])];
    return pairs.length ? { ids: new Set(pairs.flat()), pairs } : null;
  }, [road.items, sel]);
  const [paths, setPaths] = useState<string[]>([]);
  useLayoutEffect(() => {
    if (!rel || !body.current) { setPaths([]); return; }
    const o = body.current.getBoundingClientRect(), q = (i: string) => body.current!.querySelector(`[data-bar="${CSS.escape(i)}"]`)?.getBoundingClientRect();
    setPaths(rel.pairs.flatMap(([a, b]) => {
      const m = q(a), k = q(b); if (!m || !k) return [];
      const x1 = m.right - o.left, y1 = m.top + 13 - o.top, x2 = k.left - o.left, y2 = k.top + 13 - o.top;
      return [x2 - x1 > 16 ? `M${x1} ${y1}C${x1 + 30} ${y1} ${x2 - 30} ${y2} ${x2 - 2} ${y2}` : `M${x1} ${y1}h10V${(y1 + y2) / 2}H${x2 - 16}V${y2}h14`];
    }));
  }, [rel, road.items, z, A, ghost, team, view, hit]);
  // 고른 막대가 화면 밖이나 고치는 칸 뒤에 있으면 보이는 데로
  useEffect(() => {
    const el = stage.current, b = sel && el?.querySelector(`[data-bar="${CSS.escape(sel)}"]`);
    if (!el || !b || window.innerWidth < 900) return;
    const r = b.getBoundingClientRect(), g = el.getBoundingClientRect(), L = g.left + 300, R = g.right - 430;
    if (r.left < L || Math.min(r.right, r.left + 260) > R) el.scrollLeft += r.left - L - (R - L) * 0.45;
  }, [sel]);

  const months = useMemo(() => {
    const out: { m: string; a: number; b: number }[] = [];
    for (let m = mk(A); diff(A, `${m}-01`) < N; m = nextMonth(m)) out.push({ m, a: Math.max(0, X(`${m}-01`)), b: Math.min(N * z, X(`${nextMonth(m)}-01`)) });
    return out;
  }, [A, N, X, z]);
  const weeks = useMemo(() => (z > 8 ? Array.from({ length: N / 7 }, (_, i) => add(A, i * 7)) : []), [A, N, z]);
  const marks = road.marks.filter((m) => m.d >= A);

  return (
    <div ref={stage} className="rd-stage" style={{ "--W": `${N * z}px`, "--V": `${view}px` } as React.CSSProperties}
      onDragOver={(e) => { const d = lift.current && dayAt(e.clientX); if (d) { e.preventDefault(); if (drop?.d !== d) setDrop({ id: lift.current, d }); } }}
      onDrop={(e) => { const d = dayAt(e.clientX), id = lift.current; lift.current = ""; setDrop(null); if (id && d) { e.preventDefault(); onMove(id, { s: d, e: add(d, 6), fix: false }); } }}>
      <div ref={body} className="rd-bd">
        <div className="rd-bg" aria-hidden="true">
          {months.slice(1).map((m) => <i key={m.m} className="m" style={{ left: m.a }} />)}
          {weeks.map((d) => <i key={d} style={{ left: X(d) }} />)}
          <i className="n" style={{ left: X(today) + z / 2 }} />
          {marks.map((m) => <i key={m.d + m.t} className="f" style={{ left: X(m.d) + z / 2 }} />)}
          {drop && <span className="drop" style={{ left: X(drop.d), width: 7 * z }}><b>{md(drop.d)}부터 {md(add(drop.d, 6))}까지</b></span>}
        </div>
        <div className="rd-hd">
          <div ref={corner} className="c">팀과 할 일</div>
          <div className="x">
            {months.filter((m) => m.b - m.a > 70).map((m, i) => <div key={m.m} className="rd-mo" style={{ left: m.a, width: m.b - m.a }}><span>{i === 0 || m.m.endsWith("-01") ? `${m.m.slice(0, 4)}년 ` : ""}{+m.m.slice(5)}월</span></div>)}
            {weeks.map((d) => <div key={d} className={`rd-wk${d === mon(today) ? " now" : ""}`} style={{ left: X(d) }}>{md(d)}</div>)}
            <div className="rd-fl now" style={{ left: X(today) + z / 2 }}>오늘</div>
            {z > 8 && marks.map((m) => <div key={m.d + m.t} className="rd-fl" style={{ left: X(m.d) + z / 2 }}>{m.t}</div>)}
          </div>
        </div>
        {[...TEAMS, "un" as const].filter((t) => (t !== "un" || road.items.some((x) => x.team === "un")) && (!team || team === t)).map((t) => {
          const L = road.items.filter((x) => x.team === t && hit(x)), un = L.filter((x) => !x.e && x.st !== "done");
          const dated = L.filter((x) => x.e).sort((a, b) => a.s.localeCompare(b.s) || a.e.localeCompare(b.e));
          return (
            <section key={t} className={`rd-tm ${t}`} aria-label={TEAM[t].n}>
              <div className="rd-band">
                <h2>{TEAM[t].n}</h2>
                {t !== "lead" && t !== "un" && <span className="rd-ppl">{TEAM[t].p.map((p) => <span key={p} className="rd-av">{p}</span>)}</span>}
                {t !== "un" ? <button type="button" className="rd-dir" onClick={() => onDir(t)} title={road.dir[t]}><b>큰 방향</b>{road.dir[t] || "적어 주세요"}</button> : <span className="rd-dir">팀을 골라 주세요</span>}
                {t === "lead" && road.me.boss && <button type="button" className="rd-btn p" onClick={onAsk}>부탁하기</button>}
                {t !== "un" && <button type="button" className="rd-btn" onClick={() => onAdd(t)}>할 일 추가</button>}
              </div>
              {t !== "un" && <div className="rd-row goals">
                <div className="c lb">월 목표</div>
                <div className="x">{months.filter((m) => m.b - m.a > 90).map((m) => {
                  const g = road.goals[`${t}:${m.m}`];
                  return m.m < mk(today) && !g ? null : (
                    <button key={m.m} type="button" className={`rd-goal${g ? "" : " e"}`} onClick={() => onGoal(t, m.m)} style={{ left: m.a + 4, width: m.b - m.a - 8 }}><span><small>{+m.m.slice(5)}월</small><em>{g || "목표 적기"}</em></span></button>
                  );
                })}</div>
              </div>}
              {dated.map((x0) => {
                const x = ghost?.id === x0.id ? { ...x0, s: ghost.s, e: ghost.e } : x0, a = X(x.s), w = (diff(x.s, x.e) + 1) * z, bad = clashes(road, x);
                return (
                  <div key={x.id} className={`rd-row it${sel === x.id ? " sel" : ""}${rel && !rel.ids.has(x.id) ? " dim" : ""}`}>
                    <div className="c"><button type="button" className="rd-nm" onClick={() => onOpen(x.id)} title={x.t}><Dot x={x} /><b>{x.t}</b></button><SlackLink src={x.src} /><People who={x.who} /></div>
                    <div className="x">
                      <button type="button" data-bar={x.id} className={`rd-bar ${x.st}${x.fix ? "" : " g"}`} style={{ left: a, width: w }}
                        aria-label={`${x.t}, ${md(x.s)}부터 ${md(x.e)}까지, 좌우 화살표로 옮기기`}
                        onPointerDown={(e) => down(e, x0)} onPointerMove={moveTo} onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)}
                        onKeyDown={(e) => keys(e, x0)} onClick={(e) => { if (e.detail === 0) onOpen(x.id); }}><i /></button>
                      <span className={`rd-tag${bad || x.st === "block" ? " w" : ""}`} style={{ left: a + w + 7 }}>
                        {ghost?.id === x.id ? `${md(x.s)}부터 ${md(x.e)}까지` : <>{md(x.e)}{x.fix ? "" : " 예상"}{bad ? ", 앞의 일과 겹침" : x.st === "block" ? ", 막힘" : ""}{x.diff ? ", 슬랙 글과 다름" : ""}{x.req ? ", 민열님 부탁" : ""}{x.note ? `, ${x.note.slice(0, 60)}` : ""}</>}
                      </span>
                    </div>
                  </div>
                );
              })}
              {t === "dev" && road.pins.length > 0 && <div className="rd-row cas">
                <div className="c lb"><img src="/satellite/castor_app.svg" alt="" width={20} height={20} />앱 기능은 Castor에서</div>
                <div className="x">{road.pins.map((p) => <span key={p.t} className={`rd-pin${p.fix ? "" : " h"}`} style={{ left: X(p.d) + z / 2 }}>{p.t}</span>)}</div>
              </div>}
              <div className="rd-un">
                <span>{un.length ? "날짜 정할 일" : dated.length ? "날짜 정할 일이 없습니다" : "아직 적은 일이 없습니다"}</span>
                {un.map((x) => (
                  <button key={x.id} type="button" draggable className={`rd-chip${sel === x.id ? " on" : ""}`} onClick={() => onOpen(x.id)}
                    onDragStart={(e) => { lift.current = x.id; e.dataTransfer.setData("text/plain", x.id); e.dataTransfer.effectAllowed = "move"; onHold(true); }}
                    onDragEnd={() => { lift.current = ""; setDrop(null); onHold(false); }}><Dot x={x} />{x.t}<People who={x.who} /></button>
                ))}
              </div>
            </section>
          );
        })}
        {paths.length > 0 && (
          <svg className="rd-dep" aria-hidden="true">
            <defs><marker id="rd-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className="head" /></marker></defs>
            {paths.map((p, i) => <path key={i} d={p} markerEnd="url(#rd-arrow)" />)}
          </svg>
        )}
      </div>
    </div>
  );
});
export default Timeline;
