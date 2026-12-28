"use client";

import { useEffect, useRef, useState } from "react";
import { IconX } from "@tabler/icons-react";
import { add, askText, byId, CAP, hasMoney, MONEY_MSG, PEOPLE, ST, TEAM, TEAMS, type Item, type ItemPatch, type Road, type St, type TeamKey } from "@/lib/teamroad";
import { Dot, Mini, SlackLink } from "./parts";
import type { Send } from "./useRoad";

export type Pane = { k: "item"; id: string; fresh?: boolean } | { k: "goal"; team: TeamKey; month: string } | { k: "dir"; team: TeamKey | "all" } | { k: "flow"; id: string } | { k: "ask" };

/** 달력에서 고른 뒤 이만큼 더 바뀌지 않으면 저장한다 — 달력 안에서 화살표로 옮기는 동안에는 기다린다 */
const PICK_MS = 600;

/** 적고 벗어나면 저장되는 칸. 날짜도 같다 — 30 을 치면 3 이 먼저 들어와, 바뀔 때마다 저장하면 안 된다(1228). 달력에서 고른 것만 바로 저장한다. 적는 중에 다른 사람이 고친 값이 와도 적던 글은 그대로 둔다. 거절되면 까닭을 밑에 보이고 글은 남긴다 */
function Field({ value, onSave, label, area, max, type = "text", placeholder, select, min, disabled }: {
  value: string; onSave: (v: string) => Promise<string | null>; label: string; area?: boolean; max?: number; type?: string; placeholder?: string; select?: boolean; min?: string; disabled?: boolean;
}) {
  const [v, setV] = useState(value), [err, setErr] = useState(""), dirty = useRef(false), typed = useRef(false), wait = useRef(0), ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { if (!dirty.current) { setV(value); setErr(""); } }, [value]);
  useEffect(() => { if (select) { ref.current?.focus(); ref.current?.select(); } }, [select]);
  const save = async (next: string) => {
    const t = next.trim();
    if (t === value) { dirty.current = false; setErr(""); setV(value); return; }
    const e = await onSave(t);
    if (e) setErr(e); else { dirty.current = false; setErr(""); }
  };
  /** 다 적은 날짜이거나 일부러 비운 것 */
  const okDay = () => { const el = ref.current; return !el || (!el.validity.badInput && (el.value === "" || /^20\d\d-/.test(el.value))); };
  const p = {
    ref, value: v, maxLength: max, placeholder, disabled, "aria-invalid": !!err,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { dirty.current = true; const next = e.target.value; setV(next); window.clearTimeout(wait.current); if (type === "date" && !typed.current && okDay()) wait.current = window.setTimeout(() => void save(next), PICK_MS); },
    onPointerDown: () => { typed.current = false; },
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      window.clearTimeout(wait.current); typed.current = false;
      if (type === "date" && !okDay()) { dirty.current = false; setErr(""); setV(value); if (ref.current) ref.current.value = value; return; } // 덜 적은 날짜는 버린다
      void save(e.target.value); // 벗어나는 순간 브라우저가 칸을 마저 채울 수 있어 v 가 아니라 칸의 값을 쓴다
    },
  };
  return (
    <label className="rd-f">{label}
      {area ? <textarea {...p} /> : <input type={type} min={min} max={type === "date" ? "2099-12-31" : undefined} {...p} onKeyDown={(e) => { typed.current = true; if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />}
      {err && <span className="rd-err" role="alert">{err}</span>}
    </label>
  );
}
function Pick<T extends string>({ label, opts, on, onPick }: { label: string; opts: [T, string][]; on: (k: T) => boolean; onPick: (k: T) => void }) {
  return <div role="group" aria-label={label} className="rd-pick">{opts.map(([k, name]) => <button key={k} type="button" aria-pressed={on(k)} onClick={() => onPick(k)}>{name}</button>)}</div>;
}

export default function Panel({ pane, road, today, send, onPane, onClose }: { pane: Pane | null; road: Road; today: string; send: Send; onPane: (p: Pane) => void; onClose: () => void }) {
  const box = useRef<HTMLElement>(null), x = pane?.k === "item" ? byId(road, pane.id) : undefined;
  const on = !!pane && (pane.k !== "item" || !!x);
  const key = !pane ? "" : pane.k === "item" || pane.k === "flow" ? pane.k + pane.id : pane.k === "goal" ? `goal${pane.team}${pane.month}` : pane.k === "dir" ? `dir${pane.team}` : "ask";
  useEffect(() => { if (on && !box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true }); }, [on, key]);
  if (!on || !pane) return null;
  const tone = pane.k === "item" ? x!.team : pane.k === "goal" || (pane.k === "dir" && pane.team !== "all") ? pane.team : "lead";
  return (
    <aside ref={box} tabIndex={-1} className={`rd-pan ${tone}`} aria-label="고치기">
      <button type="button" className="rd-cl" onClick={onClose} aria-label="닫기"><IconX size={19} aria-hidden="true" /></button>
      {pane.k === "item" && <ItemPane key={key} x={x!} fresh={!!pane.fresh} road={road} send={send} onOpen={(id) => onPane({ k: "item", id })} />}
      {(pane.k === "goal" || pane.k === "dir") && <TextPane key={key} pane={pane} road={road} send={send} onClose={onClose} />}
      {pane.k === "flow" && <FlowPane key={key} id={pane.id} road={road} today={today} send={send} onOpen={(id) => onPane({ k: "item", id })} onClose={onClose} />}
      {pane.k === "ask" && road.me.boss && <AskPane key={key} road={road} today={today} send={send} onClose={onClose} />}
    </aside>
  );
}

