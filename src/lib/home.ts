import type { Blocker } from "./draft/blockers";
import { invoiceCovers, type StoreMetric, type StoreRow, type TaxInvoice } from "./draft/types";
import { add, diff, md, mon, type Item, type Road } from "./teamroad";

/**
 * 새 홈(1228 민열님)의 계산 — 화면에서 떼어 둔 것. 실제 이름 · 숫자는 여기 적지 않는다(공개 저장소).
 * 못 읽은 것은 undefined 로 돌려준다. 0 은 정말 0 일 때만이다.
 */

/** 담당 칸에 이 사람이 있는가 — 「준영」 · 「주준영」 · 「서지, 준영」 */
export function ownedBy(owner: string | null | undefined, me: string): boolean {
  if (!owner || !me) return false;
  return owner.split(/[\s,./&+·]+/).some((w) => { const n = w.replace(/님$/, ""); return n === me || (n.length === me.length + 1 && n.endsWith(me)); });
}

const ridOf = (b: Blocker) => Number(b.id.split(":")[1]);
/** 매장 할 일을 내 것과 담당 없는 것으로. 후보(lead)는 홈에 올리지 않는다 */
export function splitTodos(blockers: Blocker[], stores: StoreRow[], me: string): { mine: Blocker[]; free: Blocker[] } {
  const owner = new Map(stores.map((s) => [s.restaurant_id, s.ops?.sheet_owner?.trim() || ""]));
  const real = blockers.filter((b) => b.kind !== "lead");
  return { mine: real.filter((b) => ownedBy(owner.get(ridOf(b)), me)), free: real.filter((b) => !owner.get(ridOf(b))) };
}

/** 내 차례 한 줄. rank 0 = 이번 주 안(지난 것 포함), 1 = 날짜를 정할 일, 2 = 그 뒤 */
export interface Turn { x: Item; rank: 0 | 1 | 2; when: string; hot: boolean }
export function myTurns(road: Road, today: string): Turn[] {
  const end = add(mon(today), 6);
  return road.items.filter((x) => x.st !== "done" && x.who.includes(road.me.name)).map((x): Turn => {
    if (!x.e) return { x, rank: 1, when: x.st === "block" ? "막힘, 언제까지 할지 정하기" : "언제까지 할지 정하기", hot: x.st === "block" };
    const d = diff(today, x.e), tail = x.fix ? "" : " 예상";
    const when = d < 0 ? `${md(x.e)}까지였습니다` : d === 0 ? "오늘까지" : `${md(x.e)}까지${tail}`;
    return { x, rank: x.e <= end ? 0 : 2, when: x.st === "block" ? `막힘, ${when}` : when, hot: d <= 0 || x.st === "block" };
  }).sort((a, b) => a.rank - b.rank || (a.x.e || "9").localeCompare(b.x.e || "9"));
}

/** 이름 뒤에 붙는 한마디. 로드맵을 못 읽었고 아는 일도 없으면 null — 일이 없다고 말하지 않는다 */
export function headline(n: { now: number; ask: number; road: boolean }): string | null {
  if (n.now) return `이번 주에 끝낼 일이 ${n.now}건입니다`;
  if (n.ask) return `날짜를 정할 일이 ${n.ask}건 있습니다`;
  return n.road ? "이번 주에 급한 일은 없습니다" : null;
}

export interface MonthUse { coupon: number; stamp: number; /** 못 읽어 뺀 매장 수 */ missing: number; /** 지난달 같은 날짜까지. 한 곳이라도 모르면 null */ prev: { coupon: number; stamp: number } | null }
/** 이번 달 쿠폰 사용 · 스탬프 적립 — Astro 매장 표의 합계와 같은 매장(제휴, 테스트 제외)으로 센다 */
export function monthUse(metrics: StoreMetric[], stores: StoreRow[]): MonthUse | undefined {
  const ids = new Set(stores.filter((s) => s.is_affiliate && !s.ops?.is_test).map((s) => s.restaurant_id));
  const here = metrics.filter((m) => ids.has(m.restaurant_id)), ok = here.filter((m) => !m.unavailable);
  if (!ok.length) return undefined;
  const sum = (f: (m: StoreMetric) => number) => ok.reduce((a, m) => a + f(m), 0);
  return {
    coupon: sum((m) => m.coupon_redeemed_this_month), stamp: sum((m) => m.stamp_earned_this_month), missing: ids.size - ok.length,
    prev: ok.every((m) => m.prev_same) ? { coupon: sum((m) => m.prev_same!.coupon_redeemed), stamp: sum((m) => m.prev_same!.stamp_earned) } : null,
  };
}

