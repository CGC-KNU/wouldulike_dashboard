/**
 * 팀 로드맵(1228) — 화면과 서버가 같이 쓰는 모양과 규칙.
 *
 * 정본은 리브라 데스크의 건 장부 하나다. 화면은 백엔드(`/api/astro/teamroad/`)를 거쳐 읽고 고친다.
 * 이 파일에는 실제 일 · 방향 · 날짜를 적지 않는다(공개 저장소). 예시는 teamroadSample.ts 의 지어낸 것뿐이다.
 *
 * `applyOp` 는 두 곳에서 같은 규칙으로 돈다: 화면이 서버 답을 기다리는 동안 먼저 그려 보는 것, 그리고 미리보기 저장소.
 */

export type TeamKey = "lead" | "the" | "sal" | "dev" | "un";
export type St = "todo" | "doing" | "block" | "done";

export interface Src { label?: string; url: string }
export interface Item {
  id: string; team: TeamKey; t: string; who: string[];
  /** 빈칸이면 날짜를 아직 안 정한 일 */
  s: string; e: string; fix: boolean; st: St; note: string;
  /** 먼저 끝나야 하는 일 */
  dep: string[]; flow: string; req?: boolean;
  /** 마지막 슬랙 글 */
  src?: Src | null;
  /** 슬랙 글에서 짐작한 것이 지금 값과 다를 때 — 덮지 않고 알려만 준다 */
  diff?: { text: string; url?: string } | null;
}
export interface Flow { id: string; t: string; e: string; fix: boolean }
export interface Appr { id: string; who: string; why: string; text: string; sum?: string; item?: string; src?: Src | null }
export interface Log {
  n: number; at: number; who: string; text: string;
  kind: "item" | "flow" | "goal" | "dir" | "appr"; key: string;
  before?: Record<string, unknown> | null; after?: Record<string, unknown> | null; src?: Src | null;
}
export interface Me { name: string; boss: boolean; preview?: boolean }
export interface Road {
  rev: number; me: Me; items: Item[]; flows: Flow[];
  goals: Record<string, string>; dir: Record<string, string>;
  appr: Appr[]; appr_n: number; log: Log[];
  /** 아기 리브라가 슬랙 답을 옮기는 중인가 */
  baby: boolean;
  marks: { d: string; t: string }[]; pins: { t: string; d: string; fix: boolean; flow: string }[];
}

export type ItemPatch = Partial<Pick<Item, "team" | "t" | "who" | "s" | "e" | "fix" | "st" | "note" | "dep" | "flow">>;
export type Op =
  | { op: "item"; id: string; patch: ItemPatch }
  | { op: "add"; team: TeamKey; t: string; flow?: string }
  | { op: "del"; id: string }
  | { op: "restore"; id: string }
  /** back = 지운 흐름을 되살린다 */
  | { op: "flow"; id?: string; patch: Partial<Omit<Flow, "id">>; back?: boolean }
  | { op: "flowdel"; id: string }
  | { op: "goal"; team: TeamKey; month: string; text: string }
  | { op: "dir"; team: TeamKey | "all"; text: string }
  | { op: "ask"; team: TeamKey; t: string; why: string; s: string; e: string; flow: string }
  | { op: "appr"; id: string; ok: boolean }
  | { op: "undo"; n: number };

export const TEAM: Record<TeamKey, { n: string; p: string[] }> = {
  lead: { n: "민열", p: ["민열"] },
  the: { n: "마케팅", p: ["아윤", "희진", "서연"] },
  sal: { n: "세일즈", p: ["서지", "준영", "수연"] },
  dev: { n: "개발", p: ["민찬", "성수"] },
  un: { n: "팀 정하기", p: [] },
};
export const TEAMS: TeamKey[] = ["lead", "the", "sal", "dev"];
export const PEOPLE = TEAMS.flatMap((t) => TEAM[t].p);
export const ST: Record<St, string> = { todo: "할 일", doing: "하는 중", block: "막힘", done: "끝" };
const ST_TO: Record<St, string> = { todo: "할 일로", doing: "하는 중으로", block: "막힘으로", done: "끝으로" };

