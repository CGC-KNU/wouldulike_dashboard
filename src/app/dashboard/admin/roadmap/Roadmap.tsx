"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { add, canUndo, mon, PEOPLE, slackText, TEAM, TEAMS, type Item, type Log, type Op, type TeamKey } from "@/lib/teamroad";
import { todayLocal } from "../_shared/ui";
import { useRoad, type SendResult } from "./useRoad";
import AllView from "./AllView";
import Timeline, { type TimelineHandle } from "./Timeline";
import { LogView, WeekView } from "./WeekLog";
import Panel, { type Pane } from "./Panels";
import "./roadmap.css";

/**
 * 팀 로드맵(1228 민열님) — 앱 기능은 Castor, 업무는 여기.
 *
 *   전체: 지금 가는 방향 · 준비하는 것 · 흐름마다 팀이 하는 일 · 민열님께 온 것 · 부탁한 일
 *   팀별 일정 · 이번 주 · 기록
 *
 * 팀은 되도록 슬랙에서 답하고 아기 리브라가 옮긴다. 화면에서는 누구나 고칠 수 있고 기록과 되돌리기가 남는다.
 * 결재 · 전체 방향 · 부탁하기만 민열님. 막는 것은 백엔드가 한다 — 여기서는 단추를 숨길 뿐이다.
 */
type View = "all" | "time" | "week" | "log";
const VIEWS: [View, string][] = [["all", "전체"], ["time", "팀별 일정"], ["week", "이번 주"], ["log", "기록"]];

function Seg<T extends string | number>({ label, value, opts, onPick }: { label: string; value: T; opts: [T, string][]; onPick: (v: T) => void }) {
  return <div className="rd-seg" role="group" aria-label={label}>{opts.map(([k, n]) => <button key={String(k)} type="button" aria-pressed={value === k} onClick={() => onPick(k)}>{n}</button>)}</div>;
}