function ItemPane({ x, fresh, road, send, onOpen }: { x: Item; fresh: boolean; road: Road; send: Send; onOpen: (id: string) => void }) {
  const put = async (patch: ItemPatch) => { const r = await send({ op: "item", id: x.id, patch }); return r.ok ? null : r.error; };
  const before = x.dep.map((i) => byId(road, i)).filter((y): y is Item => !!y), after = road.items.filter((y) => y.dep.includes(x.id));
  const rest = road.items.filter((y) => y.id !== x.id && !x.dep.includes(y.id) && !y.dep.includes(x.id) && y.st !== "done");
  const Row = ({ y, cut }: { y: Item; cut?: boolean }) => (
    <div className={`rd-dp ${y.team}`}><Dot x={y} /><button type="button" onClick={() => onOpen(y.id)}>{y.t}</button><small>{TEAM[y.team].n}</small>
      {cut && <button type="button" aria-label={`「${y.t}」 잇기 끊기`} onClick={() => put({ dep: x.dep.filter((i) => i !== y.id) })}><IconX size={15} aria-hidden="true" /></button>}</div>
  );
  return (
    <>
      <div className="rd-ph"><small>{TEAM[x.team].n}{x.req ? ", 민열님 부탁" : ""}</small><h2>{x.t}</h2></div>
      <div className="rd-pb">
        {x.diff && <p className="rd-diff">슬랙 글과 다름: {x.diff.text} {x.diff.url && <SlackLink src={{ url: x.diff.url }} label="글 보기" />}</p>}
        <Field label="할 일" value={x.t} max={CAP.t} select={fresh} onSave={(t) => put({ t })} />
        <span className="rd-f">상태</span>
        <Pick label="상태" opts={Object.entries(ST) as [St, string][]} on={(k) => x.st === k} onPick={(st) => put({ st })} />
        <span className="rd-f">담당</span>
        <Pick label="담당" opts={[...PEOPLE, ...x.who.filter((w) => !PEOPLE.includes(w))].map((n) => [n, n])} on={(k) => x.who.includes(k)} onPick={(k) => put({ who: x.who.includes(k) ? x.who.filter((w) => w !== k) : [...x.who, k] })} />
        <div className="rd-two">
          <Field label="시작" type="date" value={x.s} onSave={(s) => put(!s ? { s: "", e: "" } : !x.e || x.e < s ? { s, e: s } : { s })} />
          <Field label="끝" type="date" value={x.e} onSave={(e) => put(!e ? { s: "", e: "" } : !x.s || x.s > e ? { s: e, e } : { e })} />
        </div>
        <Pick label="날짜 확실함" opts={[["1", "정해진 날짜"], ["0", "예상 날짜"]]} on={(k) => x.fix === (k === "1")} onPick={(k) => put({ fix: k === "1" })} />
        <label className="rd-f">큰 흐름
          <select value={x.flow} onChange={(e) => put({ flow: e.target.value })}><option value="">없음</option>{road.flows.map((f) => <option key={f.id} value={f.id}>{f.t}</option>)}</select>
        </label>
        <Field label="메모" area max={CAP.note} value={x.note} placeholder="막힌 이유나 필요한 것" onSave={(note) => put({ note })} />
        <span className="rd-f">먼저 끝나야 하는 일</span>
        {before.map((y) => <Row key={y.id} y={y} cut />)}
        <select className="rd-in" aria-label="먼저 끝나야 하는 일 고르기" value="" onChange={(e) => { if (e.target.value) void put({ dep: [...x.dep, e.target.value] }); }}>
          <option value="">일 고르기</option>{rest.map((y) => <option key={y.id} value={y.id}>{TEAM[y.team].n}: {y.t}</option>)}
        </select>
        {after.length > 0 && <><span className="rd-f">이 일을 기다리는 일</span>{after.map((y) => <Row key={y.id} y={y} />)}</>}
        <label className="rd-f">팀
          <select value={x.team} onChange={(e) => put({ team: e.target.value as TeamKey })}>{x.team === "un" && <option value="un">팀 정하기</option>}{TEAMS.map((t) => <option key={t} value={t}>{TEAM[t].n}</option>)}</select>
        </label>
        {x.src && <><span className="rd-f">마지막 슬랙 글</span><SlackLink src={x.src} label={x.src.label || "글 보기"} /></>}
        <div><button type="button" className="rd-del" onClick={() => send({ op: "del", id: x.id })}>이 일 지우기</button></div>
      </div>
    </>
  );
}