/* ── 날짜: 전부 YYYY-MM-DD 글자. 시간대에 흔들리지 않게 UTC 자정으로만 센다 ── */
const DAY = 864e5;
const n = (s: string) => Date.parse(`${s}T00:00:00Z`) / DAY;
const f = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
export const isDate = (s: unknown): s is string => typeof s === "string" && /^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(n(s)) && f(n(s)) === s;
export const add = (s: string, d: number) => f(n(s) + d);
export const diff = (a: string, b: string) => n(b) - n(a);
export const md = (s: string) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
/** 그 주 월요일 */
export const mon = (s: string) => add(s, -((n(s) + 3) % 7));
export const mk = (s: string) => s.slice(0, 7);
export const nextMonth = (m: string) => mk(add(`${m}-01`, 32));

/** 로드맵에는 금액을 적지 않는다(민열님 1228) — 화면 · 미리보기 · 백엔드가 같은 식을 쓴다 */
const MONEY = /₩\s*\d|\d[\d,.]*\s*(천|만|십만|백만|천만|억)?\s*원(?![가-힣]*(칙|형|본|격|주율|주민|주시))|(?:^|[^A-Za-z\d,.])\d[\d,.]*\s?[십백천]?[천만억](?!\s*(?:\d[\d,.]*\s*[십백천]?\s*)?(?:명|개|곳|뷰|번|년|걸음|팔로|조회|도달|다운|가입|(?:건|회|장|자|부)(?:[을를이가은는씩]|까지)?(?![가-힣])))(?=$|[^가-힣]|(?:을|은|이|씩|까지|정도|짜리|대)(?:$|[^가-힣]))/;
export const hasMoney = (s: string) => MONEY.test(s);
export const MONEY_MSG = "로드맵에는 금액을 적지 않습니다. 금액을 빼고 저장해 주세요.";

/** 장부가 받는 길이. 넘기면 말없이 잘리므로 화면에서 먼저 막는다 */
export const CAP = { t: 40, note: 300, goal: 120, dir: 160, who: 5, dep: 8 };

export const byId = (r: Pick<Road, "items">, id: string) => r.items.find((x) => x.id === id);

/** a 를 끝내려면 b 가 먼저 끝나야 하는가(몇 다리를 건너서라도) — 서로 기다리는 고리를 막는다 */
export function waitsFor(items: Item[], a: string, b: string, seen = new Set<string>()): boolean {
  if (a === b) return true;
  if (seen.has(a)) return false;
  seen.add(a);
  return (items.find((x) => x.id === a)?.dep ?? []).some((d) => waitsFor(items, d, b, seen));
}
/** 앞의 일이 끝나기 전에 시작하는가 */
export const clashes = (r: Pick<Road, "items">, x: Item) =>
  x.st !== "done" && !!x.e && x.dep.some((i) => { const y = byId(r, i); return !!y && y.st !== "done" && !!y.e && y.e >= x.s; });
export const overdue = (x: Item, today: string) => x.st !== "done" && !!x.e && x.e < today;

