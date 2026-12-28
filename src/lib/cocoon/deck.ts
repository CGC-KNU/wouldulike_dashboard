/**
 * Cocoon(카드뉴스) 카드 묶음 — 모양과 규칙 (1223). 브라우저에 기대지 않는 계산만 둔다(tests/cocoon.test.ts).
 *
 * 아윤 규칙(#sat-astro 1223):
 *   · 표지와 마지막 장(쿠폰 코드 · 마무리) 사진은 내용 장에 쓴 사진 중에서만. 자르기까지 물려받는다 —
 *     내용 장에서 잘라낸 와이파이 비밀번호나 QR 이 표지에 다시 보이면 안 된다. 직접 옮기거나 확대하면(own) 그때부터 따로.
 *   · 카드와 캡션에 「·」「–」「—」 금지.
 */

export const W = 1080;
export const H = 1440;

export type Kind = "표지" | "혜택" | "장소" | "쿠폰 코드" | "메뉴" | "공지 내용" | "마무리";
export type DeckType = "camp" | "pop" | "shop" | "month" | "notice";
export const TYPE_LABEL: Record<DeckType, string> = { camp: "캠페인", pop: "팝업과 세일", shop: "매장 소개", month: "이달의 쿠폰", notice: "공지" };

/** 카드에 놓인 사진 — 원본은 deck.photos 에 하나만 두고 자리만 적는다 */
export interface Placed { key: string; z: number; x: number; y: number; own?: boolean; auto?: boolean }
export interface PhotoData { d: string; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface LabelTag { t: string; s: "연한" | "진한" | "말풍선"; x: number; y: number }

/** 허브에서 온 혜택 — 카드에는 안 그리고 만드는 화면에만 보여 준다 */
export interface Source { id: number; title: string; url: string; from: string; until: string; period: string; who: string; /** 줄여서 넣었을 때만 원래 내용 */ full: string; check: "사람 검수" | "자동 검증" }

export interface Card {
  id: string;
  k: Kind;
  photo: Placed | null;
  in2: Placed | null;
  box?: Box;
  bg?: string;
  chip?: string; side?: string; t1?: string; t2?: string; credit?: string;
  name?: string; school?: string; addr?: string; date?: string; hours?: string;
  /** 티켓 */
  tk?: boolean; a?: string; b?: string; c?: string; tx?: number; ty?: number; r?: number;
  g1?: string; g2?: string; body?: string; labels?: LabelTag[];
  /** 세틀라이트 매장 번호 — 등록 사진을 읽을 때만 쓴다 */
  rid?: number | null;
  /** 혜택 카드 — 크게 보일 값(74%, 1+1)과 대상 */
  big?: string; who?: string;
  src?: Source;
}

export interface Deck {
  v: 4;
  type: DeckType;
  accent: string;
  /** true 면 강조색이 표지 사진을 따라간다 */
  auto: boolean;
  label: string;
  topic: string;
  name: string;
  hook: number;
  caption: string;
  /** 캡션을 손으로 고쳤으면 카드가 바뀌어도 덮지 않는다 */
  capHand: boolean;
  cards: Card[];
  photos: Record<string, PhotoData>;
  /** 불러온 캠페인 이름 — 화면 제목용 */
  from?: string;
}

export type TextKey = "chip" | "side" | "t1" | "t2" | "credit" | "name" | "school" | "addr" | "date" | "hours" | "a" | "b" | "c" | "g1" | "g2" | "body" | "big" | "who";
export const FIELDS: Record<Kind, { k: TextKey; label: string; area?: boolean; ph?: string }[]> = {
  표지: [{ k: "chip", label: "칩" }, { k: "side", label: "칩 옆 글" }, { k: "t1", label: "제목 첫 줄", ph: "예: 올 한 해 마무리는 여기서!" }, { k: "t2", label: "제목 둘째 줄", ph: "예: [연말 모이기 좋은 맛집]" }, { k: "body", label: "목록 (사진이 없을 때만 보임)", area: true }, { k: "credit", label: "사진 출처" }],
  혜택: [{ k: "chip", label: "칩" }, { k: "big", label: "크게 보일 값", ph: "예: 50%" }, { k: "t1", label: "제목" }, { k: "body", label: "혜택 내용", area: true }, { k: "date", label: "기간" }, { k: "addr", label: "장소" }, { k: "c", label: "조건" }, { k: "who", label: "대상" }, { k: "credit", label: "사진 출처" }],
  장소: [{ k: "name", label: "이름" }, { k: "school", label: "학교" }, { k: "addr", label: "주소나 장소" }, { k: "date", label: "기간" }, { k: "hours", label: "영업시간" }, { k: "body", label: "가게 소개 (캡션에만 들어감)", area: true }, { k: "credit", label: "사진 출처" }],
  "쿠폰 코드": [{ k: "t1", label: "제목 첫 줄" }, { k: "t2", label: "제목 둘째 줄" }, { k: "a", label: "티켓 윗줄" }, { k: "b", label: "쿠폰 코드" }, { k: "c", label: "기간" }, { k: "g1", label: "안내 첫 줄" }, { k: "g2", label: "안내 둘째 줄" }],
  메뉴: [{ k: "name", label: "메뉴 이름" }, { k: "g1", label: "설명 첫 줄" }, { k: "g2", label: "설명 둘째 줄" }, { k: "credit", label: "사진 출처" }],
  "공지 내용": [{ k: "chip", label: "칩" }, { k: "t1", label: "제목" }, { k: "body", label: "내용", area: true }],
  마무리: [{ k: "g1", label: "안내 첫 줄" }, { k: "g2", label: "안내 둘째 줄" }],
};

let seq = 0;
const nid = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;
const base = (k: Kind): Card => ({ id: nid(), k, photo: null, in2: null });

export const cover = (o: Partial<Card> = {}): Card => ({ ...base("표지"), chip: "기획전", side: "", t1: "", t2: "", credit: "", box: { x: 691, y: 570, w: 324, h: 340 }, ...o });
export const place = (o: Partial<Card> = {}): Card => ({ ...base("장소"), name: "", school: "", addr: "", date: "", hours: "", credit: "", tk: true, a: "", b: "", c: "", tx: 800, ty: 380, r: 8, box: { x: 82, y: 726, w: 336, h: 346 }, ...o });
export const DARK = "#1B1464";
export const benefit = (o: Partial<Card> = {}): Card => ({ ...base("혜택"), chip: "혜택", big: "", t1: "", body: "", date: "", addr: "", c: "", who: "", credit: "", bg: DARK, ...o });
export const codeCard = (o: Partial<Card> = {}): Card => ({ ...base("쿠폰 코드"), t1: "방금 본 장소", t2: "혜택 받아가세요", a: "쿠폰 코드", b: "", c: "", tx: 540, ty: 730, r: -6.2, g1: "[‘우주라이크’] 앱에 이 코드를 입력하면", g2: "참여 매장 쿠폰을 받을 수 있어요", ...o });
export const closing = (o: Partial<Card> = {}): Card => ({ ...base("마무리"), g1: "팔로우하고 더 많은 혜택 받아가세요 :)", g2: "", ...o });
export const menu = (o: Partial<Card> = {}): Card => ({ ...base("메뉴"), name: "", g1: "", g2: "", credit: "", labels: [], box: { x: 82, y: 726, w: 336, h: 346 }, ...o });
export const noteCard = (o: Partial<Card> = {}): Card => ({ ...base("공지 내용"), chip: "", t1: "", body: "", bg: "#1B1464", ...o });

/** 티켓 자리 — 아윤 예시처럼 오른쪽 위와 왼쪽 아래를 번갈아 */
export const ticketSpot = (i: number) => (i % 2 ? { tx: 290, ty: 980, r: -9.5 } : { tx: 800, ty: 380, r: 8 });

export const emptyDeck = (type: DeckType, cards: Card[], o: Partial<Deck> = {}): Deck => ({
  v: 4, type, accent: "#FFE175", auto: true, label: "#FE8BB3", topic: "", name: "", hook: 0, caption: "", capHand: false, cards, photos: {}, ...o,
});

export const PRESET: Record<DeckType, () => Deck> = {
  camp: () => emptyDeck("camp", [cover({ side: "쿠폰 혜택" }), place(), place(ticketSpot(1)), codeCard()]),
  pop: () => emptyDeck("pop", [cover({ chip: "혜택", side: "팝업 모음", bg: DARK }), benefit(), benefit(), closing({ bg: DARK })]),
  shop: () => emptyDeck("shop", [cover({ chip: "" }), menu(), menu(), place({ tk: false }), closing({ g1: "가 보고 싶은 친구에게 공유해 주세요 :)" })]),
  month: () => emptyDeck("month", [cover({ chip: "이달의 쿠폰" }), place(), place(ticketSpot(1)), closing({ g1: "우주라이크 앱에서", g2: "이번 달 쿠폰을 받아가세요" })]),
  notice: () => emptyDeck("notice", [cover({ chip: "공지", side: "우주라이크", bg: "#1B1464" }), noteCard(), noteCard({ chip: "해야 할 일" }), closing({ g1: "궁금한 점은 DM으로 편하게 물어봐 주세요", bg: "#1B1464" })]),
};

export const copyCard = (c: Card): Card => ({ ...structuredClone(c), id: nid() });

/* ─────────────── 사진 규칙 ─────────────── */

/** 내용 장 사진 중에서만 고르는 카드 */
export const picksOnly = (c: Pick<Card, "k">) => c.k === "표지" || c.k === "쿠폰 코드" || c.k === "마무리";
export type Slot = "photo" | "in2";
export const frameOf = (c: Card, s: Slot): [number, number] => (s === "photo" || !c.box ? [W, H] : [c.box.w, c.box.h]);

export interface PoolItem { p: Placed; n: number; f: [number, number] }
/** 내용 장에 쓴 사진 — 같은 사진은 처음 것만 */
export function pool(d: Deck): PoolItem[] {
  const m = new Map<string, PoolItem>();
  d.cards.forEach((c, i) => {
    if (picksOnly(c)) return;
    for (const s of ["photo", "in2"] as const) {
      const p = c[s];
      if (p && d.photos[p.key] && !m.has(p.key)) m.set(p.key, { p, n: i + 1, f: frameOf(c, s) });
    }
  });
  return [...m.values()];
}

const fit = (ph: PhotoData, [w, h]: [number, number]) => Math.max(w / ph.w, h / ph.h);
/** 사진이 틀 밖으로 비지 않게 자리를 맞춘다 */
export function clampPlaced(p: Placed, ph: PhotoData, f: [number, number]): Placed {
  const z = Math.min(3, Math.max(1, p.z || 1));
  const s = fit(ph, f) * z;
  const mx = Math.max(0, (ph.w * s - f[0]) / 2);
  const my = Math.max(0, (ph.h * s - f[1]) / 2);
  return { ...p, z, x: Math.max(-mx, Math.min(mx, p.x || 0)), y: Math.max(-my, Math.min(my, p.y || 0)) };
}
/** 내용 장의 자르기를 다른 크기의 틀로 옮긴다 */
export function take(o: PoolItem, f: [number, number], ph: PhotoData): Placed {
  const k = fit(ph, f) / fit(ph, o.f);
  return clampPlaced({ key: o.p.key, z: o.p.z, x: o.p.x * k, y: o.p.y * k }, ph, f);
}

/** 표지와 마지막 장 사진을 규칙에 맞춘다. changed = 규칙 때문에 사진이 바뀐 카드 번호. 안 쓰는 사진은 버린다 */
export function syncPhotos(d: Deck): { deck: Deck; changed: number[] } {
  const P = pool(d);
  const main = P.filter((o) => o.f[0] === W);
  const changed: number[] = [];
  const cards = d.cards.map((c, i) => {
    if (!picksOnly(c)) return c;
    const n = { ...c };
    for (const s of ["photo", "in2"] as const) {
      const p = n[s];
      if (!p) continue;
      const src = P.find((o) => o.p.key === p.key);
      if (!src) { n[s] = null; changed.push(i + 1); }
      else if (!p.own) n[s] = { ...take(src, frameOf(n, s), d.photos[p.key]), ...(p.auto ? { auto: true } : {}) };
    }
    // 직접 고르기 전에는 표지 = 첫 내용 장, 마지막 장 = 마지막 내용 장 사진을 따라간다
    if (main.length && (n.photo ? n.photo.auto && !n.photo.own : !n.bg || c.photo)) {
      const src = n.k === "표지" ? main[0] : main[main.length - 1];
      n.photo = { ...take(src, [W, H], d.photos[src.p.key]), auto: true };
    }
    return n;
  });
  const used = new Set(cards.flatMap((c) => [c.photo?.key, c.in2?.key]).filter(Boolean) as string[]);
  const photos = Object.fromEntries(Object.entries(d.photos).filter(([k]) => used.has(k)));
  return { deck: { ...d, cards, photos }, changed: [...new Set(changed)] };
}

/* ─────────────── 점검 ─────────────── */

const BANNED = /[·–—]/;
const texts = (c: Card) => [c.big, c.who, ...(c.k === "혜택" ? [c.c] : []), c.chip, c.side, c.t1, c.t2, c.credit, c.name, c.school, c.addr, c.date, c.hours, c.g1, c.g2, c.body, ...(c.tk || c.k === "쿠폰 코드" ? [c.a, c.b, c.c] : []), ...(c.labels ?? []).map((l) => l.t)];
const blank = (s?: string) => !(s ?? "").replace(/[[\]]/g, "").trim();

/** 비어 있거나 기간이 지나 내보낼 수 없는 칸 — 카드 번호는 1부터, 캡션은 0. today = YYYY-MM-DD(KST) */
export function missing(d: Deck, today = ""): { n: number; what: string }[] {
  const out: { n: number; what: string }[] = [];
  d.cards.forEach((c, i) => {
    const add = (what: string) => out.push({ n: i + 1, what });
    if (!c.photo && !c.bg) add("사진");
    if (c.k === "표지" && blank(c.t1) && blank(c.t2)) add("제목");
    if (c.k === "혜택") { if (blank(c.t1)) add("제목"); if (blank(c.body) && blank(c.big)) add("혜택 내용"); if (today && c.src?.until && c.src.until < today) add("기간이 지난 혜택"); }
    if (c.k === "장소") {
      if (blank(c.name)) add("이름");
      if (blank(c.addr)) add("주소");
      if (c.tk && blank(c.b)) add("쿠폰 혜택");
    }
    if (c.k === "쿠폰 코드") { if (blank(c.b)) add("쿠폰 코드"); if (blank(c.c)) add("기간"); }
    if (c.k === "메뉴" && blank(c.name)) add("메뉴 이름");
    if (c.k === "공지 내용") { if (blank(c.t1)) add("제목"); if (blank(c.body)) add("내용"); }
  });
  if (!d.caption.trim()) out.push({ n: 0, what: "캡션" });
  return out;
}
/** 쓰지 않기로 한 기호가 있는 곳 */
export function banned(d: Deck): string[] {
  const out = d.cards.flatMap((c, i) => (texts(c).some((t) => BANNED.test(t ?? "")) ? [`${i + 1}번 카드`] : []));
  if (BANNED.test(d.caption)) out.push("캡션");
  return out;
}

/* ─────────────── 작업 파일 ─────────────── */

/** 눌러서 열 수 있는 주소만 — javascript: 같은 것은 버린다 */
export const webUrl = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v) ? v : "");
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const HEX = /^#[0-9a-f]{6}$/i;
const IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const photoKey = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return `p${(h >>> 0).toString(36)}${s.length.toString(36)}`;
};
/** 한 칸 글자 수 — 입력할 때와 작업 파일을 읽을 때 같은 값을 써야 저장한 게 그대로 열린다 */
export const TEXT_MAX = 2000;
/** 인스타 한 게시물 상한. 매장이 많은 캠페인은 처음부터 넘을 수 있어 파일을 읽을 때는 막지 않는다 */
export const CARD_MAX = 20;
const STR: TextKey[] = ["chip", "side", "t1", "t2", "credit", "name", "school", "addr", "date", "hours", "a", "b", "c", "g1", "g2", "body", "big", "who"];