export default function Roadmap() {
  const { road, state, send: raw, freeze, asWho, setAs, reload } = useRoad();
  const [view, setView] = useState<View>("all"), [team, setTeam] = useState<TeamKey | "">(""), [who, setWho] = useState(""), [z, setZ] = useState(14), [off, setOff] = useState(0);
  const [pane, setPane] = useState<Pane | null>(null);
  const [toast, setToast] = useState<{ t: string; undo?: number; bad?: boolean } | null>(null);
  const timeline = useRef<TimelineHandle>(null), latest = useRef(road); latest.current = road;
  const today = todayLocal();
  useEffect(() => { if (window.innerWidth < 820) setZ(10); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), toast.bad ? 6500 : 4500); return () => window.clearTimeout(t); }, [toast]);

  /** 고치고 알림 띄우기 — 되돌리기는 방금 내 기록에 건다 */
  const send = useCallback(async (op: Op): Promise<SendResult> => {
    const had = latest.current?.log[0]?.n;
    const r = await raw(op);
    if (!r.ok) { setToast({ t: r.error, bad: true }); return r; }
    window.setTimeout(() => {
      const now = latest.current, l = now?.log.find((k) => k.who === now.me.name);
      if (!now || !l || l.n === had) return;
      setToast({ t: l.text, undo: op.op !== "undo" && canUndo(now, l) ? l.n : undefined });
    }, 0);
    return r;
  }, [raw]);

  const close = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.(); // 적던 칸은 벗어나면서 저장된다
    setPane(null);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) close(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [close]);

  const hit = useCallback((x: Item) => !who || (who === "-" ? !x.who.length : x.who.includes(who)), [who]);
  const open = useCallback((id: string) => setPane({ k: "item", id }), []);
  const addTo = useCallback(async (t: TeamKey) => {
    const r = await send({ op: "add", team: t, t: "새 할 일" });
    if (r.ok && r.added) { setWho(""); setPane({ k: "item", id: r.added, fresh: true }); }
  }, [send]);

  const seen = useMemo(() => (road?.items ?? []).filter((x) => (view === "all" || !team || x.team === team) && (view === "all" || hit(x))), [road, view, team, hit]);
  if (!road) {
    return (
      <div className="rd rd-app"><header className="rd-head"><div><h1>팀 로드맵</h1></div></header>
        <div className="rd-stage"><div className="rd-empty" role="status">
          {state === "load" ? "읽는 중입니다." : state === "off" ? <><b>연결 전입니다</b>리브라 데스크와 이어지면 팀의 일정이 여기에 보입니다.</> : <><b>읽지 못했습니다</b>잠시 뒤 저절로 다시 읽습니다.<button type="button" className="rd-btn" onClick={() => void reload()}>다시 읽기</button></>}
        </div></div>
      </div>
    );
  }
  const n = (s: string) => seen.filter((x) => x.st === s).length, noDate = seen.filter((x) => !x.e && x.st !== "done").length, block = n("block");
  const copy = async () => {
    const text = slackText(road, TEAMS.filter((t) => !team || t === team), add(mon(today), off * 7), off === 0, hit);
    try { await navigator.clipboard.writeText(text); setToast({ t: "슬랙에 붙일 글을 복사했습니다" }); } catch { setToast({ t: "복사하지 못했습니다", bad: true }); }
  };
  const goal = (t: TeamKey, month: string) => setPane({ k: "goal", team: t, month }), dir = (t: TeamKey | "all") => setPane({ k: "dir", team: t });
  const pick = (v: View) => { close(); setView(v); };

  return (
    <div className="rd rd-app">
      <header className="rd-head">
        <div>
          <h1>팀 로드맵</h1>
          <p>{road.baby ? "팀이 슬랙에서 답하면 아기 리브라가 여기에 옮깁니다." : "아기 리브라 쉬는 중입니다. 고칠 것은 여기에서 바로 고쳐 주세요."}{state === "down" ? " 지금은 연결이 끊겨 마지막으로 읽은 모습입니다." : ""}</p>
        </div>
        {road.me.preview && <label className="rd-as">예시로 보는 사람<select value={asWho || road.me.name} onChange={(e) => setAs(e.target.value)}>{PEOPLE.map((p) => <option key={p}>{p}</option>)}</select></label>}
      </header>
      <div className="rd-tools">
        <Seg label="보기" value={view} opts={VIEWS} onPick={pick} />
        {(view === "time" || view === "week") && <>
          <Seg label="팀" value={team} opts={[["", "모든 팀"], ...TEAMS.map((t): [TeamKey, string] => [t, TEAM[t].n])]} onPick={setTeam} />
          <select aria-label="담당" value={who} onChange={(e) => setWho(e.target.value)}><option value="">모든 담당</option>{PEOPLE.map((p) => <option key={p}>{p}</option>)}<option value="-">담당 없음</option></select>
        </>}
        <span className="rd-sp" />
        {view !== "log" && <span className="rd-cnt">하는 중 <b>{n("doing")}</b>{block ? <>, <span className="w">막힘 {block}</span></> : null}{noDate ? <>, 날짜 정할 일 <b>{noDate}</b></> : null}</span>}
        {view === "time" && <><Seg label="크기" value={z} opts={[[28, "주"], [z === 10 ? 10 : 14, "달"], [5, "학기"]]} onPick={setZ} /><button type="button" className="rd-btn" onClick={() => timeline.current?.today()}>오늘</button></>}
        {view === "week" && <>
          <div className="rd-seg" role="group" aria-label="주 옮기기"><button type="button" onClick={() => setOff(off - 1)} aria-label="지난 주"><IconChevronLeft size={17} aria-hidden="true" /></button><button type="button" aria-pressed={off === 0} onClick={() => setOff(0)}>이번 주</button><button type="button" onClick={() => setOff(off + 1)} aria-label="다음 주"><IconChevronRight size={17} aria-hidden="true" /></button></div>
          <button type="button" className="rd-btn" onClick={copy}>슬랙 글로 복사</button>
        </>}
      </div>
      {view === "time"
        ? <Timeline ref={timeline} road={road} today={today} z={z} team={team} hit={hit} sel={pane?.k === "item" ? pane.id : ""} onOpen={open} onGoal={goal} onDir={dir} onAsk={() => setPane({ k: "ask" })} onAdd={addTo}
            onMove={(id, patch) => void send({ op: "item", id, patch })} onHold={freeze} />
        : <div className="rd-stage" key={view}>
            {view === "all" && <AllView road={road} today={today} send={send} onOpen={open} onFlow={(id) => setPane({ k: "flow", id })} onDir={() => dir("all")} onAsk={() => setPane({ k: "ask" })} />}
            {view === "week" && <WeekView road={road} today={today} team={team} off={off} hit={hit} onOpen={open} onGoal={goal} />}
            {view === "log" && <LogView road={road} today={today} onUndo={(l: Log) => void send({ op: "undo", n: l.n })} />}
          </div>}
      {/* 폰 아래 바와 세티 위로 떠야 해서 화면 맨 위에 붙인다 */}
      {createPortal(<div className="rd">
      <Panel pane={pane} road={road} today={today} send={send} onPane={setPane} onClose={close} />
      <div className={`rd-toast${toast ? " on" : ""}${toast?.bad ? " bad" : ""}`} role="status" aria-live="polite">
        {toast && <><span>{toast.t}</span>{toast.undo !== undefined && <button type="button" onClick={() => { const u = toast.undo!; setToast(null); void send({ op: "undo", n: u }); }}>되돌리기</button>}</>}
      </div>
      </div>, document.body)}
    </div>
  );
}
