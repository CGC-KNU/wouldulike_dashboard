import type { HubItem } from "./hubApi";
import { daysOf, isPopup, pctOf } from "./pull";

/**
 * 허브 「다모아」(1218) — 앱 혜택 탭 목업이 쓰는 셈. 화면(Damoa.tsx)과 떼어 둔 순수 함수라 tests/hubDamoa.test.ts 가 돌린다.
 *
 * 목업의 혜택은 허브 스냅샷에서 「전국 브랜드 혜택」만 고른다 — 우리 매장 · 학생회 칸은 제휴 매장 실명을 피하려고 가상 예시(Damoa.tsx).
 * 순서 · 묶음의 근거는 지인 설문 v4.1(12/20, 29명)과 12/13 노출 우선순위. 근거 글은 화면 오른쪽 「설계 근거」(백엔드 hub:damoa)에 있다.
 */

/** 스냅샷에는 있지만 HubItem 타입에 아직 없는 칸(hub_sync FIELDS 12/14) */
export type DamoaItem = HubItem & {
  brand?: string | null; pct?: number | null; weak?: number | null; undated?: number | null;
  /** 12/18 설문 결론 반영 칸(hub_api_regions.md §7) — 원문에 적힌 것만, 없으면 null */
  cond_line?: string | null; price_from?: number | null; price_to?: number | null;
  /** 묶음 키(food · cafe · cvs · play · life · subscription · youth) · 카드에 크게 보일 할인 폭(「20%」 「1+1」, 갈래 이름뿐이면 null) */
  group?: string | null; big?: string | null;
};

export type Cat = "food" | "cafe" | "cvs" | "fashion" | "beauty" | "culture" | "popup" | "etc";
/** 설문 「먼저 보고 싶은 순서」 — 음식 40% · 카페 21% · 편의점 12% · 패션 8%. 그 뒤는 점수가 낮아 임시 순서 */
export const CATS: Cat[] = ["food", "cafe", "cvs", "fashion", "beauty", "culture", "popup", "etc"];
export const CAT_LABEL: Record<Cat, string> = { food: "음식 · 배달", cafe: "카페 · 디저트", cvs: "편의점", fashion: "패션", beauty: "뷰티", culture: "영화 · 문화", popup: "팝업 · 행사", etc: "생활 · 구독" };

const CVS = /^(GS25|CU|이마트24|세븐일레븐|미니스톱)$/i;
const CAFE = /커피|카페|스타벅스|투썸|할리스|빽다방|공차|폴\s?바셋|배스킨|던킨|뚜레쥬르|파리바게뜨|설빙|디저트|베이커리|도넛/;
const BEAUTY = /올리브영|이니스프리|에뛰드|아모레|토니모리|미샤|뷰티|화장품|스킨케어|메이크업|향수/;

const brandOf = (i: DamoaItem) => (i.brand ?? i.provider ?? i.org ?? "").trim();

export function catOf(i: DamoaItem): Cat {
  if (isPopup(i)) return "popup";
  // 허브가 준 묶음(§7)이 음식 · 카페 · 편의점이면 그대로 — 앱이 받는 묶음과 같게. 나머지(문화 · 쇼핑 · 구독)는 설문 카테고리로 더 잘게 나눈다
  if (i.group === "food" || i.group === "cafe" || i.group === "cvs") return i.group;
  const b = brandOf(i), text = `${b} ${i.one ?? ""}`;
  if (CVS.test(b)) return "cvs";
  if (i.topic === "식음료") return CAFE.test(b) ? "cafe" : "food";
  if (i.topic === "패션뷰티") return BEAUTY.test(text) ? "beauty" : "fashion";
  if (i.topic === "문화여가") return "culture";
  if (CAFE.test(b)) return "cafe";
  return "etc";
}

/** 응모 · 추첨 — 약한 혜택(12/14). 목업 맨 위와 묶음 앞쪽에서는 뺀다 */
export const isWeak = (i: DamoaItem) => i.weak === 1 || /추첨|응모/.test(i.sl ?? "");
const pct = (i: DamoaItem) => (typeof i.pct === "number" ? i.pct : pctOf(i.sl));
const rankOf = (i: DamoaItem) => i.rank ?? i.s ?? 0;

/** 목업에 쓸 것 — 게시 중(자동 · 승인, 쓸모 2점↑) · 마감 전 · 전국 층 · 브랜드 출처. 앱과 같은 순서(rank) */
export function mockPool(items: DamoaItem[]): DamoaItem[] {
  return items
    .filter((i) => (i.review_state === "auto" || i.review_state === "approved") && (i.useful ?? 0) >= 2 && i.status !== "마감")
    .filter((i) => (i.scope_level ? i.scope_level === "national" : i.lv === "nation") && i.layer === "brand" && Boolean(brandOf(i)) && Boolean(i.one))
    .sort((a, b) => Number(isWeak(a)) - Number(isWeak(b)) || rankOf(b) - rankOf(a) || a.id - b.id);
}