/**
 * 저장한 작업 파일을 읽는다 — Cocoon v4 와 그 앞 단독 화면(v1~v3)의 파일 둘 다. 모르는 칸은 버리고, 모양이 다르면 null.
 * 앞 판은 사진 크기를 안 적어서 measure 로 잰다.
 */
export async function parseWork(raw: unknown, measure: (d: string) => Promise<{ w: number; h: number }>): Promise<Deck | null> {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.cards) || !o.cards.length || o.cards.length > 200) return null;
  const v4 = o.v === 4;
  const type = (["camp", "pop", "shop", "month", "notice"] as const).find((t) => t === o.type) ?? "camp";
  const photos: Record<string, PhotoData> = {};
  const addPhoto = async (d: unknown): Promise<string | null> => {
    if (typeof d !== "string" || !IMG.test(d)) return null;
    const key = photoKey(d);
    if (!photos[key]) {
      const m = await measure(d).catch(() => null);
      if (!m || !(m.w > 0) || !(m.h > 0)) return null;
      photos[key] = { d, ...m };
    }
    return key;
  };
  const cards: Card[] = [];
  for (const rc of o.cards as Record<string, unknown>[]) {
    const k = (rc?.k === "팔로우" ? "마무리" : rc?.k) as Kind;
    if (!Object.hasOwn(FIELDS, k)) return null;
    const c: Card = { ...base(k) };
    for (const f of STR) if (typeof rc[f] === "string") c[f] = (rc[f] as string).slice(0, TEXT_MAX);
    if (typeof rc.bg === "string" && HEX.test(rc.bg)) c.bg = rc.bg;
    if (typeof rc.tk === "boolean") c.tk = rc.tk;
    for (const f of ["tx", "ty", "r"] as const) if (isNum(rc[f])) c[f] = rc[f] as number;
    if (isNum(rc.rid)) c.rid = rc.rid;
    const sr = rc.src as Source | undefined;
    if (sr && typeof sr === "object" && isNum(sr.id)) {
      const t = (v: unknown) => (typeof v === "string" ? v.slice(0, TEXT_MAX) : "");
      c.src = { id: sr.id, title: t(sr.title), url: webUrl(sr.url), from: t(sr.from), until: t(sr.until), period: t(sr.period), who: t(sr.who), full: t(sr.full), check: sr.check === "사람 검수" ? "사람 검수" : "자동 검증" };
    }
    const b = rc.box as Box | undefined;
    if (b && [b.x, b.y, b.w, b.h].every(isNum) && b.w > 0 && b.h > 0) c.box = { x: b.x, y: b.y, w: b.w, h: b.h };
    if (Array.isArray(rc.labels)) c.labels = (rc.labels as LabelTag[]).filter((l) => l && typeof l.t === "string" && isNum(l.x) && isNum(l.y)).map((l) => ({ t: l.t.slice(0, TEXT_MAX), s: l.s === "진한" || l.s === "말풍선" ? l.s : "연한", x: l.x, y: l.y }));
    else if (k === "메뉴") c.labels = [];
    for (const s of ["photo", "in2"] as const) {
      const p = rc[s] as Record<string, unknown> | null | undefined;
      if (!p || (s === "in2" && !c.box)) continue;
      const src = v4 ? (o.photos as Record<string, PhotoData> | undefined)?.[String(p.key)]?.d : p.d;
      const key = await addPhoto(src);
      if (!key) continue;
      const own = v4 ? p.own === true : picksOnly(c);
      c[s] = clampPlaced({ key, z: isNum(p.z) ? p.z : 1, x: isNum(p.x) ? p.x : 0, y: isNum(p.y) ? p.y : 0, ...(own ? { own: true } : v4 && s === "photo" && p.auto === true ? { auto: true } : {}) }, photos[key], frameOf(c, s));
    }
    // 티켓과 쿠폰 코드는 자리가 없으면 그릴 수 없다
    if (k === "장소" || k === "쿠폰 코드") { const t = k === "장소" ? ticketSpot(0) : { tx: 540, ty: 730, r: -6.2 }; c.tx ??= t.tx; c.ty ??= t.ty; c.r ??= t.r; }
    cards.push(c);
  }
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return emptyDeck(type, cards, {
    accent: HEX.test(str(o.accent)) ? str(o.accent) : "#FFE175",
    auto: v4 ? o.auto === true : o.am === "auto",
    label: HEX.test(str(o.label)) ? str(o.label) : "#FE8BB3",
    topic: str(o.topic), name: str(o.name), hook: isNum(o.hook) ? o.hook : isNum(o.hk) ? o.hk : 0,
    caption: str(v4 ? o.caption : o.cap), capHand: v4 ? o.capHand === true : Boolean(str(o.cap)),
    from: str(o.from) || undefined, photos,
  });
}
