import { bigOf, daysOf, isPopup, kindOf, tierOf } from "@/app/dashboard/admin/hub/pull";
import type { HubItem } from "@/app/dashboard/admin/hub/hubApi";
import { normName, type SatStore } from "@/app/dashboard/admin/campaign/campaignApi";
import { DARK, benefit, closing, cover, emptyDeck, menu, place, ticketSpot, webUrl, type Card, type Deck } from "./deck";

/**
 * 고르기 한 번에 표지부터 마지막 장까지 (1228 아윤: 「피그마로 만드는 거랑 큰 차이가 없다」).
 * 허브 혜택 · 매장 정보 · 한정쿠폰을 카드로 옮긴다. 읽은 값만 쓰고 없는 값은 빈칸으로 둔다. 제목만 정해진 문장 틀에서 고른다.
 */

/** 카드에 쓰지 않기로 한 기호를 바꾼다 */
export const tidy = (s: string | null | undefined) =>
  (s ?? "").replace(/(\d)\s*[–—]\s*(\d)/g, "$1~$2").replace(/\s*·\s*/g, ", ").replace(/\s+[–—]\s+/g, ", ").replace(/[–—]/g, " ").replace(/[ \t]+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "").trim();

/** 검수하며 적은 말(「원문 미기재」 「연령 표기 없음」)은 카드에 안 싣는다 — 괄호째 또는 문장째 뺀다 */
const NOTE = /원문|미기재|미표기|표기 없|이미지에는|이미지 기준|추정/;
export const noNotes = (s: string | null | undefined) =>
  tidy((s ?? "").replace(/\s*[([]([^()[\]]*)[)\]]/g, (m, x) => (NOTE.test(x) ? "" : m)).split(/(?<=\.)\s+/).filter((x) => !NOTE.test(x)).join(" "));
/** 카드 한 장에 들어갈 만큼만 — 문장이나 쉼표에서 끊는다. 다 들어가면 그대로 */
export function shorten(s: string, max = 130): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max), at = Math.max(cut.lastIndexOf(". ") + 1, cut.lastIndexOf(", "));
  const out = cut.slice(0, at > 30 ? at : max).trim();
  // 괄호가 열린 채 끊기면 괄호 앞까지
  const open = out.lastIndexOf("(");
  return (open > out.lastIndexOf(")") && open > 20 ? out.slice(0, open) : out).replace(/[,\s]+$/, "");
}

/* ─────────────── 허브 혜택 (팝업과 세일) ─────────────── */

const until = (i: HubItem) => (/^\d{4}-\d{2}-\d{2}/.test(i.apply_until ?? "") ? i.apply_until!.slice(0, 10) : "");
const start = (i: HubItem) => (/^\d{4}-\d{2}-\d{2}/.test(i.apply_from ?? "") ? i.apply_from!.slice(0, 10) : "");
/**
 * 카드로 만들 수 있는 혜택 — 사람이 승인했거나 자동 검증을 통과했고, 기간이 남았거나 상시인 것.
 * 검수 대기, 기간을 모르는 것, 지난 것, 특정 학생회 제휴와 공공 지원은 뺀다.
 */