function TextPane({ pane, road, send, onClose }: { pane: Extract<Pane, { k: "goal" | "dir" }>; road: Road; send: Send; onClose: () => void }) {
  const goal = pane.k === "goal", now = goal ? road.goals[`${pane.team}:${pane.month}`] ?? "" : road.dir[pane.team] ?? "";
  const [v, setV] = useState(now), [err, setErr] = useState(""), ref = useRef<HTMLTextAreaElement>(null), [base] = useState(now);
  useEffect(() => { ref.current?.focus(); }, []);
  const save = async () => {
    const text = v.trim(), r = await send(goal ? { op: "goal", team: pane.team, month: pane.month, text } : { op: "dir", team: pane.team, text });
    if (r.ok) onClose(); else setErr(r.error);
  };
  return (
    <>
      <div className="rd-ph"><small>{pane.team === "all" ? "우주라이크" : TEAM[pane.team].n}</small><h2>{goal ? `${+pane.month.slice(5)}월 목표` : pane.team === "all" ? "지금 가는 방향" : "큰 방향"}</h2></div>
      <div className="rd-pb">
        <p className="rd-help">{goal ? "이 달이 끝났을 때 달라져 있을 것 하나만 적어 주세요." : "어디로 가는지 한 문장으로 적습니다. 자세한 계획은 팀이 짭니다."}</p>
        <textarea ref={ref} className="rd-in" aria-label="내용" value={v} maxLength={goal ? CAP.goal : CAP.dir} onChange={(e) => setV(e.target.value)} />
        {now !== base && <p className="rd-err">그 사이 바뀌었습니다: {now || "비움"}</p>}
        {(err || hasMoney(v)) && <p className="rd-err" role="alert">{err || MONEY_MSG}</p>}
        <button type="button" className="rd-btn p rd-go" onClick={save}>저장</button>
      </div>
    </>
  );
}

