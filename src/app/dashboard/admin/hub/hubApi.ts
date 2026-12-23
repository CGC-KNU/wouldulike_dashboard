/**
 * 허브 데이터 읽기 · 쓰기 — 한 파일에 모은다 (1209 민열님: 「일단 세틀라이트에 붙여」).
 *
 * 수집 · 추출 · 2차 검증은 아직 민열님 맥의 hub(로컬)에서 돈다. 매 바퀴 끝에 hub_sync.py 가 게시 가능한 항목 스냅샷을
 * 백엔드(AdminConfig hub:items)에 올리고, 이 화면은 그걸 읽는다 — 맥이 꺼져 있어도 마지막 상태가 보인다(16:53 민열님).
 * 승인 · 반려 · 고치기는 백엔드에 쌓이고, 다음 바퀴에 hub 가 가져가 로컬 DB 에 반영한다.
 * 세기(s · sl) · 층(lv · where)은 hub 쪽 hub_view.py 가 붙여서 올린다.
 */

export type HubLevel = "nation" | "region" | "campus" | "dept";
export type HubStatus = "예정" | "접수중" | "마감임박" | "상시" | "마감" | "미상";

/** 「사용한 소재」 한 건(1211) — 마케팅팀이 이 혜택으로 소재를 만들어 올린 기록. 숨기지 않고 표시만 한다 */
export interface HubUsed {
  /** 사용한 날(YYYY-MM-DD) */
  at: string;
  channel: string;
  /** 기록한 사람 */
  by: string;
  note: string;
  /** 되돌리기 키 */
  rid: string;
}

