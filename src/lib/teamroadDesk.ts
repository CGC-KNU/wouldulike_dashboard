/**
 * 데스크 장부(Worker `/road/*`)의 모양 ↔ 화면 모양.
 *
 * 정해진 모양은 설계 문서 「API」 절(슬랙·구맥 세션, 12-28)이 정본이다. 백엔드(`/api/astro/teamroad/`)는 누구인지 · 권한 · 금액만 보고
 * 이 모양 그대로 넘겨준다. 여기서 화면 모양으로 바꾸고, 화면의 고치기 하나를 장부의 한 칸 고치기 여러 개로 나눈다.
 */
import { applyOp, describe, describeFlow, isDate, md, OpError, ST, TEAM, undoPlan, type Item, type ItemPatch, type Log, type Op, type Road, type St, type TeamKey } from "./teamroad";

type Bag = Record<string, unknown>;
export interface DeskItem {
  id: string; team: string; t: string; who: string[]; s: string | null; e: string | null; fix: number; st: string; note?: string | null;
  src?: [string, string] | null; dep?: string[]; flow?: string | null; req?: number; drift?: Record<string, { v: unknown; link?: string }> | null;
}
export interface DeskLog { at: number; by: string; src?: string; id: string; key: string; before?: unknown; after?: unknown; link?: string | null; what?: string }
export interface DeskView {
  rev: number; on?: { move?: number } | null; items: DeskItem[]; flows?: { id: string; t: string; e: string | null; fix: number }[];
  goals?: Record<string, string>; dir?: Record<string, string>;
  ap?: { id: string; who: string; why: string; text?: string; item?: string | null; sum?: string; link?: string }[]; ap_n?: number;
  log?: DeskLog[]; me?: { name: string; boss: boolean }; marks?: Road["marks"]; pins?: Road["pins"];
}