export function usable(i: HubItem, today: string): boolean {
  if (i.review_state !== "approved" && i.review_state !== "auto") return false;
  const t = tierOf(i);
  if (t > 2 || kindOf(i) === "public" || i.fit === "far" || !(i.title ?? "").trim()) return false;
  if (i.status === "마감") return false;
  if (until(i)) return until(i) >= today;
  const d = daysOf(i);
  return d != null ? d >= 0 : i.status === "상시";
}
export type HubCut = "all" | "popup" | "sale";
export type HubArea = "all" | "near" | "nation";
const near = (i: HubItem) => i.region === "daegu" || i.region === "gyeongbuk" || i.zone === "daegyeong";
const nation = (i: HubItem) => !i.region && !i.zone;
/** 고르는 목록 — 허브 정렬 점수(rank) 그대로 */
export function hubPicks(items: HubItem[], today: string, cut: HubCut, area: HubArea, q = ""): HubItem[] {
  const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((i) => usable(i, today) && (cut === "all" || isPopup(i) === (cut === "popup")) && (area === "all" || (area === "near" ? near(i) : nation(i))))
    .filter((i) => { const t = [i.title, i.org, i.provider, i.benefit, i.place, i.popup_info?.venue].join(" ").toLowerCase(); return w.every((x) => t.includes(x)); })
    .sort((a, b) => (b.rank ?? b.s ?? 0) - (a.rank ?? a.s ?? 0))
    .filter(once());
}
/** 같은 행사를 여러 계정이 올린 것 — 이름 앞부분과 마감이 같으면 먼저 온 것(점수 높은 것) 하나만 */
function once() {
  const seen = new Set<string>();
  return (i: HubItem) => {
    const k = [i.group_key || "", `${normName(i.title ?? "").slice(0, 9)}|${until(i)}`].filter(Boolean);
    const dup = k.some((x) => seen.has(x));
    k.forEach((x) => seen.add(x));
    return !dup;
  };
}
/** 크게 보일 값 — 조건 달린 「무료」는 크게 쓰지 않고, 「최대」가 붙은 할인은 「최대」까지 쓴다 */
export function hubBig(i: HubItem): string {
  const v = isPopup(i) ? "" : bigOf(i) ?? "", t = [i.title, i.benefit, i.cond_line].join(" ");
  if (v === "무료") return !/무료/.test([i.title, i.benefit].join(" ")) || /무료\s*배송|구매|이상|결제|가입|주문/.test(t) ? "" : v;
  return /%$/.test(v) && new RegExp(`(최대|~)\\s*${v}`).test(t) ? `최대 ${v}` : v;
}
const md = (s: string) => `${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일`;
export function hubPeriod(i: HubItem): string {
  const a = start(i), b = until(i);
  return a && b ? (a === b ? md(a) : `${md(a)} ~ ${md(b)}`) : b ? `${md(b)}까지` : i.status === "상시" ? "상시" : a ? `${md(a)}부터` : "";
}
/** 대상 — 말 전체가 「누구나」 뜻일 때만 뺀다. 「누구나(당일 영수증 3만원 이상)」처럼 조건이 붙으면 그대로 싣는다 */
const ANYONE = /^((전국|방문객|관람객) ?)?(누구나|없음|제한 없음|전체|전체 (고객|방문객)|(일반|매장)? ?방문객( 전체)?|(전국 )?(구매 )?고객)( ?\((방문객|현장 방문객|관람객|전시 관람객|구매자)\))?$/;
export const hubWho = (i: HubItem) => {
  const a = noNotes((i.audience ?? "").replace(/^(대상 )?제한 표기 없음\s*/, "")).replace(/^\(([^()]*)\)$/, "$1");
  return ANYONE.test(a) ? "" : shorten(a, 60);
};
export const hubCheck = (i: HubItem) => (i.review_state === "approved" ? "사람 검수" : "자동 검증") as "사람 검수" | "자동 검증";
/** 장소 이름, 짧으면 주소까지 */
const where = (i: HubItem) => {
  const v = noNotes(i.popup_info?.venue || i.place), a = noNotes(i.popup_info?.addr), full = v && a && !normName(a).includes(normName(v)) ? `${v}, ${a}` : a.length > v.length ? a : v;
  return full.length <= 44 ? full : v || a;
};

/** 브랜드 이름 — 「고고싱(gogosing_official)」처럼 붙은 계정 아이디는 뗀다 */
export const hubBrand = (i: HubItem) => noNotes(i.popup_info?.brand || i.provider || i.org).replace(/\s*\((?:@[^)]*|[\w.]*_[\w.]*)\)/g, "").trim();

export function hubCard(i: HubItem): Card {
  const pop = isPopup(i), body = noNotes(i.benefit), brand = hubBrand(i);
  return benefit({
    chip: pop ? "팝업" : brand.length && brand.length <= 14 ? brand : "혜택", big: hubBig(i), t1: noNotes(i.title), body: shorten(body),
    date: hubPeriod(i), addr: where(i), c: noNotes(i.cond_line), who: hubWho(i),
    src: { id: i.id, title: i.title ?? "", url: webUrl(i.source_url) || webUrl(i.link_best), from: i.provider || i.org || i.account, until: until(i), period: hubPeriod(i), who: i.audience || i.audience_label || "", full: shorten(body) === tidy(i.benefit) ? "" : i.benefit ?? "", check: hubCheck(i) },
  });
}
export function deckFromHub(items: HubItem[]): Deck {
  const pops = items.filter(isPopup).length, chip = pops === items.length ? "팝업" : pops ? "팝업과 혜택" : "혜택";
  const d = emptyDeck("pop", [
    cover({ chip, side: items.every(near) ? "대구 경북" : "", bg: DARK, body: items.map((i) => hubBrand(i) || noNotes(i.title)).filter((x, n, l) => x && l.indexOf(x) === n).slice(0, 6).join("\n") }),
    ...items.map(hubCard), closing({ bg: DARK }),
  ], { topic: chip === "팝업" ? "팝업들" : chip === "혜택" ? "혜택들" : "팝업과 혜택들", from: chip === "팝업" ? "팝업 모음" : "혜택 모음" });
  return titled(d);
}

/* ─────────────── 매장 (이달의 쿠폰, 매장 소개) ─────────────── */

/** 세틀라이트 매장 상세에서 카드에 쓰는 칸만 */
export interface StoreInfo { rid: number; name: string; address: string; description: string; menu: string; campus: string; photos: string[] }
export interface Usual { restaurant_id: number; benefit: string; benefit_subtitle?: string }