/** 한 브랜드가 줄을 독차지하지 않게 브랜드마다 per 개까지 */
export function capBrand<T extends DamoaItem>(rows: T[], per: number): T[] {
  const seen = new Map<string, number>();
  return rows.filter((i) => {
    const b = brandOf(i), n = seen.get(b) ?? 0;
    seen.set(b, n + 1);
    return n < per;
  });
}

export type TopMode = "pick" | "near" | "hot" | "soon";
/** 설문 「맨 위에 있으면 좋은 것」 — 맞춤 8 · 내 주변 3 · 인기 3 · 곧 끝남 3 */
export const TOP_LABEL: Record<TopMode, string> = { pick: "오늘의 추천", near: "내 주변 혜택", hot: "지금 인기 있는 혜택", soon: "곧 끝나는 혜택" };
export const TOP_VOTES: Record<TopMode, number> = { pick: 10, near: 7, hot: 3, soon: 7 };
/** 그 줄을 지금 무엇으로 채웠는지 — 맞춤 · 위치 · 클릭 데이터가 아직 없어 대신 쓴 기준을 숨기지 않는다 */
export const TOP_HOW: Record<TopMode, string> = {
  pick: "취향 데이터 전이라 설문 1~3위(음식 · 카페 · 편의점)에서 할인 폭 큰 순",
  near: "견본 자리 반경 1km 안에 매장이 있는 브랜드 혜택(매장 좌표: 소상공인시장진흥공단 상가정보). 못 불러오면 캠퍼스 앞에 흔한 브랜드부터",
  hot: "클릭 데이터 전이라 허브 정렬 점수 순",
  soon: "마감까지 3일 안 남은 것, 급한 순",
};
const NEARBY = /^(GS25|CU|이마트24|세븐일레븐|스타벅스|메가MGC커피|컴포즈커피|이디야커피|투썸플레이스|할리스|빽다방|맥도날드|버거킹|롯데리아|맘스터치|배스킨라빈스|뚜레쥬르|올리브영)$/;

/** 「내 주변」 견본 자리 — 목업은 기기 위치를 쓰지 않고 이 좌표로 앱 공개 읽기를 부른다(상권 중심점, 사람 좌표 아님) */
export const SPOTS = [
  { key: "knu", label: "경북대 북문", lat: 35.8925, lng: 128.6095 },
  { key: "dongseong", label: "대구 동성로", lat: 35.8694, lng: 128.5956 },
  { key: "gangnam", label: "서울 강남역", lat: 37.4979, lng: 127.0276 },
  { key: "seomyeon", label: "부산 서면", lat: 35.1578, lng: 129.06 },
] as const;
export type SpotKey = (typeof SPOTS)[number]["key"];

/** 앱 공개 읽기의 가까운 매장 칸(hub_api_regions.md §8) */
export interface NearStore { name: string | null; m: number; order: number }
export type NearMap = Map<string, NearStore>;

/** 앱 응답 items → {항목 id: 가까운 매장 · 앱이 준 차례}. store_state 가 near 인 것만 */
export function nearMap(items: unknown): NearMap {
  const out: NearMap = new Map();
  if (!Array.isArray(items)) return out;
  items.forEach((raw, order) => {
    const i = raw as { id?: unknown; store_state?: unknown; near_store?: { name?: unknown; m?: unknown } | null };
    const m = Number(i?.near_store?.m);
    if (i?.store_state !== "near" || i.id == null || !Number.isFinite(m) || m < 0) return;
    const name = typeof i.near_store?.name === "string" && i.near_store.name.trim() ? i.near_store.name.trim() : null;
    out.set(String(i.id), { name, m: Math.round(m), order });
  });
  return out;
}