/** 서버가 준 것을 화면이 믿고 쓸 수 있게 다듬는다 — 빠진 칸 · 모르는 팀 · 시작만 없는 날짜 */
export function normalize(raw: Partial<Road> | null): Road | null {
  if (!raw || !Array.isArray(raw.items)) return null;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const url = (x: { url?: string } | null | undefined) => (x?.url && /^https:\/\//.test(x.url) ? x : null);
  const items = raw.items.filter((x) => x?.id && x.t).map((x): Item => {
    const e = isDate(x.e) ? x.e : "", st0 = isDate(x.s) ? x.s : e;
    return {
      id: String(x.id), team: x.team in TEAM ? x.team : "un", t: s(x.t), who: Array.isArray(x.who) ? x.who.filter(Boolean) : [],
      s: e ? (st0 > e ? e : st0) : "", e, fix: !!x.fix, st: x.st in ST ? x.st : "todo", note: s(x.note),
      dep: Array.isArray(x.dep) ? x.dep : [], flow: s(x.flow), req: !!x.req, src: url(x.src) as Src | null,
      diff: x.diff?.text ? { text: x.diff.text, url: url(x.diff as Src)?.url } : null,
    };
  });
  const appr = raw.appr ?? [];
  return {
    rev: raw.rev ?? 0, me: { name: raw.me?.name || "나", boss: !!raw.me?.boss, preview: !!raw.me?.preview }, items,
    flows: (raw.flows ?? []).map((x) => ({ id: String(x.id), t: s(x.t), e: isDate(x.e) ? x.e : "", fix: !!x.fix })),
    baby: !!raw.baby, goals: raw.goals ?? {}, dir: raw.dir ?? {}, appr: appr.map((a) => ({ ...a, src: url(a.src) as Src | null })), appr_n: raw.appr_n ?? appr.length,
    log: (raw.log ?? []).map((l) => ({ ...l, src: url(l.src) as Src | null })),
    marks: (raw.marks ?? []).filter((m) => isDate(m.d)), pins: (raw.pins ?? []).filter((m) => isDate(m.d)),
  };
}

/* ── 고치기 ── */
export class OpError extends Error {}
const bad = (m: string): never => { throw new OpError(m); };
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
const ITEM_KEYS = ["team", "t", "who", "s", "e", "fix", "st", "note", "dep", "flow"] as const;

const TO: Record<TeamKey, string> = { lead: "민열로", the: "마케팅으로", sal: "세일즈로", dev: "개발로", un: "비움으로" };
/** 고친 기록 한 줄. 전과 후만 보고 적는다 — 슬랙에서 옮긴 기록도 같은 글로 보인다 */
export function describe(r: Pick<Road, "items" | "flows">, title: string, before: ItemPatch & { gone?: boolean }, p: ItemPatch & { gone?: boolean }): string {
  if (p.gone !== undefined) return `「${title}」 ${p.gone ? "지움" : "추가"}`;
  const o: string[] = [];
  if (p.t !== undefined) o.push(`이름을 「${p.t}」로 바꿈`);
  if (p.team) o.push(`팀을 ${TO[p.team] ?? p.team}`);
  if (p.st) o.push(before.st ? `${ST[before.st]}에서 ${ST_TO[p.st]}` : ST_TO[p.st]);
  if (p.who) o.push(`담당 ${p.who.join(", ") || "비움"}`);
  if (p.e !== undefined) o.push(!p.e ? "날짜 비움" : p.s ? (p.s !== p.e ? `${md(p.s)}부터 ${md(p.e)}까지` : `${md(p.e)} 하루로`) : `${md(p.e)}까지`);
  else if (p.s !== undefined) o.push(p.s ? `시작 ${md(p.s)}` : "시작 비움");
  if (p.fix !== undefined) o.push(p.fix ? "정해진 날짜로" : "예상 날짜로");
  if (p.flow !== undefined) o.push(`큰 흐름 ${r.flows.find((k) => k.id === p.flow)?.t ?? "없음"}`);
  if (p.dep) {
    const more = p.dep.find((i) => !(before.dep ?? []).includes(i));
    o.push(more ? `앞의 일로 「${byId(r, more)?.t ?? "다른 일"}」 이음` : "앞의 일 끊음");
  }
  if (p.note !== undefined) o.push(p.note ? "메모 고침" : "메모 비움");
  return `「${title}」 ${o.join(", ") || "고침"}`;
}
export const describeFlow = (t: string, p: Partial<Flow> & { gone?: boolean }) =>
  `큰 흐름 「${t}」 ${p.gone ? "지움" : p.e !== undefined ? (p.e ? `${md(p.e)}까지` : "날짜 비움") : p.fix !== undefined && p.t === undefined ? (p.fix ? "정해진 날짜로" : "예상 날짜로") : "고침"}`;

/** 하나를 고친 새 로드맵을 돌려준다. 규칙에 어긋나면 OpError — 문구를 그대로 화면에 보인다 */
export function applyOp(r: Road, op: Op, now = Date.now()): { road: Road; added?: string } {
  const c: Road = structuredClone(r);
  const put = (l: Omit<Log, "n" | "at" | "who">) => { c.log.unshift({ n: Math.max(0, ...c.log.map((x) => x.n)) + 1, at: now, who: c.me.name, ...l }); c.log.length = Math.min(c.log.length, 300); };
  const text = (v: string, max: number, need = true) => {
    const t = String(v ?? "").trim();
    if (need && !t) bad("내용을 적어 주세요.");
    if (t.length > max) bad(`${max}자까지 적을 수 있습니다.`);
    if (hasMoney(t)) bad(MONEY_MSG);
    return t;
  };
  const boss = (what: string) => { if (!c.me.boss) bad(`${what} 민열님만 할 수 있습니다.`); };
  let added: string | undefined;

  if (op.op === "item") {
    const x = byId(c, op.id) ?? bad("지워진 일입니다.");
    const p: ItemPatch = {}, before: ItemPatch = {};
    for (const k of ITEM_KEYS) {
      if (!(k in op.patch) || op.patch[k] === undefined) continue;
      const v = k === "t" ? text(op.patch.t!, CAP.t) : k === "note" ? text(op.patch.note!, CAP.note, false) : op.patch[k];
      if (!same(v, x[k])) { Object.assign(p, { [k]: v }); Object.assign(before, { [k]: x[k] }); }
    }
    if (!Object.keys(p).length) return { road: r };
    const y = { ...x, ...p };
    if (!(y.st in ST) || !(y.team in TEAM)) bad("모르는 값입니다.");
    if ((y.e || y.s) && !(isDate(y.s) && isDate(y.e) && y.s <= y.e)) bad("시작이 끝보다 늦습니다.");
    if ((p.who?.length ?? 0) > CAP.who) bad(`담당은 ${CAP.who}명까지 넣을 수 있습니다.`);
    if ((p.dep?.length ?? 0) > CAP.dep) bad(`앞의 일은 ${CAP.dep}개까지 이을 수 있습니다.`);
    if (p.flow && !c.flows.some((k) => k.id === p.flow)) bad("지워진 큰 흐름입니다.");
    if (p.dep?.some((i) => !x.dep.includes(i) && waitsFor(c.items, i, x.id))) bad("서로 기다리게 되어 이을 수 없습니다.");
    put({ kind: "item", key: x.id, text: describe(c, x.t, before, p), before, after: { ...p } });
    Object.assign(x, p);
    if (x.diff) x.diff = null;
  } else if (op.op === "add") {
    added = `n${now}`;
    const t = text(op.t, CAP.t);
    c.items.push({ id: added, team: op.team in TEAM ? op.team : bad("모르는 팀입니다."), t, who: [], s: "", e: "", fix: false, st: "todo", note: "", dep: [], flow: op.flow ?? "" });
    put({ kind: "item", key: added, text: `${TEAM[op.team].n}에 「${t}」 추가`, before: { gone: true }, after: { gone: false } });
  } else if (op.op === "del") {
    const x = byId(c, op.id) ?? bad("이미 지워진 일입니다.");
    c.items = c.items.filter((y) => y.id !== x.id);
    put({ kind: "item", key: x.id, text: `「${x.t}」 지움`, before: { gone: false, item: x }, after: { gone: true } });
  } else if (op.op === "restore") {
    const l = c.log.find((k) => k.kind === "item" && k.key === op.id && k.after?.gone), x = l?.before?.item as Item | undefined;
    if (byId(c, op.id)) return { road: r };
    if (x) c.items.push(x); // 데스크에서 온 기록에는 지운 일의 내용이 없다 — 서버 답을 기다린다
    put({ kind: "item", key: op.id, text: `「${x?.t ?? "지운 일"}」 추가`, before: { gone: true }, after: { gone: false } });
  } else if (op.op === "flow") {
    const x = op.id ? c.flows.find((k) => k.id === op.id) ?? null : null;
    if (op.id && !x && !op.back) bad("지워진 큰 흐름입니다.");
    if (op.back && !op.patch.t) { // 이름을 모르고 되살릴 때는 서버 답을 기다린다
      put({ kind: "flow", key: op.id!, text: "큰 흐름 되살림", before: { gone: true }, after: { gone: false } });
      return { road: { ...c, rev: r.rev + 1 } };
    }
    const y = { ...(x ?? { id: op.id ?? `f${now}`, t: "", e: "", fix: false }), ...op.patch };
    y.t = text(y.t, op.patch.t === undefined ? 200 : CAP.t);
    if (y.e && !isDate(y.e)) bad("날짜가 맞지 않습니다.");
    if (x && same(x, y)) return { road: r };
    put({ kind: "flow", key: y.id, text: describeFlow(y.t, x ? { ...(y.e !== x.e ? { e: y.e } : {}), ...(y.t !== x.t ? { t: y.t } : {}), fix: y.fix } : y), before: x ? { ...x } : { gone: true }, after: { ...y } });
    if (x) Object.assign(x, y); else { c.flows.push(y); added = y.id; }
  } else if (op.op === "flowdel") {
    const x = c.flows.find((k) => k.id === op.id) ?? bad("이미 지워진 큰 흐름입니다.");
    if (c.items.some((i) => i.flow === x.id)) bad("묶인 일이 있어 지울 수 없습니다. 일을 먼저 다른 흐름으로 옮겨 주세요.");
    c.flows = c.flows.filter((k) => k.id !== x.id);
    put({ kind: "flow", key: x.id, text: `큰 흐름 「${x.t}」 지움`, before: { ...x }, after: { gone: true } });
  } else if (op.op === "goal") {
    const k = `${op.team}:${op.month}`, v = text(op.text, CAP.goal, false);
    if (!(op.team in TEAM) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(op.month)) bad("모르는 달입니다.");
    if (same(c.goals[k], v)) return { road: r };
    put({ kind: "goal", key: k, text: `${TEAM[op.team].n} ${+op.month.slice(5)}월 목표: ${v || "비움"}`, before: { text: c.goals[k] ?? "" }, after: { text: v } });
    c.goals[k] = v;
  } else if (op.op === "dir") {
    if (op.team === "all") boss("지금 가는 방향은");
    else if (!(op.team in TEAM)) bad("모르는 팀입니다.");
    const v = text(op.text, CAP.dir, false);
    if (same(c.dir[op.team], v)) return { road: r };
    put({ kind: "dir", key: op.team, text: `${op.team === "all" ? "지금 가는 방향" : `${TEAM[op.team].n} 큰 방향`}: ${v || "비움"}`, before: { text: c.dir[op.team] ?? "" }, after: { text: v } });
    c.dir[op.team] = v;
  } else if (op.op === "ask") {
    boss("부탁 올리기는");
    if ((op.e || op.s) && !(isDate(op.e) && isDate(op.s) && op.s <= op.e)) bad("날짜가 맞지 않습니다.");
    added = `n${now}`;
    const t = text(op.t, CAP.t), why = text(op.why, 200, false);
    c.items.push({ id: added, team: op.team in TEAM ? op.team : bad("모르는 팀입니다."), t, who: [], s: op.s, e: op.e, fix: false, st: "todo", note: why, dep: [], flow: op.flow, req: true });
    put({ kind: "item", key: added, text: `${TEAM[op.team].n}에 부탁: ${t}`, before: { gone: true }, after: { gone: false } });
  } else if (op.op === "appr") {
    boss("결재는");
    const a = c.appr.find((x) => x.id === op.id) ?? bad("이미 정한 것입니다.");
    c.appr = c.appr.filter((x) => x.id !== a.id);
    c.appr_n = c.appr.length;
    put({ kind: "appr", key: a.id, text: `${a.who}님 건 ${op.ok ? "승인" : "다시 보기"}${a.sum ? `: ${a.sum}` : ""}` });
  } else {
    const l = c.log.find((x) => x.n === op.n) ?? bad("없는 기록입니다.");
    let out = r;
    for (const o of undoPlan(r, l)) out = applyOp(out, o, now).road;
    return { road: out };
  }
  c.rev = r.rev + 1;
  return { road: c, added };
}

/**
 * 기록 하나를 되돌리려면 무엇을 해야 하는가 — 보통 고치기로 바꿔 준다. 그래서 되돌린 것도 기록에 남는다.
 * 그 뒤에 같은 칸이 또 바뀌었으면 되돌리지 않는다. 나중에 고친 사람의 것을 지우게 되기 때문이다. 결재는 이미 팀에 전해져 되돌리지 않는다.
 */
export function undoPlan(r: Road, l: Log): Exclude<Op, { op: "undo" }>[] {
  const late = "그 뒤에 또 바뀌어 되돌릴 수 없습니다.", b = l.before ?? bad("되돌릴 수 없는 기록입니다."), a = l.after ?? bad("되돌릴 수 없는 기록입니다.");
  // 값이 우연히 같아졌어도(가 → 나 → 다 → 나) 그 뒤에 고친 기록이 있으면 나중 사람의 것이다
  const at = r.log.findIndex((k) => k.n === l.n);
  if (r.log.slice(0, Math.max(at, 0)).some((k) => k.kind === l.kind && k.key === l.key && Object.keys(k.after ?? {}).some((c) => c in a))) bad(late);
  if (l.kind === "goal") {
    const [team, month] = l.key.split(":");
    return same(r.goals[l.key], a.text) ? [{ op: "goal", team: team as TeamKey, month, text: String(b.text ?? "") }] : bad(late);
  }
  if (l.kind === "dir") return same(r.dir[l.key], a.text) ? [{ op: "dir", team: l.key as TeamKey | "all", text: String(b.text ?? "") }] : bad(late);
  if (l.kind === "appr") return bad("결재는 되돌릴 수 없습니다.");
  const x = (l.kind === "flow" ? r.flows : r.items).find((k) => k.id === l.key);
  if (a.gone === true) return x ? bad(late) : l.kind === "flow" ? [{ op: "flow", id: l.key, back: true, patch: b.t ? { t: String(b.t), e: String(b.e ?? ""), fix: !!b.fix } : {} }] : [{ op: "restore", id: l.key }];
  if (!x) return bad("지워져서 되돌릴 수 없습니다.");
  if (b.gone && r.log.slice(0, Math.max(at, 0)).some((k) => k.kind === l.kind && k.key === l.key && k.who !== l.who)) return bad("그 뒤에 다른 사람이 고쳐서 되돌릴 수 없습니다.");
  if (b.gone) return [{ op: l.kind === "flow" ? "flowdel" : "del", id: l.key }];
  if (l.kind === "item" && Object.keys(a).some((k) => !(ITEM_KEYS as readonly string[]).includes(k))) bad("되돌릴 수 없는 기록입니다.");
  if (Object.entries(a).some(([k, v]) => !same((x as unknown as Record<string, unknown>)[k], v))) bad(late);
  const patch: Record<string, unknown> = Object.fromEntries(Object.keys(a).map((k) => [k, b[k]]));
  if (l.kind === "item" && ("s" in patch || "e" in patch)) { // 시작이 비어 있던 일은 끝나는 날 하루였던 일이고, 끝이 비면 날짜가 없는 일이다
    const now = x as Item, e = String(("e" in patch ? patch.e : now.e) ?? "");
    if (!e) patch.s = "";
    else if ("s" in patch ? !patch.s : now.s === now.e && now.s > e) patch.s = e;
  }
  return [{ op: l.kind, id: l.key, patch } as Op as Exclude<Op, { op: "undo" }>];
}
export function canUndo(r: Road, l: Log): boolean {
  if (l.kind === "dir" && l.key === "all" && !r.me.boss) return false;
  try { return undoPlan(r, l).length > 0; } catch { return false; }
}

/* ── 보기 계산 ── */
/** 이번 주 보기 한 팀 몫. a = 그 주 월요일, now = 이번 주를 보고 있는가 */
export function weekOf(items: Item[], a: string, now: boolean) {
  const b = add(a, 6);
  const open = items.filter((x) => x.st !== "done" && x.st !== "block");
  return {
    a, b,
    block: items.filter((x) => x.st === "block"),
    // 이번 주에는 날짜가 지난 일도 같이 보인다. 앞뒤 주에서는 그 주에 걸친 일만
    now: open.filter((x) => x.e && x.s <= b && (x.e >= a || now)),
    un: open.filter((x) => !x.e || (!x.who.length && !(x.s <= b && (x.e >= a || now)))),
    done: items.filter((x) => x.st === "done" && x.e >= a && x.e <= b),
  };
}

const when = (x: Item) => (x.e ? `${md(x.e)}까지${x.fix ? "" : " 예상"}` : "날짜 정하기");
/** 슬랙에 붙일 글. 팀 글 규칙: 이모지와 가운뎃점 없이 */
export function slackText(r: Road, teams: TeamKey[], a: string, now: boolean, hit: (x: Item) => boolean): string {
  let o = `팀 로드맵 ${md(a)}부터 ${md(add(a, 6))}까지`;
  for (const t of teams) {
    const w = weekOf(r.items.filter((x) => x.team === t && hit(x)), a, now), m = mk(w.b), g = r.goals[`${t}:${m}`];
    const list = (name: string, L: Item[]) => (L.length ? `\n${name}${L.map((x) => `\n- ${x.t} (${x.who.join(", ") || "담당 정하기"}, ${when(x)})`).join("")}` : "");
    o += `\n\n*${TEAM[t].n}*${g ? ` ${+m.slice(5)}월 목표: ${g}` : ""}${list("막힌 일", w.block)}${list("이 주", w.now)}${list("정할 일", w.un)}${list("끝낸 일", w.done)}`;
  }
  return `${o}\n\n바뀐 게 있으면 이 스레드에 적어 주세요.`;
}

/** 부탁하면 #general 에 나갈 글 미리보기. 실제로 올리는 것은 아기 리브라다 */
export function askText(team: TeamKey, t: string, why: string, e: string): string {
  const T = TEAM[team];
  return `${T.p[0]}님, 민열님이 ${T.n}팀에 부탁드린 일입니다.\n${t.trim() || "(부탁할 내용)"}${why.trim() ? `\n이유: ${why.trim()}` : ""}\n${e ? `${md(e)}까지 필요합니다. ` : ""}누가 맡으면 좋을지, ${e ? "날짜가 괜찮은지" : "언제까지 될지"} 이 스레드에 적어 주세요.`;
}

/** 이 사람 이름이 명단의 누구인가 — 「양민열」이면 민열 */
export const shortName = (s: string) => PEOPLE.find((p) => s.trim().endsWith(p)) ?? s.trim().slice(0, 12);