/** 「대학로15길 17-1 주비 두루향기롭다」처럼 주소 끝에 붙은 매장 이름을 뗀다 */
export function storeAddr(address: string, name: string): string {
  const w = tidy(address).split(" "), n = normName(name);
  for (let k = 1; n && k < w.length; k++) if (normName(w.slice(k).join("")) === n) return w.slice(0, k).join(" ");
  return w.join(" ");
}
/** 매장 카드 한 장. usual = 앱에 걸린 한정쿠폰 */
export function storePatch(s: StoreInfo): Partial<Card> {
  return { rid: s.rid, name: tidy(s.name), school: s.campus, addr: storeAddr(s.address, s.name) };
}
export function deckFromMonth(stores: StoreInfo[], usual: Usual[], month: number): Deck {
  const campus = [...new Set(stores.map((s) => s.campus).filter(Boolean))];
  return titled(emptyDeck("month", [
    cover({ chip: "이달의 쿠폰", side: campus.length === 1 ? `${campus[0]} ${month}월` : `${month}월` }),
    ...stores.map((s, i) => { const u = usual.find((x) => x.restaurant_id === s.rid); return place({ ...storePatch(s), a: `${month}월 쿠폰`, b: tidy(u?.benefit), c: tidy(u?.benefit_subtitle), ...ticketSpot(i) }); }),
    closing({ g1: "우주라이크 앱에서", g2: "이번 달 쿠폰을 받아가세요" }),
  ], { from: `${month}월 이달의 쿠폰`, name: `${month}월`, topic: campus.length === 1 ? `${campus[0]} 앞 맛집` : "" }));
}
export function deckFromShop(s: StoreInfo): Deck {
  const menus = s.menu.split(/[,/·\n]+/).map((m) => tidy(m)).filter(Boolean).slice(0, 4);
  // 사진이 있는 만큼만 — 장소 카드가 한 장을 쓴다. 빈 카드를 늘려 놓으면 지우는 일만 생긴다
  if (s.photos.length) menus.splice(Math.max(1, s.photos.length - 1));
  return titled(emptyDeck("shop", [
    cover({ chip: s.campus, side: "" }), place({ ...storePatch(s), tk: false, body: tidy(s.description) }),
    ...(menus.length ? menus : s.photos.length > 1 ? [""] : []).map((m) => menu({ rid: s.rid, name: m })),
    closing({ g1: "가 보고 싶은 친구에게 공유해 주세요 :)" }),
  ], { from: s.name }));
}

/* ─────────────── 표지 제목 ─────────────── */

/** 종류마다 정해진 제목 틀 — 카드 수와 이름만 넣는다. 다듬는 건 사람 몫 */
export function coverTitles(d: Deck): [string, string][] {
  const n = d.cards.filter((c) => c.k === "장소" || c.k === "혜택").length, nm = tidy(d.from), shop = tidy(d.cards.find((c) => c.k === "장소")?.name), school = d.cards.find((c) => c.k === "장소")?.school;
  if (d.type === "camp") return nm ? [[`${nm}, 어디서 모일까?`, `[쿠폰 주는 매장 ${n}곳]`], [`${tidy(d.name) || nm}`, `[${n}곳 쿠폰 한 번에]`], ["가까운 곳에서 만나는", `[${tidy(d.name) || nm}]`]] : [];
  if (d.type === "pop") {
    const all = d.cards.filter((c) => c.k === "혜택"), w = all.length && all.every((c) => c.chip === "팝업") ? `팝업 ${n}곳` : `혜택 ${n}가지`;
    return [["놓치면 아까운", `[지금 챙길 ${w}]`], ["저장해 두고 쓰는", `[${w} 모음]`], ["이번 주에 볼 만한", `[${w}]`]];
  }
  if (d.type === "month") return [[`${tidy(d.name) || "이번 달"}에 쓰기 좋은`, `[이달의 쿠폰 ${n}곳]`], ["밥 먹기 전에 챙기는", `[${tidy(d.name) || "이번 달"} 쿠폰 ${n}곳]`]];
  if (d.type === "shop") return shop ? [[`${school ? `${school} 앞` : "가볼 만한"} 여기 어때?`, `[${shop}]`], ["저장해 두고 가 볼 곳", `[${shop}]`]] : [];
  return [];
}
/** 지금 제목 다음 것. 손으로 고친 제목이면 첫 번째부터 */
export function nextTitle(d: Deck): [string, string] | null {
  const l = coverTitles(d), c = d.cards.find((x) => x.k === "표지");
  return l.length && c ? l[(l.findIndex(([a, b]) => a === c.t1 && b === c.t2) + 1) % l.length] : null;
}
export function titled(d: Deck): Deck {
  const t = nextTitle(d);
  return t ? { ...d, cards: d.cards.map((c) => (c.k === "표지" && !c.t1 && !c.t2 ? { ...c, t1: t[0], t2: t[1] } : c)) } : d;
}

/** 사진을 자동으로 넣을 자리 — 사진이 없는 매장 카드마다, 같은 매장이면 다음 사진 */
export function photoSlots(d: Deck): { id: string; rid: number; n: number }[] {
  const seen = new Map<number, number>();
  return d.cards.flatMap((c) => {
    if ((c.k !== "장소" && c.k !== "메뉴") || !c.rid || c.photo) return [];
    const n = seen.get(c.rid) ?? 0; seen.set(c.rid, n + 1);
    return [{ id: c.id, rid: c.rid, n }];
  });
}
export const storeName = (sat: SatStore[], rid: number | null | undefined) => sat.find((s) => s.restaurant_id === rid)?.name ?? "";