const link = (url: unknown, label?: string) => (typeof url === "string" && url.startsWith("https://") ? { url, label } : null);
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** 장부의 기록은 전 · 후를 JSON 글자로 적고 200자에서 자른다. 잘려서 읽을 수 없으면 undefined(되돌리기를 막는다) */
function cell(key: string, v: unknown): unknown {
  if (typeof v === "string" && /^["[]/.test(v)) { try { return val(key, JSON.parse(v)); } catch { return undefined; } }
  return val(key, v);
}
/** 장부 값 하나를 화면 값으로 */
function val(key: string, v: unknown): unknown {
  if (key === "who" || key === "dep") {
    if (Array.isArray(v)) return v;
    const s = str(v).trim();
    if (s.startsWith("[")) { try { return JSON.parse(s) as unknown[]; } catch { /* 글자로 읽는다 */ } }
    return s ? s.split(/\s*,\s*/) : [];
  }
  if (key === "fix") return v === true || Number(v) === 1;
  if (key === "team") return ({ mer: "sal", fab: "dev" } as Record<string, string>)[str(v)] ?? str(v);
  if (key === "st") return ({ run: "doing", wait: "doing", dec: "block" } as Record<string, string>)[str(v)] ?? str(v);
  return str(v);
}

const DRIFT: Record<string, (v: unknown) => string> = {
  st: (v) => `상태 ${ST[val("st", v) as St] ?? str(v)}`, s: (v) => `시작 ${isDate(v) ? md(v) : str(v)}`, e: (v) => `끝 ${isDate(v) ? md(v) : str(v)}`,
  who: (v) => `담당 ${(val("who", v) as string[]).join(", ")}`, t: (v) => `이름 「${str(v)}」`, note: (v) => `메모 「${str(v)}」`, team: (v) => `팀 ${TEAM[val("team", v) as TeamKey]?.n ?? str(v)}`,
};

/**
 * 로드맵 기록에 보일 줄만. 장부에는 로드맵에 올리지 않은 건의 기록도 섞여 있다(1228 「지운 일」).
 * 로드맵에서 내린 일은 내린 때까지만 보인다 — 거기서 되살릴 수 있어야 한다.
 */
function seen(v: DeskView): DeskLog[] {
  const on = new Set((v.items ?? []).map((x) => x.id)), rows = [...(v.log ?? [])].sort((a, b) => b.at - a.at), off = new Map<string, number>();
  for (const r of rows) if (r.key === "onroad" && !off.has(r.id)) off.set(r.id, r.at);
  return rows.filter((r) => !CASE.test(str(r.id)) || on.has(r.id) || r.at <= (off.get(r.id) ?? -1));
}
/** 할 일 번호 — 목표 · 방향 · 흐름 · 결재 줄과 가른다 */
const CASE = /^(fab|mer|the|un|lead)-\d+$/;

/** 기록 — 막대를 옮겨 시작과 끝이 같이 바뀐 것은 한 줄로 묶고, 새로 만들 때 채운 칸은 「추가」 한 줄에 넣는다 */
function logs(v: DeskView, items: Item[], flows: Road["flows"]): Log[] {
  const out: Log[] = [], rows = seen(v), born = rows.filter((x) => x.key === "new");
  let last: { l: Log; row: DeskLog } | null = null;
  for (const row of rows) {
    const id = str(row.id), k = row.key;
    if (k !== "new" && born.some((x) => x.id === id && x.by === row.by && row.at >= x.at && row.at - x.at < 300)) continue;
    // 목표의 번호는 장부에서 잘려 온다. 달은 설명 글(what)에서 읽는다
    const goal = `${id} ${row.what ?? ""}`.match(/\b(\w+:20\d\d-\d\d)\b/)?.[1], flow = id.match(/^(?:flow:)?(f\d+)$/)?.[1], dir = id.match(/^(?:dir:)?(all|lead|the|sal|dev)$/)?.[1];
    const kind: Log["kind"] = flow ? "flow" : id.startsWith("goal:") ? "goal" : dir ? "dir" : id.startsWith("ap-") ? "appr" : "item";
    const key = flow ?? (kind === "goal" ? goal ?? "" : dir ?? id);
    let before: Bag | null, after: Bag | null;
    if (kind === "goal" || kind === "dir") { const b = str(row.before); before = b.length < 200 && key ? { text: b } : null; after = { text: str(row.after) }; }
    else if (kind === "appr") { before = null; after = null; }
    else if (k === "new") { before = { gone: true }; after = { gone: false }; }
    else if (k === "onroad" || k === "off") {
      if (str(row.before) === str(row.after)) continue;
      const gone = k === "off" ? Number(row.after) === 1 : Number(row.after) !== 1; before = { gone: !gone }; after = { gone }; }
    else { const b = cell(k, row.before); before = b === undefined ? null : { [k]: b }; after = { [k]: cell(k, row.after) }; }
    // 장부에서만 다르고(run · wait) 화면에서는 같은 줄
    if (kind !== "appr" && before && JSON.stringify(before) === JSON.stringify(after)) continue;
    const was: Log | null = last?.l ?? null, day = (x: string) => x === "s" || x === "e";
    if (was?.before && was.after && before && after && was.kind === kind && was.key === key && last!.row.by === row.by && !(k in was.after) && !("gone" in was.after) && !("gone" in before)
      && (kind === "flow" ? last!.row.at - row.at < 300 : kind === "item" && day(k) && Object.keys(was.after).every(day) && last!.row.at - row.at < 4000)) {
      Object.assign(was.before, before); Object.assign(was.after, after); last!.row = row; continue;
    }
    const l: Log = { n: row.at, at: row.at, who: row.src === "clock" ? "시계" : row.by || "아기 리브라", kind, key, before, after, src: link(row.link), text: "" };
    while (out.some((x) => x.n === l.n)) l.n += 0.001; // 같은 순간의 두 기록
    out.push(l); last = { l, row };
    if (kind === "appr") l.text = `결재: ${v.ap?.find((a) => a.id === id)?.sum ?? (str(row.after) || "정함")}`;
  }
  const r = { items, flows };
  const name = (id: string) => items.find((x) => x.id === id)?.t ?? (str(rows.map((x) => (x.id === id && (x.key === "t" || x.key === "new") ? cell("t", x.after) : null)).find(Boolean)) || "지운 일");
  for (const l of out) {
    if (l.kind === "goal" && !l.key) l.text = `월 목표: ${str(l.after?.text) || "비움"}`;
    else if (l.kind === "goal") { const [t, m] = l.key.split(":"); l.key = `${val("team", t)}:${m}`; l.text = `${TEAM[val("team", t) as TeamKey]?.n ?? t} ${+m.slice(5)}월 목표: ${str(l.after?.text) || "비움"}`; }
    else if (l.kind === "dir") l.text = `${l.key === "all" ? "지금 가는 방향" : `${TEAM[l.key as TeamKey].n} 큰 방향`}: ${str(l.after?.text) || "비움"}`;
    else if (l.kind === "flow") l.text = describeFlow(flows.find((f) => f.id === l.key)?.t ?? "지운 흐름", l.after as Bag);
    else if (l.kind === "item") l.text = describe(r, str(l.before?.t) || name(l.key), (l.before ?? {}) as ItemPatch, l.after as ItemPatch);
  }
  return out;
}

export function fromDesk(v: DeskView): Partial<Road> {
  const items = (v.items ?? []).map((x): Item => {
    const drift = Object.entries(x.drift ?? {}).filter(([k]) => k in DRIFT);
    return {
      id: x.id, team: x.team as TeamKey, t: x.t, who: x.who ?? [], s: x.s ?? "", e: x.e ?? "", fix: !!x.fix, st: x.st as St, note: x.note ?? "",
      dep: x.dep ?? [], flow: x.flow ?? "", req: !!x.req, src: x.src ? link(x.src[1], x.src[0]) : null,
      diff: drift.length ? { text: drift.map(([k, d]) => DRIFT[k](d.v)).join(", "), url: link(drift[0][1].link)?.url } : null,
    };
  });
  const flows = (v.flows ?? []).map((f) => ({ id: f.id, t: f.t, e: f.e ?? "", fix: !!f.fix }));
  return {
    rev: v.rev, me: v.me, baby: !!v.on?.move, items, flows, goals: v.goals ?? {}, dir: v.dir ?? {},
    appr: (v.ap ?? []).map((a) => ({ id: a.id, who: a.who, why: a.why, text: a.text ?? "", sum: a.sum, item: a.item ?? undefined, src: link(a.link) })),
    appr_n: v.ap_n ?? v.ap?.length ?? 0, log: logs(v, items, flows), marks: v.marks ?? [], pins: v.pins ?? [],
  };
}

export interface DeskCall { act: "fix" | "add" | "hide" | "flow" | "goal" | "dir" | "appr"; body: Bag }
/** 화면의 고치기 하나 → 장부에 보낼 것들. 순서대로 보낸다 */
export function toDesk(op: Op, r: Road): DeskCall[] {
  const nil = (v: unknown) => (v === "" || v === undefined ? null : v);
  if (op.op === "item") {
    // 뒤로 미룰 때는 끝을, 앞으로 당길 때는 시작을 먼저 — 어느 순간에도 시작이 끝보다 늦지 않게
    const cur = r.items.find((x) => x.id === op.id), keys = Object.keys(op.patch) as (keyof ItemPatch)[];
    const later = !!cur?.e && !!op.patch.s && op.patch.s > cur.e;
    keys.sort((a, b) => rank(a) - rank(b));
    function rank(k: string) { return k === "e" ? (later || !cur?.s ? 1 : 3) : k === "s" ? 2 : 0; }
    return keys.map((key) => ({ act: "fix", body: { id: op.id, key, val: key === "fix" ? (op.patch.fix ? 1 : 0) : nil(op.patch[key]) } }));
  }
  if (op.op === "add") return [{ act: "add", body: { team: op.team, t: op.t, who: [], s: null, e: null, fix: 0, st: "todo", note: "", dep: [], flow: nil(op.flow), req: 0 } }];
  if (op.op === "ask") return [{ act: "add", body: { team: op.team, t: op.t, who: [], s: nil(op.s), e: nil(op.e), fix: 0, st: "todo", note: op.why, dep: [], flow: nil(op.flow), req: 1 } }];
  if (op.op === "del") return [{ act: "hide", body: { id: op.id } }];
  if (op.op === "restore") return [{ act: "fix", body: { id: op.id, key: "onroad", val: 1 } }];
  if (op.op === "flow") {
    // 고친 칸만 보낸다. 안 보낸 칸은 장부가 있던 값을 지킨다
    const p = op.patch, body: Bag = op.id ? { id: op.id } : { t: "", e: null, fix: 0 };
    if (p.t !== undefined) body.t = p.t;
    if (p.e !== undefined) body.e = nil(p.e);
    if (p.fix !== undefined) body.fix = p.fix ? 1 : 0;
    return [{ act: "flow", body: op.back ? { ...body, off: 0 } : body }];
  }
  if (op.op === "flowdel") return [{ act: "flow", body: { id: op.id, off: 1 } }];
  if (op.op === "goal") return [{ act: "goal", body: { team: op.team, month: op.month, text: op.text } }];
  if (op.op === "dir") return [{ act: "dir", body: { key: op.team, text: op.text } }];
  if (op.op === "appr") return [{ act: "appr", body: { id: op.id, ok: op.ok, note: "" } }];
  const l = r.log.find((x) => x.n === op.n);
  return l ? undoPlan(r, l).flatMap((o) => toDesk(o, r)) : [];
}

export interface DeskAnswer { ok: boolean; status: number; id?: string; rev?: number }
/** 지금 값을 먼저 읽어 봐야 맞는지 알 수 있는 고치기 — 되돌리기 · 흐름 · 날짜 · 잇기 */
const needsNow = (op: Op) => op.op === "undo" || op.op === "flow" || op.op === "flowdel" || (op.op === "item" && ["s", "e", "dep", "flow"].some((k) => k in op.patch));

/**
 * 고치기 하나를 장부에 보낸다. 규칙은 방금 읽은 값으로 한 번 더 본다(화면이 몇 초 늦을 수 있다).
 * 되돌리기는 읽은 순번(base)을 같이 보낸다. 그 사이 장부가 바뀌었으면 다시 읽어, 되돌릴 칸이 그대로일 때만 이어 간다.
 */
export async function runDesk<A extends DeskAnswer>(op: Op, view: () => Promise<Road>, post: (c: DeskCall) => Promise<A>): Promise<{ added?: string; failed?: A }> {
  let cur = needsNow(op) ? await view() : null;
  if (cur) applyOp(cur, op);
  const l = op.op === "undo" ? cur!.log.find((x) => x.n === op.n) : undefined;
  let added: string | undefined, rev = cur?.rev;
  for (const c of toDesk(op, cur ?? EMPTY)) {
    for (let i = 0; ; i++) {
      const a = await post(l && c.act === "fix" ? { ...c, body: { ...c.body, base: rev } } : c);
      if (a.ok) { added ??= a.id; rev = a.rev; break; }
      if (a.status !== 409 || !l || i > 2) return { added, failed: a };
      cur = await view(); rev = cur.rev;
      const k = str(c.body.key), x = cur.items.find((y) => y.id === c.body.id) as unknown as Bag | undefined;
      const newer = cur.log.some((g) => g.at > l.at && g.kind === "item" && g.key === l.key && (k === "onroad" ? "gone" : k) in (g.after ?? {}));
      if (newer || (k === "onroad" ? x : !x || JSON.stringify(x[k]) !== JSON.stringify(l.after?.[k]))) throw new OpError("그 뒤에 또 바뀌어 되돌릴 수 없습니다.");
    }
  }
  return { added };
}
const EMPTY: Road = { rev: 0, me: { name: "", boss: false }, items: [], flows: [], goals: {}, dir: {}, appr: [], appr_n: 0, log: [], baby: false, marks: [], pins: [] };