export interface TopUse { id: number; name: string; n: number }
/** 이번 달 쿠폰과 스탬프를 많이 쓴 매장. 하나도 안 쓴 매장은 올리지 않는다 */
export function topUse(metrics: StoreMetric[], stores: StoreRow[], k = 3): TopUse[] {
  const ids = new Set(stores.filter((s) => s.is_affiliate && !s.ops?.is_test).map((s) => s.restaurant_id));
  return metrics.filter((m) => !m.unavailable && ids.has(m.restaurant_id))
    .map((m) => ({ id: m.restaurant_id, name: m.name, n: m.coupon_redeemed_this_month + m.stamp_earned_this_month }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko")).slice(0, k);
}

/** 이번 달 계산서를 만들어 두고 아직 발행하지 않은 매장 수 */
export function billsToSend(invoices: TaxInvoice[], period: string): number {
  return new Set(invoices.filter((i) => invoiceCovers(i, period) && !["ISSUED", "CANCELED", "REJECTED"].includes(i.status)).map((i) => i.restaurant_id)).size;
}

/** 입금을 기다리는 매장 가운데 그 달 청구를 아직 만들지 않은 곳. 일시납은 달마다 만들지 않으므로 뺀다 */
export function notBilled(unpaid: StoreRow[], invoices: TaxInvoice[], period: string): number {
  return unpaid.filter((s) => s.ops?.pay_cycle !== "LUMP" && !invoices.some((i) => i.restaurant_id === s.restaurant_id && invoiceCovers(i, period) && !["CANCELED", "REJECTED"].includes(i.status))).length;
}

/* ── 매거진 ── */
export interface MagPost { title: string; day: string; url: string; age: number; reach?: number; saved?: number }
interface OwnPost { posted_at: string; topic: string; permalink: string; saved: number | null; age_days: number }
interface Point { permalink: string; reach?: number | null; saved?: number | null; basis: string }
const key = (u: string) => u.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop() ?? "";

/** 최근 글 세 편(새 것부터)에 도달을 붙인다. 도달을 못 읽은 글은 비워 둔다 */
export function magPosts(posts: OwnPost[], points: Point[] | undefined, k = 3): MagPost[] {
  const by = new Map((points ?? []).filter((p) => p.permalink).map((p) => [key(p.permalink), p]));
  return [...posts].sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, k).map((p) => {
    const m = p.permalink ? by.get(key(p.permalink)) : undefined;
    return { title: p.topic || "제목 없는 글", day: p.posted_at.slice(0, 10), url: p.permalink, age: p.age_days, reach: m?.reach ?? undefined, saved: m?.saved ?? p.saved ?? undefined };
  });
}
/** 평소 한 편의 도달 — 제때(14일째) 잰 글의 가운데 값. 다섯 편이 안 되면 말하지 않는다 */
export function usualReach(points: Point[] | undefined): number | undefined {
  const v = (points ?? []).filter((p) => p.basis === "timely" && typeof p.reach === "number").map((p) => p.reach!).sort((a, b) => a - b);
  if (v.length < 5) return undefined;
  const h = v.length >> 1;
  return Math.round(v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2);
}
const nf = new Intl.NumberFormat("ko-KR");
/** 한 줄 풀이. 아직 14일이 안 된 글이 평소보다 낮은 것은 못한 것이 아니라 덜 찬 것이다 */
export function magLine(posts: MagPost[], usual: number | undefined): string | null {
  const known = posts.filter((p) => p.reach !== undefined);
  if (!known.length) return null;
  const best = known.reduce((a, b) => (b.reach! > a.reach! ? b : a));
  if (usual === undefined) return known.length > 1 ? `최근 글 가운데 「${best.title}」가 가장 많이 퍼졌습니다.` : null;
  const base = `평소 한 편의 도달은 ${nf.format(usual)}입니다.`;
  const up = known.filter((p) => p.reach! > usual);
  if (up.length) return `${base} 「${best.title}」가 그보다 많이 퍼졌습니다.`;
  const young = known.filter((p) => p.age < 14).length;
  return young ? `${base} 최근 글은 아직 도달이 쌓이는 중입니다. 올린 지 14일이 되면 견줄 수 있습니다.` : `${base} 최근 글은 그보다 적게 퍼졌습니다.`;
}

/* ── 캠페인 ── */
interface Camp { name: string; start: string; end: string; concept?: string; deleted?: boolean; stageOverride?: string | null }
export interface CampNow { name: string; left: string; about: string }
const day = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
/** 지금 하는 캠페인(먼저 끝나는 것부터). 사람이 단계를 정해 둔 것은 그 단계를 따른다 */
export function campNow(list: Camp[], today: string): { live: CampNow[]; next?: { name: string; start: string } } {
  const real = list.filter((c) => !c.deleted && day(c.start) && day(c.end));
  const on = (c: Camp) => (c.stageOverride ? c.stageOverride === "진행 중" : c.start <= today && today <= c.end);
  const live = real.filter(on).sort((a, b) => a.end.localeCompare(b.end)).map((c) => {
    const d = diff(today, c.end), first = (c.concept ?? "").trim().split("\n")[0].trim();
    return { name: c.name, left: d > 0 ? `${d}일 남음` : d === 0 ? "오늘 끝" : "끝나는 날 지남", about: `${md(c.end)}까지${first ? `. ${first}` : ""}` };
  });
  const next = real.filter((c) => !on(c) && c.stageOverride !== "종료" && c.start > today).sort((a, b) => a.start.localeCompare(b.start))[0];
  return { live, next: next && { name: next.name, start: next.start } };
}
