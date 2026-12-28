"use client";

import { add, diff, md, mk, mon, nextMonth, TEAM, type Flow, type Road, type TeamKey } from "@/lib/teamroad";
import { Mini, SlackLink } from "./parts";
import type { Send } from "./useRoad";

const ORDER: TeamKey[] = ["the", "sal", "dev", "lead"];
const WEEKS = 16;

const left = (today: string, d: string) => { const k = diff(today, d); return k === 0 ? "오늘" : k > 0 ? `${k}일 남음` : `${-k}일 지남`; };
export const byEnd = (a: Flow, b: Flow) => (a.e || "9").localeCompare(b.e || "9");

/** 준비하는 것들을 16주 위에 — 전체 보기와 홈이 같이 쓴다 */
export function Axis({ road, today, onFlow, me }: { road: Road; today: string; onFlow: (id: string) => void; /** 있으면 이 사람 일이 묶인 흐름에 「내 일 있음」 */ me?: string }) {
  const s0 = mon(today), pc = (d: string) => Math.max(0, Math.min(100, ((diff(s0, d) + 0.5) / (WEEKS * 7)) * 100));
  const months: { m: string; x: number }[] = [];
  for (let m = mk(s0), i = 0; i < 6; i++, m = nextMonth(m)) {
    const x = i ? pc(`${m}-01`) : 0;
    if (diff(s0, `${m}-01`) < WEEKS * 7 - 6) months.push({ m, x });
  }
  // 첫 달이 며칠밖에 안 남았으면 이름이 다음 달과 겹친다
  const shown = months.filter((k, i) => i > 0 || !months[1] || months[1].x > 5);
  return (
    <div className="rd-axis">
      <div className="rd-axm" aria-hidden="true">{shown.map((k) => <span key={k.m} style={{ left: `${k.x}%` }}>{+k.m.slice(5)}월</span>)}</div>
      {[...road.flows].sort(byEnd).map((f) => {
        const starts = road.items.filter((x) => x.flow === f.id && x.s).map((x) => x.s), a = pc([...starts, today].sort()[0]), b = f.e ? pc(f.e) : 100;
        return (
          <button key={f.id} type="button" className="rd-fr" onClick={() => onFlow(f.id)}>
            <i style={{ left: `${a}%`, width: `${Math.max(1, b - a)}%` }} className={f.e ? (f.fix ? "" : "g") : "o"} aria-hidden="true" />
            <b style={b > (me ? 48 : 62) ? { right: `${100 - b + 1.6}%` } : { left: `${b + 1.6}%` }}>{f.t} <em>{f.e ? `${md(f.e)}${f.fix ? "" : " 예상"}` : "날짜 정하기"}{me && road.items.some((x) => x.flow === f.id && x.st !== "done" && x.who.includes(me)) ? ", 내 일 있음" : ""}</em></b>
          </button>
        );
      })}
      {!road.flows.length && <p className="rd-non">아직 적은 큰 흐름이 없습니다.</p>}
    </div>
  );
}