/** hub.py items 한 줄 + hub_view.decorate 가 붙인 칸 */
export interface HubItem {
  id: number;
  account: string;
  school: string | null;
  org: string | null;
  provider: string | null;
  title: string | null;
  benefit: string | null;
  audience: string | null;
  verify_method: string | null;
  how_to: string | null;
  topic: string | null;
  benefit_type: string | null;
  period_type: string | null;
  apply_from: string | null;
  apply_until: string | null;
  quota: string | null;
  deadline_raw: string | null;
  evidence: string | null;
  source_url: string | null;
  // 링크 나눠 담기(12/14, 백엔드 #268 hub._links) — 옛 스냅샷이면 칸이 없다
  /** 쿠폰 받기 · 신청 페이지(http(s) 만, 없으면 null) */
  coupon_url?: string | null;
  /** 브랜드 · 공식 상세 페이지(http(s) 만, 없으면 null) */
  detail_url?: string | null;
  /** 대표 링크 = coupon_url → detail_url → source_url */
  link_best?: string | null;
  review_state: "auto" | "pending" | "approved" | "rejected" | string;
  created_at: string | null;
  layer: string | null;
  scope: string | null;
  useful: number | null;
  oneliner: string | null;
  trust: number | null;
  verify_note: string | null;
  group_key: string | null;
  status: HubStatus;
  dday: number | null;
  // hub_view.decorate
  s: number;
  sl: string;
  /** 백엔드가 원문과 견줘 고친 배지 글자(12/20) — 있으면 sl 대신 쓴다 */
  badge?: string | null;
  lv: HubLevel;
  where: string;
  one: string;
  // 백엔드가 덧입힘 — 스냅샷 뒤에 화면에서 누른 것
  reviewed_by?: string | null;
  fix_note?: string | null;
  /** 사용한 소재 기록(1211, 백엔드 #251) — 없으면 칸이 없다 */
  used?: HubUsed[];
  // 백엔드가 읽을 때마다 센다(1211) — 앱 공개 읽기(/api/hub/app/items/)와 같은 정렬 점수 · 같은 「대상」 글
  /** 정렬 점수(백엔드 astro/hub.py rank 한곳) — 우리 매장 → 단계 1~4 → 단계 안(세기 · 급함 · 브랜드 선호 · 12/18 설문 v4: 음식 · 카페 · 편의점 묶음 가산 · 할인 폭 비례 가산 · 대학생 +3 · 기간 미상 -3) → far 는 단계 맨 뒤. 클수록 위 */
  rank?: number;
  /** 오늘(KST) 기준 마감까지 남은 날 — 스냅샷 dday 는 올린 때 기준이라 낡는다 */
  days_left?: number | null;
  urgent?: boolean;
  /** 카드 「대상」 줄 — 원문에 없으면 「원문에 없음」 */
  audience_label?: string;
  // 전국판(1211, hub_api_regions.md) — 없으면 화면이 lv · where · school 로 짐작한다
  /** 시도 영문 소문자 17개(seoul … jeju). 전국 · 온라인 대상은 null */
  region?: string | null;
  /** 권역 코드(capital · chungcheong · honam · daegyeong · dongnam · gangwon · jeju) 또는 noncapital. 「수도권 · 비수도권」만 말하는 항목은 region=null 에 zone 만 */
  zone?: string | null;
  /** 층 — 기존 scope(자유 글)와 별개의 새 칸 */
  scope_level?: HubLevel | "national" | null;
  /** 공식 학교 코드. 화면 이름은 school */
  school_code?: string | null;
  /** 학과 · 단과대 키(dept 층일 때만), 예: '<school_code>.eng' */
  unit_code?: string | null;
  // 부류(1211 wt/leisure, hub_api_regions.md §1) — 없으면 pull.ts kindOf 가 출처 · 분야로 짐작
  /** leisure 문화·여가(할인 · 무료 · 문화) · public 공공(장학 · 지원금 · 취창업) */
  kind?: "leisure" | "public" | null;
  /** 대상이 대학생이면 누구나(학우 · 재학 · 학생증 인증 · 학과 층) — 같은 단계 안에서 일반 20대 · 청년 대상보다 위(백엔드 rank +3, 12/18 설문 v4 로 15 → 3). 12/13 학생회 제휴는 false */
  student?: boolean | null;
  /** 혜택 4단계(12/13, 백엔드 hub.tier) — 1 대학생 · 20대 · 브랜드 + 팝업 · 2 캠퍼스 · 지역 · 3 학생회 · 4 공공 · 지원사업. 없으면 pull.ts tierOf 가 짐작 */
  tier?: 1 | 2 | 3 | 4 | null;
  /** 12/14 대학생과의 거리 — far 는 쓸모는 있지만 대학생이 당장 누릴 혜택과 거리가 있어 승인만 한 것(백엔드 rank 가 같은 단계 맨 뒤로) */
  fit?: "near" | "far" | null;
  /** 공공 안 특정 집단 대상 장학금 — 맨 뒤 */
  narrow?: boolean | null;
  /** 대표 이미지(축제 firstimage · 인스타 썸네일, hub_api_regions.md §1). 없으면 칸이 없다 — 오면 피처 카드가 쓴다 */
  image?: string | null;
  /** 이미지 출처 표기(「한국관광공사 · 공공누리 제1유형」 · 「인스타그램 @계정」) — 이미지가 있을 때만 */
  image_credit?: string | null;
  /** 이미지 이용 조건 — kogl-1 공공누리 1유형(출처표시) · kogl-3 3유형(출처표시 · 변경금지). 인스타 썸네일은 없음 */
  image_license?: "kogl-1" | "kogl-3" | string | null;
  // 팝업 · 굿즈(1212 hub wt/popup, hub_api_regions.md §1) — 없는 옛 스냅샷이면 topic 「팝업·굿즈」로 본다
  /** 매장 · 장소 이름(스냅샷 place) */
  place?: string | null;
  /** 팝업 · 굿즈 행사 — 할인이 없어도 정보 자체가 혜택 */
  popup?: boolean | null;
  /** 팝업일 때만. brand 운영 브랜드 · addr 장소 주소 · goods 굿즈 판매 · reserve 입장 예약 · gift 현장 증정 · venue 장소 이름 · region_by 지역 근거 */
  popup_info?: HubPopupInfo | null;
  // 12/18 지인 설문 v4 결론(완료 18명) → 카드용 칸(백엔드 #278). 원문에 없으면 null, 옛 백엔드면 칸이 없다
  /** 카테고리 묶음 키 — food 음식 · cafe 카페 · cvs 편의점 · play · life · subscription · youth */
  group?: "food" | "cafe" | "cvs" | "play" | "life" | "subscription" | "youth" | null;
  /** 크게 보여 줄 할인 폭 표기(「20%」 · 「1+1」 · 「무료」 · 「3,000원」). 「증정 · 응모」 같은 갈래 이름이면 null */
  big?: string | null;
  big_kind?: "pct" | "bogo" | "free" | "amount" | null;
  /** 조건 한 줄(최소 금액 · 결제수단 · 가입 · 학생증 · 횟수 · 한도 · 선착순 중 원문에 적힌 것만) */
  cond_line?: string | null;
  /** 원래 가격 → 할인 가격(정수 원) — 원문에 한 쌍만 있을 때 */
  price_from?: number | null;
  price_to?: number | null;
}

export interface HubPopupInfo {
  brand?: string | null;
  addr?: string | null;
  goods?: boolean | null;
  reserve?: boolean | null;
  gift?: string | null;
  venue?: string | null;
  region_by?: "addr" | "venue" | "text" | null;
}

