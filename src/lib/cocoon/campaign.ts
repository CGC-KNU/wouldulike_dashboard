import { campaignCodes } from "@/lib/coupons/campaignPrefill";
import { campusOf, matchSat, type BoardCampaign, type BoardStore, type SatStore } from "@/app/dashboard/admin/campaign/campaignApi";
import { codeCard, cover, emptyDeck, place, ticketSpot, type Deck } from "./deck";

/**
 * 캠페인 보드 → 카드 묶음 (1223). 보드와 매장 정보는 읽기만 하고, 채운 값은 카드에서 고쳐도 보드로 돌아가지 않는다.
 * 못 찾은 값은 지어내지 않고 빈칸으로 둔다 — 화면이 「채울 것」으로 알린다.
 */

export interface CodeRow { code: string; state: "open" | "scheduled" | "closed"; wallet: string; title: string }

/** 「연말」 → 「연말 기획전」. 이미 기획전 · 캠페인 · 이벤트로 끝나면 그대로 */
export const eventName = (name: string) => {
  const n = name.trim();
  return !n || /(기획전|캠페인|이벤트|페스티벌|축제)$/.test(n) ? n : `${n} 기획전`;
};

/** 이 캠페인 코드 — 열린 것, 시작 전 순. 닫힌 코드는 넣지 않는다(지난번 같은 이름 캠페인의 코드가 섞인다). 앱은 대소문자를 가리지 않아 아윤 카드처럼 소문자로 쓴다 */
export function codeFor(c: Pick<BoardCampaign, "name">, codes: CodeRow[] | null, titleMax: number): string {
  if (!codes) return "";
  const rank = { open: 0, scheduled: 1, closed: 2 };
  const mine = campaignCodes(codes.filter((x) => x.state !== "closed"), c, titleMax).sort((a, b) => rank[a.state] - rank[b.state]);
  return mine[0]?.code.toLowerCase() ?? "";
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");

/** 보드는 누구나 고칠 수 있는 곳이다 — 모양이 다른 값은 빈칸으로 바꿔 이 화면이 죽지 않게 한다. 지운 것과 id 없는 것은 뺀다 */
export function safeBoard(raw: unknown): { campaigns: BoardCampaign[]; stores: BoardStore[] } {
  const o = obj(raw), alive = (x: Record<string, unknown>) => !x.deleted && str(x.id);
  return {
    campaigns: list(o.campaigns).filter(alive).map((c) => ({
      id: str(c.id), name: str(c.name), start: day(c.start), end: day(c.end), concept: "", guide: "", status: str(c.status), stageOverride: str(c.stageOverride) || null,
      links: list(c.links).filter((l) => str(l.storeId)).map((l) => ({ storeId: str(l.storeId), coupon: str(l.coupon), conditions: str(l.conditions) })),
    })),
    stores: list(o.stores).filter(alive).map((s) => ({ id: str(s.id), name: str(s.name), area: str(s.area), location: str(s.location), category: str(s.category) })),
  };
}

export function deckFromCampaign(c: BoardCampaign, boardStores: BoardStore[], sat: SatStore[], code: string): { deck: Deck; unmatched: string[] } {
  const ev = eventName(str(c.name));
  const stores = c.links.flatMap((l) => {
    const s = boardStores.find((x) => x.id === l.storeId && !x.deleted);
    return s ? [{ s, l }] : [];
  });
  const unmatched: string[] = [];
  const cards = stores.map(({ s, l }, i) => {
    const hit = matchSat(s, sat);
    if (!hit) unmatched.push(str(s.name));
    return place({ name: str(s.name), school: s.area ? campusOf(s) : "", addr: str(s.location), a: ev ? `${ev} 쿠폰` : "쿠폰", b: str(l.coupon), c: str(l.conditions), rid: hit?.restaurant_id ?? null, ...ticketSpot(i) });
  });
  const period = c.start && c.end ? `${c.start} ~ ${c.end}` : "";
  const deck = emptyDeck("camp", [
    cover({ side: ev ? `${str(c.name)} 쿠폰 혜택` : "쿠폰 혜택" }),
    ...(cards.length ? cards : [place()]),
    codeCard({ a: ev ? `${ev} 쿠폰 코드` : "쿠폰 코드", b: code, c: period }),
  ], { name: ev, from: str(c.name) });
  return { deck, unmatched };
}