function FlowPane({ id, road, today, send, onOpen, onClose }: { id: string; road: Road; today: string; send: Send; onOpen: (id: string) => void; onClose: () => void }) {
  const f = road.flows.find((k) => k.id === id), L = f ? road.items.filter((x) => x.flow === f.id) : [];
  const [t, setT] = useState(f?.t ?? ""), [e, setE] = useState(f?.e ?? ""), [fix, setFix] = useState(f?.fix ?? false), [err, setErr] = useState("");
  const start = useRef({ t: f?.t ?? "", e: f?.e ?? "", fix: f?.fix ?? false });
  const save = async () => {
    // 내가 고친 칸만 보낸다 — 열어 둔 사이 다른 사람이 고친 칸을 옛 값으로 덮지 않게
    const was = start.current;
    const patch = { ...(t.trim() !== was.t ? { t: t.trim() } : {}), ...(e !== was.e ? { e } : {}), ...(fix !== was.fix ? { fix } : {}) };
    if (f && !Object.keys(patch).length) return onClose();
    const r = await send({ op: "flow", ...(f ? { id: f.id } : {}), patch: f ? patch : { t: t.trim(), e, fix } });
    if (r.ok) onClose(); else setErr(r.error);
  };
  return (
    <>
      <div className="rd-ph"><small>큰 흐름</small><h2>{f?.t || "새로 준비하는 것"}</h2></div>
      <div className="rd-pb">
        <label className="rd-f">무엇을 준비하나요<textarea value={t} maxLength={CAP.t} autoFocus={!f} onChange={(ev) => setT(ev.target.value)} /></label>
        <label className="rd-f">언제까지<input type="date" value={e} onChange={(ev) => setE(ev.target.value)} /></label>
        <Pick label="날짜 확실함" opts={[["1", "정해진 날짜"], ["0", "예상 날짜"]]} on={(k) => fix === (k === "1")} onPick={(k) => setFix(k === "1")} />
        {err && <p className="rd-err" role="alert">{err}</p>}
        <button type="button" className="rd-btn p rd-go" onClick={save}>저장</button>
        {f && <><span className="rd-f">묶인 일</span>
          {L.length ? L.map((x) => <div key={x.id} className={x.team}><Mini x={x} today={today} onOpen={onOpen} /></div>) : <><p className="rd-help">아직 없습니다. 할 일을 열고 큰 흐름에서 고르면 여기에 묶입니다.</p>
            <button type="button" className="rd-del" onClick={async () => { const r = await send({ op: "flowdel", id: f.id }); if (r.ok) onClose(); else setErr(r.error); }}>이 흐름 지우기</button></>}</>}
      </div>
    </>
  );
}

function AskPane({ road, today, send, onClose }: { road: Road; today: string; send: Send; onClose: () => void }) {
  const [team, setTeam] = useState<TeamKey>("sal"), [t, setT] = useState(""), [why, setWhy] = useState(""), [e, setE] = useState(""), [flow, setFlow] = useState(""), [err, setErr] = useState(""), ref = useRef<HTMLTextAreaElement>(null), busy = useRef(false);
  useEffect(() => { ref.current?.focus(); }, []);
  const go = async () => {
    if (busy.current) return;
    if (!t.trim()) { setErr("부탁할 내용을 적어 주세요."); ref.current?.focus(); return; }
    busy.current = true;
    const r = await send({ op: "ask", team, t: t.trim(), why: why.trim(), s: e ? (e < today ? e : today) : "", e, flow });
    busy.current = false;
    if (r.ok) onClose(); else setErr(r.error);
  };
  return (
    <>
      <div className="rd-ph"><small>민열</small><h2>팀에 부탁하기</h2></div>
      <div className="rd-pb">
        <span className="rd-f">받는 팀</span>
        <Pick label="받는 팀" opts={(["sal", "the", "dev"] as TeamKey[]).map((k) => [k, TEAM[k].n])} on={(k) => team === k} onPick={setTeam} />
        <label className="rd-f">무엇을<textarea ref={ref} value={t} maxLength={CAP.t} placeholder="예: 북문 쪽 카페 두 곳 섭외" onChange={(ev) => setT(ev.target.value)} /></label>
        <label className="rd-f">왜 필요한가요<input value={why} maxLength={200} placeholder="예: 개강 캠페인에 쓸 곳이 모자라서" onChange={(ev) => setWhy(ev.target.value)} /></label>
        <label className="rd-f">언제까지<input type="date" min={add(today, 0)} value={e} onChange={(ev) => setE(ev.target.value)} /></label>
        <label className="rd-f">큰 흐름<select value={flow} onChange={(ev) => setFlow(ev.target.value)}><option value="">없음</option>{road.flows.map((f) => <option key={f.id} value={f.id}>{f.t}</option>)}</select></label>
        <span className="rd-f">#general에서 물을 글</span>
        <div className="rd-pv">{askText(team, t, why, e)}</div>
        <p className="rd-help">{road.baby ? "로드맵에 바로 올라가고, 아기 리브라가 다음 월요일 글에서 그 팀에 묻습니다." : "로드맵에 바로 올라갑니다. 아기 리브라가 아직 쉬는 중이라 슬랙에는 나가지 않습니다."}</p>
        {err && <p className="rd-err" role="alert">{err}</p>}
        <button type="button" className="rd-btn p rd-go" onClick={go}>부탁 올리기</button>
      </div>
    </>
  );
}
