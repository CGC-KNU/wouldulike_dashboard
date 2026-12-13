/**
 * 연간 캠페인 보드 데이터 — 아윤 원본 사이트(campaigns.js)와 **같은 규칙**으로 읽고 쓴다(1213).
 *
 * 원본이 계속 정상 동작해야 하므로:
 *   · 저장은 「최신 읽기 → 변경 적용 → 저장」, 409(팀원이 먼저 저장)면 최대 3번 다시.
 *   · 저장 때 살아 있는 캠페인마다 status 를 지금 단계로 다시 적는다(원본과 같음).
 *   · 삭제는 지우지 않고 deleted 묘비로 바꾼다(원본과 같은 모양). 매장 삭제는 deleted: true 만.
 *   · 모르는 필드는 건드리지 않는다 — 받은 객체를 그대로 고쳐서 돌려보낸다.
 * 중계는 /api/campaign/workspace (DB 주소 · 키는 서버가 원본 페이지에서 읽는다).
 */

export const STAGES = ["기획 완료", "쿠폰 완료", "진행 중", "종료"] as const;
export type Stage = (typeof STAGES)[number];
export const CAMPUSES = ["경북대", "계명대", "영남대"];
export const CATEGORIES = ["한식", "양식", "일식", "중식", "분식", "멕시칸", "아시아식", "치킨", "샐러드·샌드위치", "카페", "술집", "퓨전", "미분류"];

export interface BoardLink {
  storeId: string;
  coupon?: string;
  conditions?: string;
  status?: string;
  memo?: string;
  [k: string]: unknown;
}
export interface BoardCampaign {
  id: string;
  name: string;
  start: string;
  end: string;
  concept: string;
  guide: string;
  status: string;
  stageOverride?: string | null;
  links: BoardLink[];
  deleted?: boolean;
  [k: string]: unknown;
}
export interface BoardStore {
  id: string;
  name: string;
  area: string;
  location: string;
  category: string;
  deleted?: boolean;
  [k: string]: unknown;
}
export interface Workspace {
  revision: number;
  campaigns: BoardCampaign[];
  stores: BoardStore[];
  [k: string]: unknown;
}

/** KST 오늘 — 원본과 같은 sv-SE 포맷(YYYY-MM-DD) */
export function todayKst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** 날짜 · 매장 연결로 정해지는 단계 */
export function autoStage(c: BoardCampaign, today = todayKst()): Stage {
  if (today > c.end) return "종료";
  if (today >= c.start) return "진행 중";
  return c.links.length ? "쿠폰 완료" : "기획 완료";
}
/** 수동 지정이 있으면 그게 우선 */
export function stageOf(c: BoardCampaign, today = todayKst()): Stage {
  return (STAGES as readonly string[]).includes(c.stageOverride ?? "") ? (c.stageOverride as Stage) : autoStage(c, today);
}

