import type { Blocker } from "./blockers";

/**
 * 메인 「오늘 할 일」(1224 민열님) — 매장마다 흩어진 할 일을 **종류로 묶어** 한 번에 처리한다.
 *
 * 한 번에 처리도 한 곳씩 처리할 때와 **같은 API** 를 매장 수만큼 부른다. 따로 만든 묶음 API 는 없다 — 규칙이 두 벌이 되지 않게.
 *   입금 확인            POST  /api/astro/invoices { period, restaurant_id, paid_on }  (청구가 있으면 그 건에, 없으면 만들면서 찍는다)
 *   포스터·스티커 전달    PATCH /api/astro/stores/:id { kit_delivered: true }
 * 되돌리기는 그 반대 — 입금은 unmark-paid, **이번에 새로 만든 청구라면** 이어서 cancel 해 「청구 안 됨」으로 돌린다.
 * 슬랙 — 한 곳이면 그 API 가 하던 대로 알리고, 여러 곳이면 매장별 알림을 끄고(`?quiet=1`) 끝에 글 하나만 보낸다 (1226).
 * 한 곳이 실패해도 나머지는 그대로 간다. 무엇이 왜 안 됐는지는 매장별로 돌려준다.
 */

export type BulkKind = "pay" | "kit";
export interface TodoStore { rid: number; name: string; campus?: string }
export interface TodoGroups {
  pay: TodoStore[];
  kit: TodoStore[];
  /** 묶어서 처리할 수 없는 것(월 이용료 없음 · 계산서 회신 없음 …) — 그 일을 하는 화면으로 보낸다 */
  other: Blocker[];
}

/** 입금을 바로 찍을 수 있는 막힌 일 — 청구가 없거나(bill) 있는데 안 들어온 것(pay). 이용료·시작일이 빈 곳은 여기 넣지 않는다 */
const PAY = new Set(["bill", "pay"]);

export function groupTodos(blockers: Blocker[]): TodoGroups {
  const out: TodoGroups = { pay: [], kit: [], other: [] };
  for (const b of blockers) {
    if (b.kind === "lead") continue;
    const [type, id] = b.id.split(":");
    const store = { rid: Number(id), name: b.name, campus: b.note };
    if (PAY.has(type)) out.pay.push(store);
    else if (type === "kit") out.kit.push(store);
    else out.other.push(b);
  }
  return out;
}

