"use client";

import { add, canUndo, md, mk, mon, overdue, TEAM, TEAMS, weekOf, type Item, type Log, type Road, type TeamKey } from "@/lib/teamroad";
import { Dot, SlackLink } from "./parts";

export function WeekView({ road, today, team, off, hit, onOpen, onGoal }: {
  road: Road; today: string; team: TeamKey | ""; off: number; hit: (x: Item) => boolean; onOpen: (id: string) => void; onGoal: (t: TeamKey, m: string) => void;
}) {
  const a = add(mon(today), off * 7);
  const Row = ({ x }: { x: Item }) => {
    const o = overdue(x, today);
    return (
      <div className="rd-li-row">
        <button type="button" className="rd-li" onClick={() => onOpen(x.id)}>
          <Dot x={x} />
          <span>{x.t}<small className={o ? "w" : ""}>{x.who.join(", ") || "담당 정하기"}{x.e ? `, ${md(x.e)}까지${x.fix ? "" : " 예상"}${o ? ", 날짜 지남" : ""}` : ", 날짜 정하기"}{x.note ? `, ${x.note}` : ""}</small></span>
        </button>
        <SlackLink src={x.src} />
      </div>
    );
  };
  const Sec = ({ name, L }: { name: string; L: Item[] }) => (L.length ? <><h3>{name} <b>{L.length}</b></h3>{L.map((x) => <Row key={x.id} x={x} />)}</> : null);
  return (
    <div className={`rd-week${team ? " one" : ""}`}>
      {TEAMS.filter((t) => !team || t === team).map((t) => {
        const w = weekOf(road.items.filter((x) => x.team === t && hit(x)), a, off === 0), m = mk(w.b), g = road.goals[`${t}:${m}`];
        return (
          <section key={t} className={`rd-wc ${t}`}>
            <h2>{TEAM[t].n}</h2>
            <button type="button" className={`rd-mg${g ? "" : " e"}`} onClick={() => onGoal(t, m)}><small>{+m.slice(5)}월 목표</small>{g || "목표 적기"}</button>
            <Sec name="막힌 일" L={w.block} />
            <h3>{md(w.a)}부터 {md(w.b)}까지 <b>{w.now.length}</b></h3>
            {w.now.length ? w.now.map((x) => <Row key={x.id} x={x} />) : <p className="rd-non">이 주에 잡힌 일이 없습니다</p>}
            <Sec name="날짜나 담당을 정할 일" L={w.un} />
            <Sec name="끝낸 일" L={w.done} />
          </section>
        );
      })}
    </div>
  );
}

const day = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function LogView({ road, today, onUndo }: { road: Road; today: string; onUndo: (l: Log) => void }) {
  if (!road.log.length) return <div className="rd-log"><h3>아직 고친 기록이 없습니다</h3><p className="rd-non">날짜, 상태, 목표를 고치면 누가 언제 무엇을 바꿨는지 여기에 남습니다.</p></div>;
  return (
    <div className="rd-log">
      {road.log.map((l, i) => {
        const k = day(l.at), t = new Date(l.at);
        return (
          <div key={l.n}>
            {(i === 0 || day(road.log[i - 1].at) !== k) && <h3>{k === today ? "오늘" : md(k)}</h3>}
            <div className="rd-lg">
              <time dateTime={t.toISOString()}>{String(t.getHours()).padStart(2, "0")}:{String(t.getMinutes()).padStart(2, "0")}</time>
              <b>{l.who}</b>
              <span>{l.text} <SlackLink src={l.src} /></span>
              {canUndo(road, l) && <button type="button" className="rd-un-btn" onClick={() => onUndo(l)} aria-label={`되돌리기: ${l.text}`}>되돌리기</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