/** 상권 → 캠퍼스(원본 D) */
export function campusOf(s: Pick<BoardStore, "area">): string {
  const a = (s.area ?? "").trim();
  const n = a.normalize("NFKC").replace(/\s/g, "");
  return CAMPUSES.find((k) => n.startsWith(k)) || a || "미분류";
}
/** 업종(원본 S) — 옛 이름을 지금 분류로 */
export function categoryOf(s: Pick<BoardStore, "category">): string {
  const c = s.category;
  if (c === "디저트·음료") return "카페";
  if (c === "주점") return "술집";
  if (c === "식당" || c === "기타") return "미분류";
  return c || "미분류";
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");

/** "2026-12-22" → "12.22" */
export const md = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}` : d || "?");
export const periodLabel = (c: Pick<BoardCampaign, "start" | "end">) =>
  `${c.start.replaceAll("-", ".")} ~ ${(c.start.slice(0, 4) === c.end.slice(0, 4) ? c.end.slice(5) : c.end).replaceAll("-", ".")}`;

export class BoardError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export async function readWorkspace(): Promise<Workspace> {
  const res = await fetch("/api/campaign/workspace", { cache: "no-store" });
  if (!res.ok) throw new BoardError("공유 보드를 불러오지 못했습니다.", res.status);
  return (await res.json()) as Workspace;
}

/** 살아 있는 캠페인만 — 화면은 이것만 본다 */
export const live = (w: Workspace): Workspace => ({ ...w, campaigns: w.campaigns.filter((c) => !c.deleted) });

/**
 * 원본 qt + x 와 같은 저장. mutate 는 **최신** 워크스페이스(살아 있는 캠페인만)를 고친다.
 * mutate 안에서 throw 하면 저장하지 않고 그 말을 그대로 올린다.
 */
export async function saveWorkspace(mutate: (w: Workspace) => void): Promise<Workspace> {
  for (let attempt = 1; ; attempt++) {
    const raw = await readWorkspace();
    const next = live(raw);
    next.campaigns = [...next.campaigns];
    mutate(next);
    const today = todayKst();
    for (const c of next.campaigns) c.status = stageOf(c, today);
    next.campaigns.push(...raw.campaigns.filter((c) => c.deleted));
    const res = await fetch("/api/campaign/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    if (res.ok) return live((await res.json()) as Workspace);
    if (res.status === 409 && attempt < 3) continue;
    throw new BoardError(res.status === 409 ? "팀원이 먼저 저장했습니다. 다시 저장해 주세요." : "저장하지 못했습니다. 연결을 확인해 주세요.", res.status);
  }
}

/**
 * 원본 z — 내가 본 값(base)에서 바뀐 칸만 덮어쓴다. 그 사이 다른 사람이 같은 칸을 다르게 고쳤으면 멈춘다.
 */
export function applyChanges<T extends Record<string, unknown>>(target: T | undefined, base: Partial<T>, values: Partial<T>): void {
  if (!target) throw new BoardError("대상이 바뀌었습니다. 새로고침해 주세요.");
  for (const [k, v] of Object.entries(values)) {
    if (v === (base as Record<string, unknown>)[k]) continue;
    const now = (target as Record<string, unknown>)[k];
    if (now !== (base as Record<string, unknown>)[k] && now !== v) throw new BoardError("같은 항목이 다른 곳에서 수정됐습니다. 새로고침 후 확인해 주세요.");
    (target as Record<string, unknown>)[k] = v;
  }
}

/** 캠페인 삭제 묘비 — 원본과 같은 모양 */
export const tombstone = (id: string): BoardCampaign => ({ id, deleted: true, name: "", start: "", end: "", concept: "", guide: "", status: "종료", links: [] });

/* ─────────────── 세틀라이트 매장과 맞추기 ─────────────── */

export interface SatStore {
  restaurant_id: number;
  name: string;
  tier: string | null;
  is_affiliate: boolean;
  campus: string | null;
  contract_ends_on: string | null;
  mode: string | null;
}

/** 비교용 이름 — 괄호 · 띄어쓰기 · 문장부호를 지우고 소문자 */
export function normName(s: string): string {
  return (s || "").normalize("NFKC").toLowerCase().replace(/\([^)]*\)/g, "").replace(/[\s·.,\-_/'"&]+/g, "");
}
/** 지점 꼬리(경대점 · 계명대본점 · 북문점 …)를 뗀 이름 */
export function coreName(s: string): string {
  return normName(s).replace(/(경북대|경대|계명대|계대|영남대|영대|경산|대구|북문|정문|서문|동문|쪽문|신매|직영)*(본점|점)$/, "");
}

/** 세틀라이트 캠퍼스 글 → 보드 상권 */
export const areaFromCampus = (campus: string | null) => CAMPUSES.find((k) => (campus ?? "").replace(/\s/g, "").includes(k)) ?? (campus ?? "");

/**
 * 보드 매장 하나 → 세틀라이트 매장(없으면 null). 정확히 같은 이름 → 지점 꼬리 뗀 이름이 하나만 맞을 때.
 * 꼬리를 뗀 비교는 캠퍼스가 같아야 짝으로 본다 — 「OO 계대점」과 「OO 경대점」을 같은 매장으로 보지 않게.
 */
export function matchSat(store: Pick<BoardStore, "name" | "area">, sat: SatStore[]): SatStore | null {
  const name = store.name;
  const n = normName(name);
  if (!n) return null;
  const exact = sat.filter((s) => normName(s.name) === n);
  if (exact.length) return exact.find((s) => s.is_affiliate) ?? exact[0];
  const c = coreName(name);
  if (c.length < 2) return null;
  const area = campusOf(store);
  const core = sat.filter((s) => coreName(s.name) === c && (!s.campus || !CAMPUSES.includes(area) || areaFromCampus(s.campus) === area));
  if (core.length === 1) return core[0];
  if (core.length > 1) return core.find((s) => s.is_affiliate) ?? null;
  return null;
}

export const planLabel = (tier: string | null) => (tier === "CONTENT" || tier === "PREMIUM" ? "Premium" : tier === "BOOST" ? "Boost" : "무료");
export const contractEnded = (s: SatStore, today = todayKst()) => !s.is_affiliate || Boolean(s.contract_ends_on && s.contract_ends_on < today);