/** 거리 글자 — 1km 아래는 10m 단위 미터, 그 위는 소수 한 자리 km */
export function meterText(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)}m`;
  return `${(Math.round(m / 100) / 10).toFixed(1)}km`;
}

/** 카드에 붙일 한 줄 — 「경북대북문점 · 110m」. 지점 이름을 못 받았으면 거리만 */
export function nearLine(n: NearStore | undefined): string | null {
  if (!n) return null;
  return n.name ? `${n.name} · ${meterText(n.m)}` : meterText(n.m);
}

export function topRow(pool: DamoaItem[], mode: TopMode, n = 6, near?: NearMap): DamoaItem[] {
  const strong = pool.filter((i) => !isWeak(i));
  let rows: DamoaItem[];
  if (mode === "soon") {
    rows = strong.filter((i) => { const d = daysOf(i); return d != null && d >= 0 && d <= 3; }).sort((a, b) => (daysOf(a) ?? 9) - (daysOf(b) ?? 9) || rankOf(b) - rankOf(a));
  } else if (mode === "near") {
    // 가까운 매장을 받아 왔으면 그 혜택만, 앱이 준 차례대로. 아직 못 받았으면(불러오는 중 · 실패) 흔한 브랜드로 대신
    rows = near && near.size > 0
      ? strong.filter((i) => near.has(String(i.id))).sort((a, b) => near.get(String(a.id))!.order - near.get(String(b.id))!.order)
      : strong.filter((i) => NEARBY.test(brandOf(i)));
  } else if (mode === "hot") {
    rows = strong;
  } else {
    const first: Cat[] = ["food", "cafe", "cvs"];
    rows = strong.filter((i) => first.includes(catOf(i))).sort((a, b) => (pct(b) ?? 0) - (pct(a) ?? 0) || rankOf(b) - rankOf(a));
  }
  return capBrand(rows, 1).slice(0, n);
}

/** 카테고리별 묶음(설문 22 : 7) — CATS 순서, 빈 묶음은 뺀다. 묶음 앞줄은 브랜드마다 하나(같은 행사를 채널별로 올린 글이 겹쳐 보이지 않게) */
export function byCat(pool: DamoaItem[], per = 1): { cat: Cat; rows: DamoaItem[]; total: number }[] {
  return CATS.map((cat) => {
    const all = pool.filter((i) => catOf(i) === cat);
    return { cat, rows: capBrand(all, per), total: all.length };
  }).filter((g) => g.rows.length > 0);
}

/** 민찬 안 C 의 「지금」 「이번 주」 칸 — 마감 3일 안 / 최근 7일에 들어온 것 */
export function nowRows(pool: DamoaItem[], n = 6): DamoaItem[] {
  return topRow(pool, "soon", n);
}
export function weekRows(pool: DamoaItem[], today: string, n = 6): DamoaItem[] {
  const from = new Date(`${today}T00:00:00Z`).getTime() - 7 * 86400000;
  return capBrand(pool.filter((i) => !isWeak(i) && i.created_at != null && new Date(i.created_at).getTime() >= from), 1).slice(0, n);
}

/** 카드의 큰 글자 — 「50%」 「1+1」 「무료」. 세기 글이 약하면(혜택 · 추첨) 그대로 */
export const heroOf = (i: DamoaItem) => (i.big ?? "").trim() || (i.sl ?? "").trim() || "혜택";
/** 한 줄 문구(설문 짧은 한 줄 16 : 13) — 브랜드 이름으로 시작하면 떼고, 「· 기한 미확인」 같은 꼬리도 뗀다 */
export function shortLine(i: DamoaItem, max = 26): string {
  const b = brandOf(i);
  let t = (i.one ?? "").replace(/\s*·\s*(기한 미확인|소진 시까지|재고 소진 시)$/, "").trim();
  if (b && t.startsWith(b)) t = t.slice(b.length).trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** 조건 한 줄(설문 안 쓰는 이유 1위 「조건이 복잡해서」 29명 중 21명) — 허브가 원문에서 뽑은 cond_line 이 먼저, 없으면 대상 글에서 괄호 설명을 걷고 짧게.
 *  「조건 없음」이라고는 쓰지 않는다 — 못 읽은 것일 수 있다(§7) */
export function condLine(i: DamoaItem, max = 44): string {
  const own = (i.cond_line ?? "").trim();
  if (own) return own;
  const raw = (i.audience_label ?? i.audience ?? "").trim();
  if (!raw || raw === "원문에 없음") return "조건은 원문에서 확인";
  const inner = /\(([^)]+)\)/.exec(raw)?.[1] ?? "";
  let t = raw.replace(/\([^)]*\)/g, "").replace(/^전국\s*[·,]?\s*/, "").trim();
  if (/^(누구나|전체|제한 없음|전국|)$/.test(t)) t = inner && !/없음|미표기/.test(inner) ? inner : "누구나";
  t = t.replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export interface Price { from: number; to: number }
const won = (s: string) => Number(s.replace(/,/g, ""));
/** 원래가 → 할인가(설문 22 : 7). 허브의 price_from · price_to(원문에 한 쌍만 있을 때)가 먼저, 옛 스냅샷이면 혜택 글의 「1,000→700원」.
 *  가격이 원문에 없으면 그리지 않는다 — 할인율로 예시 가격을 지어내지 않는다(§7) */
export function priceOf(i: DamoaItem): Price | null {
  if (typeof i.price_from === "number" && typeof i.price_to === "number" && i.price_to < i.price_from) return { from: i.price_from, to: i.price_to };
  if (i.price_from !== undefined) return null;
  const m = /(\d{1,3}(?:,\d{3})+|\d{3,})\s*원?\s*(?:→|->)\s*(\d{1,3}(?:,\d{3})+|\d{3,})\s*원/.exec(i.benefit ?? "");
  return m && won(m[2]) < won(m[1]) ? { from: won(m[1]), to: won(m[2]) } : null;
}
export const wonText = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export type UrgMode = "today" | "dday" | "soon" | "first";
/** 설문 급함 배지 — 오늘만 13 · D-3 8 · 마감 임박 4 · 선착순 4 */
export const URG_LABEL: Record<UrgMode, string> = { today: "오늘만", dday: "D-3", soon: "마감 임박", first: "선착순" };
export const URG_VOTES: Record<UrgMode, number> = { today: 13, dday: 8, soon: 4, first: 4 };
/** 마감 3일 안일 때만 배지. 「오늘만」은 당일에만 참이라 나머지 날은 D-n, 「선착순」은 수량 글이 있을 때만 */
export function urgText(i: DamoaItem, mode: UrgMode): string | null {
  const d = daysOf(i);
  if (d == null || d < 0 || d > 3) return null;
  if (mode === "soon") return "마감 임박";
  if (mode === "first") return (i.quota ?? "").trim() ? "선착순" : "마감 임박";
  if (d === 0) return mode === "today" ? "오늘만" : "D-DAY";
  return `D-${d}`;
}

export type StuMode = "school" | "student" | "id";
/** 설문 학생 배지 — 경북대 한정 8 · 대학생 전용 7 · 학생증 인증 3 */
export const STU_VOTES: Record<StuMode, number> = { school: 13, student: 11, id: 5 };
export const stuText = (mode: StuMode, school = "경북대") => (mode === "school" ? `${school} 한정` : mode === "student" ? "대학생 전용" : "학생증 인증");

/** 기간 글 — 「12/31까지」 「상시」 「기간 표기 없음」 */
export function untilText(i: DamoaItem): string {
  if (i.apply_until) return `${Number(i.apply_until.slice(5, 7))}/${Number(i.apply_until.slice(8, 10))}까지`;
  return i.status === "상시" ? "상시" : "기간 표기 없음";
}

/** 브랜드 머리글자 칸의 색 — 외부 사진을 안 쓰는 대신(12/11) 이름에서 고른 차분한 색 */
const TILE = ["#E8E9FF", "#FFE9E0", "#E3F4EC", "#FFF3D6", "#E6F1FF", "#F4E8FF", "#FDE7EF", "#E8F3F5"];
const TILE_INK = ["#3A3DC4", "#B4491F", "#1F7A52", "#8A6100", "#1D5FA8", "#6B35B0", "#A32859", "#256B76"];
export function tileOf(name: string): { bg: string; ink: string; initial: string } {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const k = h % TILE.length;
  const initial = /^[A-Za-z0-9]/.test(name) ? name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() : name.slice(0, 1);
  return { bg: TILE[k], ink: TILE_INK[k], initial };
}
export const brandName = brandOf;

/* ── 오른쪽 메모(백엔드 hub:damoa) ── */
export type NoteSec = "basis" | "check" | "think";
export interface DamoaNote {
  id: string; sec: NoteSec; title: string; body: string; status: "open" | "decided"; decision: string;
  source: string; url: string; where: string; by: "human" | "auto"; author: string; created: string; updated: string;
}
export interface DamoaDoc { rev: number; updated_at: string | null; notes: DamoaNote[] }

/** 열린 것 먼저 → 최근에 고친 것 먼저. 근거는 올린 순서 그대로 */
export function sortNotes(notes: DamoaNote[], sec: NoteSec): DamoaNote[] {
  const rows = notes.filter((n) => n.sec === sec);
  if (sec === "basis") return rows;
  return rows.map((n, k) => ({ n, k })).sort((a, b) => Number(a.n.status === "decided") - Number(b.n.status === "decided") || b.n.updated.localeCompare(a.n.updated) || a.k - b.k).map((x) => x.n);
}
export const openCount = (notes: DamoaNote[]) => notes.filter((n) => n.sec !== "basis" && n.status === "open").length;
/** 「2026-12-18」 → 「12/18」 */
export const dayShort = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : iso);
/** 갱신 시각(ISO) → 「12/18 13:40」(한국 시간) */
export function atShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3600000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}
/** 결정 글 속 주소를 떼어 링크로 그릴 수 있게 — [글, 주소, 글 …] */
export function splitUrls(text: string): { text: string; url: boolean }[] {
  return text.split(/(https?:\/\/[^\s)]+)/).filter(Boolean).map((t) => ({ text: t, url: /^https?:\/\//.test(t) }));
}
