"use client";

import { useState, type ReactNode } from "react";
import { add, type Item, type Road, type St } from "@/lib/teamroad";
import type { Turn } from "@/lib/home";
import { Dot } from "../roadmap/parts";
import type { Send } from "../roadmap/useRoad";

const DAY_MAX = 366;

/**
 * 「내 차례」 — 로그인한 사람이 맡은 것만. 로드맵 일은 여기서 끝내거나 날짜를 답하고, 세일즈팀이면 함께 보는 매장 할 일(stores)을 그 밑에서 묶어 처리한다.
 * 결재는 민열님에게만 보인다. 서버가 다른 사람에게는 애초에 내려보내지 않는다.
 */
export default function MyTurn({ road, state, turns, today, send, onRoad, stores, storeN, storeNote }: {
  road: Road | null; state: "load" | "ok" | "off" | "down"; turns: Turn[]; today: string; send: Send; onRoad: () => void;
  /** 세일즈팀이 함께 보는 매장 할 일 묶음 — 다른 팀이면 null */
  stores: ReactNode; /** undefined = 아직 모른다(읽는 중 · 못 읽음) — 그동안은 「없습니다」라고 하지 않는다 */ storeN: number | undefined;
  /** 매장 할 일에 대해 할 말(못 읽음) */
  storeNote: ReactNode;
}) {
  /** 방금 여기서 끝낸 것 — 목록에서 사라지지 않고 되돌릴 수 있게 */
  const [done, setDone] = useState<{ x: Item; was: St }[]>([]);
  const [ask, setAsk] = useState<{ id: string; day: string } | null>(null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState("");
  const run = async (id: string, patch: Partial<Item>, ok: () => void) => {
    if (busy) return;
    setBusy(id); setErr("");
    const r = await send({ op: "item", id, patch });
    setBusy("");
    if (r.ok) ok(); else setErr(r.error);
  };
  const finish = (x: Item) => run(x.id, { st: "done" }, () => setDone((d) => [...d, { x, was: x.st }]));
  const undo = (d: { x: Item; was: St }) => run(d.x.id, { st: d.was }, () => setDone((l) => l.filter((k) => k.x.id !== d.x.id)));
  const answer = (x: Item, day: string) => run(x.id, { s: x.s && x.s <= day ? x.s : today <= day ? today : day, e: day, fix: false }, () => setAsk(null));
  const gone = done.filter((d) => road?.items.some((x) => x.id === d.x.id && x.st === "done"));
  const none = road && !turns.length && !gone.length && storeN === 0;

  return (
    <section aria-labelledby="h-my" className="hm-c sat-glass">
      <div className="hm-h"><h2 id="h-my">내 차례</h2>{road?.baby && <span className="hm-lk">슬랙에서 답해도 됩니다</span>}</div>
      {turns.map(({ x, when, hot }, i) => (
        <div key={x.id} className={`hm-my ${x.team}${i ? "" : " f"}`}>
          <Dot x={x} />
          <div><b>{x.t}</b><small><span className={hot ? "due" : ""}>{when}</span>{x.note ? `, ${x.note}` : ""}</small></div>
          {x.e ? <button type="button" className="rd-btn" disabled={busy === x.id} onClick={() => finish(x)} aria-label={`${x.t} 끝냈어요`}>끝냈어요</button>
            : <button type="button" className="rd-btn" aria-expanded={ask?.id === x.id} onClick={() => setAsk(ask?.id === x.id ? null : { id: x.id, day: "" })} aria-label={`${x.t} 날짜 답하기`}>날짜 답하기</button>}
          {ask?.id === x.id && (
            <form className="hm-ans" onSubmit={(e) => { e.preventDefault(); if (ask.day) void answer(x, ask.day); }}>
              <label className="sr-only" htmlFor={`d-${x.id}`}>언제까지 할지</label>
              <input id={`d-${x.id}`} type="date" autoFocus min={today} max={add(today, DAY_MAX)} value={ask.day} onChange={(e) => setAsk({ id: x.id, day: e.target.value })} />
              <button type="submit" className="rd-btn p" disabled={!ask.day || busy === x.id}>예상으로 적기</button>
            </form>
          )}
        </div>
      ))}
      {gone.map((d) => (
        <div key={d.x.id} className={`hm-my ${d.x.team}${turns.length ? "" : " f"}`}>
          <Dot x={{ st: "done" }} /><div><b>{d.x.t}</b><small>끝</small></div>
          <button type="button" className="rd-btn" disabled={busy === d.x.id} onClick={() => undo(d)} aria-label={`${d.x.t} 되돌리기`}>되돌리기</button>
        </div>
      ))}
      {err && <p role="alert" className="rd-err">{err}</p>}
      {stores}
      {none && <p className="hm-non">맡은 일이 없습니다. {road.baby ? "새 일이 생기면 아기 리브라가 슬랙에서 먼저 여쭙니다." : "새 일은 로드맵에서 담당을 정하면 여기에 옵니다."}</p>}
      {!road && <p className="hm-non">{state === "load" ? "로드맵을 읽는 중입니다." : state === "off" ? "로드맵이 아직 연결 전입니다. 이어지면 맡은 일이 여기에 보입니다." : "로드맵을 읽지 못했습니다. 잠시 뒤 저절로 다시 읽습니다."}</p>}
      {storeNote}
      {road?.me.boss && (road.appr_n
        ? <div className="hm-nx flex items-center justify-between gap-3"><span>결재할 것이 <b>{road.appr_n}건</b> 있습니다. {road.appr[0]?.text}</span><button type="button" className="rd-btn" onClick={onRoad}>결재 보기</button></div>
        : <p className="hm-nx">결재할 것이 없습니다. 돈, 계약, 방향이 걸린 것만 여기로 옵니다.</p>)}
    </section>
  );
}