/** 지역 · 학교 목록과 출처 요약(선택, hub_api_regions.md §2). 없으면 데이터 건수만으로 커버리지를 그린다 */
export interface HubGeo {
  schools?: { code: string; name: string; short?: string; aliases?: string[]; region?: string | null; has_sources?: boolean }[];
  units?: { code: string; school: string; name: string; kind?: string; parent?: string | null }[];
  /** 켜진 출처 수 — 혜택이 0건이어도 출처가 있으면 「수집 중」, 둘 다 없으면 「출처 없음」 */
  sources?: HubSources;
}
export interface HubSources { national?: number; region?: Record<string, number>; school?: Record<string, number> }

export interface HubFeed {
  items: HubItem[];
  /** hub 가 마지막으로 올린 시각(ISO) — 맥이 꺼져 있으면 여기서 멈춘다 */
  synced_at: string | null;
  /** 계정 → 프로필 사진 data URL */
  logos: Record<string, string>;
  geo?: HubGeo | null;
}

/** geo 문서(GET /api/hub/geo/). 백엔드에 아직 없으면 null — 화면은 그대로 돈다 */
async function loadGeo(): Promise<HubGeo | null> {
  try {
    const r = await fetch("/api/hub/geo", { cache: "no-store" });
    return r.ok ? ((await r.json()) as HubGeo) : null;
  } catch {
    return null;
  }
}

/** 키가 하나라도 있는 요약인가 — {} · {region:{}} 은 없는 것 */
const hasKeys = (o: unknown): boolean => Boolean(o && typeof o === "object" && Object.values(o as object).some((v) => (v && typeof v === "object" ? Object.keys(v).length > 0 : v != null)));
/** 학교 목록이 비었으면 geo 가 없는 것 */
const usable = (g: HubGeo | null | undefined): HubGeo | null => (g && Array.isArray(g.schools) && g.schools.length ? g : null);

/**
 * geo 문서와 출처 요약을 고른다. 백엔드 #247 은 geo 가 아직 없을 때 404 가 아니라 빈 틀(schools:[] · sources:{})을 준다 —
 * 빈 틀은 없는 것으로 보고, 출처 요약은 키가 있는 첫 것(geo → 스냅샷 geo → 스냅샷 counts.sources)을 쓴다
 */
export function pickGeo(g: HubGeo | null | undefined, d: { geo?: HubGeo | null; counts?: { sources?: HubSources } | null }): HubGeo | null {
  const geo = usable(g) ?? usable(d.geo);
  const sources = [g?.sources, d.geo?.sources, d.counts?.sources].find(hasKeys);
  return geo || sources ? { ...geo, sources } : null;
}

/** 금액 배지가 판매가 · 경품 금액이던 것(유니클로 「4만원」)을 백엔드가 고친 글자로 바꿔 쓴다. 칸이 없는 옛 응답은 그대로 */
export const withBadge = <T extends { sl: string; badge?: string | null }>(items: T[]): T[] =>
  items.map((i) => (i.badge && i.badge !== i.sl ? { ...i, sl: i.badge } : i));

/** 스냅샷 전체. 못 읽으면 null. 출처 요약은 geo 문서 → 스냅샷 counts.sources 순으로 */
export async function loadHub(): Promise<HubFeed | null> {
  try {
    const [r, g] = await Promise.all([fetch("/api/hub/items", { cache: "no-store" }), loadGeo()]);
    if (!r.ok) return null;
    const d = await r.json();
    return { items: withBadge(d.items ?? []), synced_at: d.synced_at ?? null, logos: d.logos ?? {}, geo: pickGeo(g, d) };
  } catch {
    return null;
  }
}

/** 승인 · 반려(사유) · 고치기(무엇이 틀렸나 메모). 누른 사람은 백엔드가 토큰으로 남긴다 */
export async function reviewItem(id: number, action: "approve" | "reject" | "fix", reason?: string): Promise<boolean> {
  try {
    const r = await fetch("/api/hub/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, reason }) });
    return r.ok;
  } catch {
    return false;
  }
}

/** 사용함 기록 추가. 성공하면 새 기록, 실패하면 null */
export async function addUsed(id: number, channel: string, date?: string, note?: string): Promise<HubUsed | null> {
  try {
    const r = await fetch("/api/hub/used", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, channel, date: date || undefined, note: note || undefined }) });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.ok && d.used ? (d.used as HubUsed) : null;
  } catch {
    return null;
  }
}

/** 사용함 기록 되돌리기(rid) */
export async function undoUsed(rid: string): Promise<boolean> {
  try {
    const r = await fetch("/api/hub/used", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: rid }) });
    if (!r.ok) return false;
    return Boolean((await r.json())?.ok);
  } catch {
    return false;
  }
}