export default function AllView({ road, today, send, onOpen, onFlow, onDir, onAsk }: {
  road: Road; today: string; send: Send; onOpen: (id: string) => void; onFlow: (id: string) => void; onDir: () => void; onAsk: () => void;
}) {
  const boss = road.me.boss, loose = road.items.filter((x) => x.st !== "done" && !road.flows.some((f) => f.id === x.flow)), asked = road.items.filter((x) => x.req);
  const north = <><small>지금 가는 방향</small>{road.dir.all || (boss ? "방향 적기" : "아직 적지 않았습니다")}</>;
  return (
    <div className="rd-all">
      <div className="rd-lft">
        {boss ? <button type="button" className="rd-north" onClick={onDir}>{north}</button> : <p className="rd-north">{north}</p>}
        <div className="rd-sh"><h2>지금 준비하는 것</h2><button type="button" className="rd-btn" onClick={() => onFlow("new")}>큰 흐름 추가</button></div>
        <Axis road={road} today={today} onFlow={onFlow} />
        <div className="rd-mx">
          <div className="rd-mh"><span />{ORDER.map((t) => <span key={t} className={t}>{TEAM[t].n}</span>)}</div>
          {[...road.flows].sort(byEnd).map((f) => {
            const L = road.items.filter((x) => x.flow === f.id), done = L.filter((x) => x.st === "done").length, block = L.filter((x) => x.st === "block").length;
            return (
              <div key={f.id} className="rd-mr">
                <button type="button" className="rd-mf" onClick={() => onFlow(f.id)}>
                  <b>{f.t}</b>
                  <small>{f.e ? `${md(f.e)}${f.fix ? "" : " 예상"}, ${left(today, f.e)}` : "날짜 정하기"}</small>
                  <span className="rd-pg" aria-hidden="true"><i style={{ width: `${L.length ? (done / L.length) * 100 : 0}%` }} /></span>
                  <small>{L.length ? `${L.length}건 중 끝 ${done}` : "아직 묶인 일이 없습니다"}{block ? <>, <em className="w">막힘 {block}</em></> : null}</small>
                </button>
                {ORDER.map((t) => {
                  const l = L.filter((x) => x.team === t || (t === "lead" && x.team === "un")), pins = t === "dev" ? road.pins.filter((p) => p.flow === f.id) : [];
                  return (
                    <div key={t} className={`rd-mc ${t}${l.length || pins.length ? "" : " nil"}`}>
                      {(l.length > 0 || pins.length > 0) && <span className="rd-mt">{TEAM[t].n}</span>}
                      {l.map((x) => <Mini key={x.id} x={x} today={today} onOpen={onOpen} />)}
                      {pins.map((p) => (
                        <div key={p.t} className="rd-mi cs"><img src="/satellite/castor_app.svg" alt="Castor" width={16} height={16} /><span>{p.t}<small>앱 기능, {md(p.d)}{p.fix ? "" : " 예상"}</small></span></div>
                      ))}
                      {!l.length && !pins.length && <span className="rd-no">아직 없음</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        {loose.length > 0 && <>
          <div className="rd-sh"><h2>흐름에 안 묶인 일</h2></div>
          <div className="rd-loose">{loose.map((x) => <div key={x.id} className={x.team}><Mini x={x} today={today} onOpen={onOpen} /></div>)}</div>
        </>}
      </div>
      <div className="rd-rgt lead">
        <div className="rd-sh"><h2>민열님께 온 것</h2></div>
        {boss && road.appr.map((a) => (
          <div key={a.id} className="rd-ap">
            <small>{a.who}, {a.why}</small>
            <p>{a.text}</p>
            <div>
              {a.sum && <span>{a.sum}</span>}
              <SlackLink src={a.src} label="슬랙 글" />
              <button type="button" className="rd-btn" onClick={() => send({ op: "appr", id: a.id, ok: false })}>다시 보기</button>
              <button type="button" className="rd-btn p" onClick={() => send({ op: "appr", id: a.id, ok: true })}>승인</button>
            </div>
          </div>
        ))}
        {boss ? !road.appr.length && <p className="rd-non">기다리는 결재가 없습니다. 돈, 계약, 방향이 걸린 말과 다른 팀 일정을 미는 변경만 여기로 옵니다.</p>
          : <p className="rd-non">{road.appr_n ? `민열님이 볼 것 ${road.appr_n}건이 기다리고 있습니다.` : "기다리는 결재가 없습니다."} 돈, 계약, 방향이 걸린 말과 다른 팀 일정을 미는 변경은 민열님이 정합니다.</p>}
        <div className="rd-sh"><h2>부탁한 일</h2>{boss && <button type="button" className="rd-btn p" onClick={onAsk}>부탁하기</button>}</div>
        {asked.map((x) => <div key={x.id} className={x.team}><Mini x={x} today={today} onOpen={onOpen} /></div>)}
        {!asked.length && <p className="rd-non">{boss ? "매장이나 채널 섭외처럼 팀에 부탁할 일을 적으면, 아기 리브라가 #general에서 담당과 날짜를 받아 옵니다." : "민열님이 팀에 부탁한 일이 여기에 모입니다."}</p>}
      </div>
    </div>
  );
}