/** 되돌리는 데 필요한 것만 — 어느 매장, 어느 청구, 이번에 새로 만든 청구인가 */
export interface DoneItem { store: TodoStore; invoiceId?: string; created?: boolean }
export interface BulkFail {
  store: TodoStore; why: string;
  /** 끝까지는 못 갔지만 바뀐 것이 있다(입금은 되돌렸는데 청구 취소가 안 됨) */
  changed?: boolean;
  /** 응답을 못 받아 처리됐는지 모른다 */
  unsure?: boolean;
}
export interface BulkResult {
  done: DoneItem[]; failed: BulkFail[];
  /** 묶음 알림을 못 보냈다 — 처리 자체는 끝났다 */
  noticeFailed?: boolean;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

async function send(f: Fetcher, method: string, url: string, body: unknown, keepalive = false): Promise<{ ok: boolean; lost?: boolean; data: Record<string, unknown> }> {
  try {
    const r = await f(url, { method, ...(keepalive ? { keepalive } : {}), headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    // 성공이라면서 본문이 끊긴 것도 「모름」이다
    return { ok: r.ok && data !== null, lost: r.status === 504 || (r.ok && data === null), data: data ?? {} };
  } catch {
    return { ok: false, lost: true, data: { detail: "연결이 끊겨 처리됐는지 알 수 없습니다. 새로 고쳐 확인하세요." } };
  }
}
const why = (d: Record<string, unknown>, fallback: string) => (typeof d.detail === "string" ? d.detail : fallback);

/**
 * 여러 곳이면 매장별 알림을 끄고 글 하나로 알린다. `started` 는 보내기 시작한 매장.
 * 도중에 창을 닫으면 그때까지 한 것을 바로 알린다 — 매장별 알림을 껐으니 여기서 안 알리면 아무도 모른다.
 */
async function withNotice(f: Fetcher, n: { kind: BulkKind; undo: boolean; paidOn?: string }, stores: TodoStore[], work: (quiet: string, started: Set<TodoStore>, out: BulkResult) => Promise<void>): Promise<BulkResult> {
  const out: BulkResult = { done: [], failed: [] };
  const started = new Set<TodoStore>();
  if (stores.length < 2) { await work("", started, out); return out; }
  const told = new Set<TodoStore>();
  const tell = async (leaving: boolean) => {
    const settled = new Set([...out.done.map((d) => d.store), ...out.failed.map((x) => x.store)]);
    const fresh = (list: TodoStore[]) => list.filter((s) => !told.has(s));
    const changed = fresh([...out.done.map((d) => d.store), ...out.failed.filter((x) => x.changed).map((x) => x.store)]);
    const unsure = fresh([...out.failed.filter((x) => x.unsure && !x.changed).map((x) => x.store), ...(leaving ? [...started].filter((s) => !settled.has(s)) : [])]);
    if (!changed.length && !unsure.length) return;
    [...changed, ...unsure].forEach((s) => told.add(s));
    const order = (list: TodoStore[]) => stores.filter((s) => list.includes(s)).map((s) => s.name);
    const r = await send(f, "POST", "/api/astro/bulk-notice", { kind: n.kind, undo: n.undo, paid_on: n.paidOn, stores: order(changed), unsure: order(unsure) }, true);
    out.noticeFailed = !r.ok || r.data.sent !== true ? true : undefined;
    // 못 보낸 것이 확실할 때만 마지막 글에서 다시 적는다 — 창을 떠나며 응답만 못 받은 것(lost)은 이미 나간 글이라 두 번 나간다
    if (out.noticeFailed && !r.lost) [...changed, ...unsure].forEach((s) => told.delete(s));
  };
  const leave = () => { void tell(true); };
  const win = typeof window === "undefined" ? null : window;
  win?.addEventListener("pagehide", leave);
  try { await work("?quiet=1", started, out); } finally { win?.removeEventListener("pagehide", leave); }
  await tell(false);
  return out;
}

/** 백엔드가 작은 인스턴스라 동시에 둘까지만 보낸다 (fetchJson 주석의 503 사고) */
async function each<T>(items: T[], run: (x: T) => Promise<void>, onStep?: () => void): Promise<void> {
  const rest = [...items];
  const worker = async () => { for (let x = rest.shift(); x !== undefined; x = rest.shift()) { await run(x); onStep?.(); } };
  await Promise.all([worker(), worker()]);
}

export async function runBulk(kind: BulkKind, stores: TodoStore[], o: { period: string; paidOn: string; actor: string; fetcher?: Fetcher; onStep?: () => void }): Promise<BulkResult> {
  const f = o.fetcher ?? ((u, i) => fetch(u, i));
  return withNotice(f, { kind, undo: false, paidOn: kind === "pay" ? o.paidOn : undefined }, stores, (quiet, started, out) => each(stores, async (store) => {
    started.add(store);
    if (kind === "kit") {
      const r = await send(f, "PATCH", `/api/astro/stores/${store.rid}${quiet}`, { kit_delivered: true, updated_by: o.actor });
      if (r.ok) out.done.push({ store }); else out.failed.push({ store, why: why(r.data, "저장하지 못했습니다."), unsure: r.lost });
      return;
    }
    const r = await send(f, "POST", `/api/astro/invoices${quiet}`, { period: o.period, requested_by: o.actor, restaurant_id: store.rid, paid_on: o.paidOn });
    if (r.ok && r.data.paid) out.done.push({ store, invoiceId: typeof r.data.invoice_id === "string" ? r.data.invoice_id : undefined, created: Boolean(r.data.created) });
    else out.failed.push({ store, why: r.ok ? (Array.isArray(r.data.skipped) && r.data.skipped.length ? r.data.skipped.join(", ") : "청구를 만들 수 없습니다.") : why(r.data, "입금을 찍지 못했습니다."), unsure: r.lost });
  }, o.onStep));
}

export async function undoBulk(kind: BulkKind, items: DoneItem[], o: { actor: string; fetcher?: Fetcher; onStep?: () => void }): Promise<BulkResult> {
  const f = o.fetcher ?? ((u, i) => fetch(u, i));
  return withNotice(f, { kind, undo: true }, items.map((i) => i.store), (quiet, started, out) => each(items, async (it) => {
    started.add(it.store);
    if (kind === "kit") {
      const r = await send(f, "PATCH", `/api/astro/stores/${it.store.rid}${quiet}`, { kit_delivered: false, updated_by: o.actor });
      if (r.ok) out.done.push(it); else out.failed.push({ store: it.store, why: why(r.data, "되돌리지 못했습니다."), unsure: r.lost });
      return;
    }
    if (!it.invoiceId) { out.failed.push({ store: it.store, why: "어느 청구인지 알 수 없습니다. 입금 현황에서 취소하세요." }); return; }
    const url = `/api/astro/invoices/${it.invoiceId}${quiet}`;
    const r = await send(f, "PATCH", url, { action: "unmark-paid", by: o.actor });
    if (!r.ok) { out.failed.push({ store: it.store, why: why(r.data, "되돌리지 못했습니다."), unsure: r.lost }); return; }
    if (it.created) {
      const c = await send(f, "PATCH", url, { action: "cancel", by: o.actor });
      if (!c.ok) { out.failed.push({ store: it.store, why: "입금은 되돌렸지만 새로 만든 청구가 남았습니다. 세금계산서에서 취소하세요.", changed: true }); return; }
    }
    out.done.push(it);
  }, o.onStep));
}
