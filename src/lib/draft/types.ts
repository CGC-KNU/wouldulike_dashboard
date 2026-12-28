/**
 * Astro(영업) · Probe(데이터) · Castor(앱 구조) 공용 타입.
 *
 * 서버(route handler)와 클라이언트 컴포넌트가 같은 정의를 보게 한 곳에 모았다.
 * 백엔드 직렬화 필드명과 1:1로 맞춰 두었으므로, Django 시리얼라이저를 만들 때
 * `_backend_changes/{astro,probe,castor}/models.py` 와 이 파일을 나란히 보면 된다.
 */

/* ═══════════ Astro ═══════════ */

/** 입금 상태 — 자동 판정하지 않는다. 사람이 통장을 보고 체크한다 (2026-08-12 팀 합의). */
export type BillingState = "UNKNOWN" | "PENDING" | "PAID" | "EXEMPT";
/** 세금계산서 상태 — 수금(BillingState)과 분리된 별개 상태머신 (ADIT 콘솔 차용). */
export type InvoiceState = "NONE" | "SENT" | "NO_REPLY" | "ISSUED";
export type PlanTier = "FREE" | "BOOST" | "CONTENT";
export type PayCycle = "MONTHLY" | "LUMP";

/** 백엔드 `/api/dashboard/restaurants/` 한 행. 세 라우트가 같은 걸 다시 선언하지 않게 여기 둔다. */
export interface BackendRestaurant {
  restaurant_id: number;
  name: string;
  tier: string | null;
  is_affiliate?: boolean;
  /** 식당 앱 목록·검색·상세에서 빼 둔 상태. 제휴 여부와 별개다. */
  hidden_from_app?: boolean;
  /** 앱이 보는 대학가(restaurants_affiliate.campus). 비면 "" — Astro 운영 필드의 캠퍼스와 다른 칸이다. */
  campus?: string;
}

/** Astro 화면 한 행 = 백엔드 매장 + 운영 필드. */
export interface StoreRow {
  restaurant_id: number;
  name: string;
  tier: string | null;
  is_affiliate: boolean;
  /** 식당 앱에서 감춘 매장. 영업 목록에는 남는다. */
  hidden_from_app?: boolean;
  ops: StoreOps | null;
}

/** "2026-11" → 달 번호. 연·월을 한 줄로 세어 두 달 사이를 뺄셈으로 잰다. */
export function periodIndex(p: string): number {
  return Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7)) - 1;
}
export function addPeriod(p: string, n: number): string {
  const i = periodIndex(p) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** 계산서는 period(첫 달)부터 months 개월을 덮는다. 없으면 한 달. */
export function invoiceMonths(i: { months?: number | null }): number {
  return i.months && i.months > 0 ? i.months : 1;
}
export function invoiceCovers(i: { period: string; months?: number | null }, period: string): boolean {
  const s = periodIndex(i.period), t = periodIndex(period);
  return s <= t && t < s + invoiceMonths(i);
}
/** 한 번에 몇 개월분씩 끊는지. 비었거나 이상한 값이면 매월. */
export function billingMonthsOf(o: { billing_months?: number | null } | null | undefined): number {
  const n = o?.billing_months;
  return n && n > 1 && n <= 12 ? n : 1;
}
/**
 * 방학 구독료 0원 (민열님 12/23, 12/28 여름 확정) — **방학 달은 여기 months 한 곳만 바꾼다.** 재개 달, 화면 문구, 견적서가 모두 이 값에서 나온다.
 * 겨울(1·2월)만인 경우와 지금 값을 모두 tests/vacation*.test.ts 가 시험한다.
 * 매장에 적힌 월 이용료·플랜은 그대로 두고 **청구 규칙에서만** 뺀다. 이미 만든 계산서가 덮는 달은 그 계산서를 따른다.
 * 백엔드 `astro/bot.py` 의 `VACATION_MONTHS` 와 같은 값이어야 한다 — 한쪽만 고치지 않는다.
 */
export const VACATION: { from: string; months: string[] } = { from: "2027-01", months: ["01", "02", "07", "08"] };
export function isVacationMonth(period: string): boolean {
  return period >= VACATION.from && VACATION.months.includes(period.slice(5, 7));
}
/** 방학 달이면 그 방학이 끝난 첫 달, 아니면 그대로. */
export function resumePeriod(period: string): string {
  let p = period;
  while (isVacationMonth(p)) p = addPeriod(p, 1);
  return p;
}
/** 방학이 끝나 구독료를 다시 받는 달의 숫자 (1·2월 방학이면 3, 7·8월이면 9) */
export function resumeMonth(period: string): number {
  return Number(resumePeriod(period).slice(5, 7));
}
/** 방학 달에 붙이는 말 — "방학, 3월 재개" */
export function vacationLabel(period: string): string {
  return `방학, ${resumeMonth(period)}월 재개`;
}
/** 이어진 방학 달 묶음과 각 묶음의 재개 달 — [{ months: [1, 2], resume: 3 }, { months: [7, 8], resume: 9 }] */
export function vacationTerms(): { months: number[]; resume: number }[] {
  const out: { months: number[]; resume: number }[] = [];
  for (const m of VACATION.months.map(Number).sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last.resume === m) { last.months.push(m); last.resume = m + 1; }
    else out.push({ months: [m], resume: m + 1 });
  }
  return out;
}
/** 계산서 금액 — 월 이용료는 부가세 포함(시트 열 이름). 공급가 = 합계 / 1.1, 세액 = 나머지. */
export function invoiceAmounts(monthlyFee: number, months: number): { supply: number; tax: number; total: number } {
  const total = monthlyFee * months;
  const supply = Math.round(total / 1.1);
  return { supply, tax: total - supply, total };
}
/** period 부터 n개월로 끊을 때 실제로 받을 개월 수 — 방학 앞에서 자른다(10월부터 6개월이면 10·11·12월 3개월). */
export function chargeableMonths(period: string, n: number): number {
  let k = 0;
  while (k < n && !isVacationMonth(addPeriod(period, k))) k++;
  return k;
}
/** 이 매장이 period 에 끊는 계산서의 개월 수(매장의 계산서 주기 · 방학 반영). */
export function billingMonthsAt(o: { billing_months?: number | null } | null | undefined, period: string): number {
  return Math.max(1, chargeableMonths(period, billingMonthsOf(o)));
}
/**
 * 이 달이 그 매장의 계산서를 끊는 달인가. 청구 시작 월부터 billing_months 간격으로 센다.
 * 시작 월을 모르면 1월을 기준으로 삼는다(분기라면 1·4·7·10월).
 * 방학 달에는 끊지 않고, 여러 달치 매장은 방학이 끝난 개강 달부터 간격을 다시 센다 — 안 그러면 개강 달이 빠진다.
 */
export function isBillingMonth(o: { billing_months?: number | null; billing_start_period?: string | null; contract_started_on?: string | null } | null | undefined, period: string): boolean {
  if (isVacationMonth(period)) return false;
  const n = billingMonthsOf(o);
  if (n === 1) return true;
  let anchor = o?.billing_start_period || (o?.contract_started_on ? o.contract_started_on.slice(0, 7) : `${period.slice(0, 4)}-01`);
  let term = period; // 이 달이 든 학기의 첫 달 — 바로 앞이 방학인 달까지 거슬러 간다
  while (anchor < term && !isVacationMonth(addPeriod(term, -1))) term = addPeriod(term, -1);
  if (anchor < term) anchor = term;
  return (((periodIndex(period) - periodIndex(anchor)) % n) + n) % n === 0;
}
/** 여러 달치 제목용: 1개월이면 "2026년 9월", 3개월이면 "2026년 9~11월", 해를 넘기면 "2026년 11월~2027년 1월". */
export function periodRangeLabel(period: string, months: number): string {
  const [y, m] = [Number(period.slice(0, 4)), Number(period.slice(5, 7))];
  if (months <= 1) return `${y}년 ${m}월`;
  const e = addPeriod(period, months - 1);
  const [ey, em] = [Number(e.slice(0, 4)), Number(e.slice(5, 7))];
  return ey === y ? `${y}년 ${m}~${em}월` : `${y}년 ${m}월~${ey}년 ${em}월`;
}

export function isPaidTier(t: string | null | undefined): boolean {
  return t === "BOOST" || t === "CONTENT";
}

/**
 * 이 청구 요청으로 만들 계산서의 첫 달과 개월 수. 만들지 않으면 이유를 돌려준다.
 * forced = 사람이 고른 묶음(1~12개월). 방학 달에서 여러 달을 고르면 **학기 선납**이라 개강 달부터 끊는다.
 */
export function planBilling(o: Parameters<typeof isBillingMonth>[0], period: string, forced: number | null): { period: string; months: number } | { skip: "vacation" | "off_cycle" } {
  if (isVacationMonth(period) && (forced === null || forced === 1)) return { skip: "vacation" };
  if (forced === null) return isBillingMonth(o, period) ? { period, months: billingMonthsAt(o, period) } : { skip: "off_cycle" };
  const from = resumePeriod(period);
  return { period: from, months: chargeableMonths(from, forced) };
}

/**
 * 이미 있는 계산서와 겹치지 않게 자른 개월 수. 첫 달이 이미 덮였으면 0.
 * 사람이 고른 묶음(exact)은 자르지 않는다 — 한 달이라도 겹치면 0 이다.
 */
export function openMonths(live: { period: string; months?: number | null }[], from: string, n: number, exact: boolean): number {
  let k = 0;
  while (k < n && !live.some((i) => invoiceCovers(i, addPeriod(from, k)))) k++;
  return exact && k < n ? 0 : k;
}

/**
 * 유료 매장의 그 달 입금이 아직인가 — 영업 홈·Polaris·Satty 가 같은 숫자를 말하게 한곳에서 센다.
 * 월납은 그 달을 덮는 계산서의 입금으로, 일시납은 매장 상태값으로 본다. 방학에 계산서가 없으면 받을 돈이 없다.
 */
export function isUnpaidStore(s: { restaurant_id: number; ops?: { billing?: string | null; pay_cycle?: string | null } | null }, invoices: { restaurant_id: number; period: string; months?: number | null; paid_at?: string | null; status: string }[], period: string): boolean {
  if (s.ops?.billing === "EXEMPT") return false;
  if (s.ops?.pay_cycle === "LUMP") return s.ops?.billing !== "PAID";
  const inv = invoices.filter((i) => i.restaurant_id === s.restaurant_id && invoiceCovers(i, period) && !["CANCELED", "REJECTED"].includes(i.status));
  if (inv.some((i) => i.paid_at)) return false;
  return inv.length > 0 || !isVacationMonth(period);
}

/**
 * 요금제 이름과 글자색 — **Astro 매장 목록이 기준**(민찬 1009). CONTENT 는 「Premium」, Boost 는 남색 · Premium 은 주황.
 * 화면마다 따로 쓰다가 Probe 가 「BOOST」 주황 · 「CONTENT」 남색으로 거꾸로 보여서, 같은 매장이 두 화면에서 다르게 보였다.
 */
export function planLabel(t: string | null | undefined): string {
  return t === "CONTENT" ? "Premium" : t === "BOOST" ? "Boost" : t === "FREE" ? "무료" : "미지정";
}
export function planTextClass(t: string | null | undefined): string {
  return t === "BOOST" ? "text-navy" : t === "CONTENT" ? "text-amber-700" : t ? "text-gray-700" : "text-gray-400";
}

export const BILLING_LABEL: Record<BillingState, string> = {
  UNKNOWN: "미확인",
  PENDING: "입금 대기",
  PAID: "입금 확인",
  EXEMPT: "해당 없음",
};
export const INVOICE_LABEL: Record<InvoiceState, string> = {
  NONE: "미발송",
  SENT: "발송함",
  NO_REPLY: "미회신",
  ISSUED: "발행 완료",
};

/**
 * 매장 운영 필드 — 기존 `restaurants` 테이블이 갖지 않는, Astro 가 소유하는 값들.
 * 계약 조건(플랜·쿠폰)은 이미 백엔드/시트에 있으므로 여기에 복제하지 않는다.
 */
/** 캠퍼스 — 상권 위의 축. 팀이 경북대 마무리 → 영남대·계명대 컨택으로 나뉘어 뛴다 (0901·0906). */
/** 기본 캠퍼스. **열린 목록**이다 — 새 대학에 들어가면 화면에서 바로 추가한다 (민열님 0911). */
export const CAMPUSES = ["경북대", "영남대", "계명대"] as const;

/**
 * 카테고리 — **앱이 쓰는 목록 그대로** (백엔드 appconfig/defaults.py).
 * 여기서 다른 말을 만들면 앱 화면과 영업 화면이 다른 분류를 쓰게 되고,
 * 나중에 "돈가스는 어느 쪽이 맞나"를 사람이 매번 판단해야 한다.
 */
export const APP_CATEGORIES = ["한식", "중식", "일식", "양식", "분식", "술집", "카페", "돈가스", "햄버거", "기타"] as const;

/**
 * 제안 플랜 — 우리가 파는 세 가지. 금액은 여기 적지 않는다(캠퍼스마다 다르다, pricing.ts).
 * 자유 입력이던 시절의 "Boost 3만" 같은 값도 그대로 남아 있어서, 화면은 목록에 없는 값도 보여 준다.
 */
export const PROPOSED_PLANS = ["Free", "Boost", "Premium"] as const;

export type Campus = string;

export interface StoreOps {
  id: number; // = restaurant_id
  campus: Campus | null;
  semester_active: boolean | null; // 학기 중 플랜 사용
  vacation_active: boolean | null; // 방학 중 플랜 사용 — 점주마다 다르다
  billing: BillingState;
  billing_checked_at: string | null;
  billing_checked_by: string | null;
  invoice: InvoiceState;
  quote_sent_at: string | null; // 견적서 발송
  contract_returned_at: string | null; // 계약서 회수
  kit_delivered: boolean; // 포스터·QR 스티커 등 비치물 전달
  owner_name: string | null;
  owner_phone: string | null;
  /** 세금계산서를 받을 주소. 볼타는 공급받는자 이메일이 **필수**라 이게 비면 발행이 거절된다 (0915). */
  owner_email: string | null;
  biz_no: string | null; // 사업자등록번호
  monthly_fee: number | null;
  pay_cycle: PayCycle | null;
  /** 한 번에 몇 개월분씩 계산서를 끊는지(1~12). null 이면 매월. */
  billing_months: number | null;
  contract_started_on: string | null;
  contract_months: number | null;
  /** 청구를 시작하는 달 "YYYY-MM". 월 중간에 들어온 매장은 이번 달/다음 달 중 고른다 (민열님 0911). null 이면 계약 시작월. */
  billing_start_period: string | null;
  /** 네이버지도/카카오맵 링크와 지도상 공식 상호 — 팀원과 툴이 같은 이름을 쓴다 (민열님 0911). */
  map_url: string | null;
  map_name: string | null;
  /* ── 시트 '계약 세부사항' 열 1:1. 툴이 시트를 대체하므로 전부 편집 가능하다 (민열님 0910). ── */
  district: string | null; // 상권 (시트 '매장 현황' C열)
  contract_signed_on: string | null; // 계약일
  contract_ends_on: string | null; // 전체 계약기간 끝
  coupon_basic: string | null; // 기본 쿠폰 (상시)
  coupon_limited: string | null; // 한정 쿠폰
  stamp_count: string | null; // 스탬프 적립 개수 "5 / 10 / 20"
  stamp_reward: string | null; // 스탬프 혜택
  exclusions: string | null; // 식사권 제외 메뉴·시간대
  extra_quote: string | null; // 별도 견적 항목
  kit_note: string | null; // 홍보물 수령 "2장/10장"
  pin: string | null;
  contract_original: string | null; // 계약서 원본 보관
  sheet_owner: string | null; // 담당자 — 1228 부터 화면에서 쓰지 않는다. 값은 남겨 둔다
  /** 마지막으로 시트에서 읽어온 시각. 이후 툴에서 고친 값이 원본이다. */
  sheet_synced_at: string | null;
  /** 테스트·시드 매장 플래그. KPI 집계에서 뺀다 (ADIT 콘솔 preseed 49곳 반면교사). */
  is_test: boolean;
  memo: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

/** 운영 행이 아직 없는 매장의 기본값. `null` 은 '아직 아무도 확인하지 않음'이다. */
export function emptyStoreOps(id: number): StoreOps {
  return {
    id,
    campus: null,
    semester_active: null,
    vacation_active: null,
    billing: "UNKNOWN",
    billing_checked_at: null,
    billing_checked_by: null,
    invoice: "NONE",
    quote_sent_at: null,
    contract_returned_at: null,
    kit_delivered: false,
    owner_name: null,
    owner_phone: null,
    owner_email: null,
    biz_no: null,
    monthly_fee: null,
    pay_cycle: null,
    billing_months: null,
    contract_started_on: null,
    contract_months: null,
    billing_start_period: null,
    map_url: null,
    map_name: null,
    district: null,
    contract_signed_on: null,
    contract_ends_on: null,
    coupon_basic: null,
    coupon_limited: null,
    stamp_count: null,
    stamp_reward: null,
    exclusions: null,
    extra_quote: null,
    kit_note: null,
    pin: null,
    contract_original: null,
    sheet_owner: null,
    sheet_synced_at: null,
    is_test: false,
    memo: null,
    updated_at: null,
    updated_by: null,
  };
}

/** 클라이언트가 PATCH 로 바꿀 수 있는 운영 필드. 이 밖의 키(id·updated_by 등)는 서버가 버린다. */
export const STORE_OPS_EDITABLE = [
  "campus", "semester_active", "vacation_active", "kit_delivered",
  "billing", "invoice", "quote_sent_at", "contract_returned_at",
  "owner_name", "owner_phone", "owner_email", "biz_no",
  "monthly_fee", "pay_cycle", "billing_months", "contract_started_on", "contract_months", "billing_start_period", "map_url", "map_name",
  "district", "contract_signed_on", "contract_ends_on", "coupon_basic", "coupon_limited", "stamp_count", "stamp_reward",
  "exclusions", "extra_quote", "kit_note", "pin", "contract_original", "sheet_owner", "sheet_synced_at",
  "is_test", "memo",
] as const satisfies readonly (keyof StoreOps)[];

export const LEAD_EDITABLE = [
  "name", "campus", "kind", "district", "category", "stage", "owner", "intent", "owner_name", "phone", "contact",
  "link", "insta", "channel", "contacted_at", "meeting_at", "attendees", "proposed_plan",
  "next_action", "due", "grade", "score", "angle", "memo",
] as const satisfies readonly (keyof Lead)[];

/**
 * 입점 후보 단계 — **팀 시트 '매장 현황' 탭의 단계 드롭다운을 그대로** 쓴다.
 * 툴이 새 어휘를 만들면 시트와 툴 사이에 번역이 생기고, 번역이 생기면 아무도 둘 다 안 믿는다.
 *
 * 앞 7개가 파이프라인(왼→오른쪽), 뒤 3개는 옆으로 빠진 상태(재컨택·보류·거절).
 */
export const LEAD_STAGES = ["미컨택", "컨택 중", "미팅 조율", "미팅 예정", "미팅 완료", "구두 합의", "계약 완료"] as const;
/** 파이프라인에 서는 단계 — **계약 완료는 빠진다.**
 *  계약이 되면 후보가 아니라 파트너 매장이 된다(「제휴 매장으로 등록」). 후보 목록에 남겨 두면
 *  '진행 중'이 계속 부풀고, 매장 목록과 후보 목록 양쪽에 같은 가게가 선다. (2026-09-16 팀 결정) */
export const LEAD_OPEN_STAGES = ["미컨택", "컨택 중", "미팅 조율", "미팅 예정", "미팅 완료", "구두 합의"] as const;
export const LEAD_SIDE_STAGES = ["재컨택", "보류", "거절"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number] | (typeof LEAD_SIDE_STAGES)[number];
export const ALL_LEAD_STAGES: readonly LeadStage[] = [...LEAD_STAGES, ...LEAD_SIDE_STAGES];

/** 유료화 의향 — 시트 H열. */
export type LeadIntent = "A" | "B" | "C" | "D";
export const INTENT_LABEL: Record<LeadIntent, string> = { A: "가능성 높음", B: "가능성 있음", C: "가능성 적음", D: "가능성 없음" };

/**
 * 입점 후보. 열은 시트 '매장 현황'·'신규 컨택'·'후보 실측' 탭의 합집합이다.
 * 시트가 지금 실제로 쓰는 도구라서, 툴은 시트를 대체하기 전까지 시트의 열을 잃으면 안 된다.
 */
export interface Lead {
  id: string;
  name: string;
  campus: Campus | null; // 경북대 · 영남대 · 계명대
  kind: "기존 파트너" | "신규" | null; // 시트 F열 '구분'
  district: string | null; // 상권
  category: string | null;
  stage: LeadStage;
  owner: string | null; // 담당자
  intent: LeadIntent | null; // 유료화 의향
  owner_name: string | null; // 대표자
  phone: string | null; // 매장 전화
  contact: string | null; // 대표 연락처
  link: string | null; // 네이버 플레이스 등
  insta: string | null; // 인스타 계정
  channel: string | null; // 유입 경로
  contacted_at: string | null; // 컨택 일시
  meeting_at: string | null; // 미팅 일시
  attendees: string | null; // 미팅 참석자
  proposed_plan: string | null; // 제안 플랜 (시트 원문: "Boost 3만" 등)
  next_action: string | null;
  due: string | null; // 기한
  /** 방치 감지의 기준점. 단계를 옮기거나 활동을 기록하면 갱신된다. */
  last_touch_at: string | null;
  /** 후보 실측 탭(0909)의 판정 블록. 없으면 null. */
  grade: "A" | "B" | "C" | null;
  score: number | null;
  angle: string | null; // 공략 포인트
  memo: string | null;
  source: "manual" | "sheet:현황" | "sheet:신규" | "sheet:후보" | "sheet:후보계명" | "paste";
  created_at: string;
  converted_restaurant_id: number | null;
}

export type ActivityKind = "메모" | "전화" | "문자" | "카톡" | "미팅" | "방문";

/** 활동 기록 — Pitchr 리드 상세의 "상시 노출 활동 기록기"를 그대로 가져온 것. */
export interface Activity {
  id: string;
  target_type: "lead" | "store";
  target_id: string;
  kind: ActivityKind;
  body: string;
  author: string;
  created_at: string;
  /** 쓴 시간(분, 1122) — 재무 CAC 의 영업 시간. 백엔드 AdminConfig astro:sales_time 에 따로 쌓인다. 안 적었으면 없음. */
  minutes?: number;
}

/**
 * 자료실 — 계약·영업 과정에서 바로 내려받아 쓰는 파일 (Pitchr 자료실 차용).
 * 파일 본체는 여기 두지 않는다. 이 레포는 공개 GitHub 라 계약서를 넣으면 안 된다.
 * 드라이브/S3 링크를 등록하고, 툴은 "무엇을 언제 쓰나"를 같이 보여준다.
 */
export type DocKind = "계약서" | "제안서" | "소개서" | "견적서" | "안내문" | "전단" | "포스터" | "기타";
export const DOC_KINDS: DocKind[] = ["계약서", "제안서", "소개서", "견적서", "안내문", "전단", "포스터", "기타"];

export interface SalesDoc {
  id: string;
  kind: DocKind;
  title: string;
  version: string | null; // "v6", "11P"
  url: string | null; // 드라이브/S3. 없으면 '링크 등록 필요'
  when: string | null; // 언제 쓰나 (영업 단계)
  note: string | null;
  updated_at: string;
  updated_by: string | null;
}

/** 상호·사업자등록번호는 빠져 있다 — 사업자등록증 값이라 화면에서 안 고친다 (0915). */
export const ISSUER_EDITABLE = ["ceo", "address", "bank_name", "bank_account", "bank_holder", "bolta_customer_key", "item_template", "approver", "slack_channel"] as const satisfies readonly (keyof IssuerSettings)[];

export const DOC_EDITABLE = ["kind", "title", "version", "url", "when", "note"] as const satisfies readonly (keyof SalesDoc)[];

/**
 * 세금계산서 — 애딧 '세발'(sebal.adit.now) 상태머신을 그대로 가져왔다 (0830 분석).
 * 국세청 발행은 되돌리기 어려운 외부 부작용이라 발행 앞에 승인 단계와 경고를 두고, 응답이 애매하면
 * RESULT_UNKNOWN 으로 멈춰 사람이 볼타 대시보드를 보게 한다. 이 "멈춤"이 없으면 재시도 클릭이 이중 발행을 만든다.
 */
export type TaxInvoiceStatus = "PENDING" | "APPROVED" | "ISSUING" | "ISSUED" | "FAILED" | "RESULT_UNKNOWN" | "REJECTED" | "CANCELED";
export const TAX_STATUS_LABEL: Record<TaxInvoiceStatus, string> = {
  PENDING: "품의", APPROVED: "승인", ISSUING: "발행 중", ISSUED: "발행 완료", FAILED: "발행 실패", RESULT_UNKNOWN: "결과 불명", REJECTED: "반려", CANCELED: "취소",
};

export interface TaxInvoice {
  id: string;
  restaurant_id: number;
  name: string; // 매장명 (공급받는자 상호)
  title: string; // "우주라이크 파트너 플랜 2026년 9월분"
  period: string; // "2026-09" — 여러 달치면 첫 달
  months?: number; // period 부터 덮는 개월 수 (없으면 1)
  supply: number; // 공급가액
  tax: number; // 세액
  total: number;
  tax_type: "TAXABLE" | "TAX_FREE" | "ZERO_RATE";
  receipt_type: "RECEIPT" | "CLAIM"; // 영수 / 청구
  write_date: string; // 작성일자
  counterparty: { biz_no: string | null; ceo: string | null; email: string | null; phone: string | null };
  status: TaxInvoiceStatus;
  requested_by: string;
  requested_at: string;
  approved_by: string | null;
  approved_at: string | null;
  issued_at: string | null;
  nts_no: string | null; // 국세청 승인번호
  bolta_key: string | null;
  url: string | null; // 세금계산서 보기
  fail_code: string | null;
  attempts: number;
  reject_reason: string | null;
  paid_at: string | null; // 입금 확인 → StoreOps.billing 과 동기화
  memo: string | null;
}

/** 발행 주체 설정 — Console '세금계산서(볼타) 설정' 화면. 우주라이크는 발행 주체가 하나(개인사업자 코끼리)라 선택 UI 없이 설정값이다. */
export interface IssuerSettings {
  name: string;
  biz_no: string;
  ceo: string;
  address: string;
  email: string;
  /** 입금 계좌 — 계약 완료 안내 문자에 들어간다. 코드에 박지 않고 여기서만 관리한다(0914). */
  bank_name: string;
  bank_account: string;
  bank_holder: string;
  bolta_customer_key: string | null;
  /** 서버에 볼타 열쇠가 있는가. '발행하기' 버튼은 설정 칸이 아니라 이 값으로 켜진다. */
  bolta_ready?: boolean;
  /** test_ 로 시작하는 키인가 — 실발행과 구분해서 화면에 적는다. */
  bolta_test?: boolean;
  /** 공동인증서 만료 — 사람이 받아 적던 칸. 이제 볼타에 직접 묻는다(설정 → 공동인증서). 옛 값만 남아 있다. */
  cert_expires_at: string | null;
  item_template: string; // "우주라이크 파트너 플랜 {period}분"
  approver: string; // 승인자 (대표)
  slack_channel: string;
  updated_at: string | null;
}

/* ═══════════ Probe ═══════════ */

export type QualitySeverity = "high" | "medium" | "low";

/**
 * 데이터 정합성 점검 결과 한 건.
 *
 * 이 화면이 Probe 의 존재 이유다 — 2026-09-05 "지금 제휴 아닌 하카타파스타가 튜토리얼에
 * 뜬다", 2026-09-10 "튜토리얼 쿠폰이 실제 쿠폰과 다르다" 같은 사고가 반복됐고, 전부
 * **사람이 눈으로 볼 때까지 아무도 몰랐다**. 규칙으로 박아두면 화면이 먼저 말한다.
 */
export interface QualityIssue {
  id: string;
  severity: QualitySeverity;
  rule: string; // 규칙 코드 — 슬랙 알림·이력 추적용
  title: string;
  subject: string; // 대상 (식당명 등)
  restaurant_id?: number; // 매장 규칙이면 그 매장 — 화면이 매장 이름에서 바로 고치는 자리로 보낸다
  detail: string;
  hint: string; // 어떻게 고치나
  source: string; // 어느 데이터를 비교해서 나온 판정인지
}

export interface StoreMetric {
  restaurant_id: number;
  name: string;
  tier: PlanTier | null;
  is_affiliate: boolean;
  revisit_this_month: number;
  loyal_total: number;
  coupon_redeemed_this_month: number;
  stamp_earned_this_month: number;
  /** 지표를 못 읽은 매장. 0 과 구분해야 한다 — 0 은 사실이고 null 은 모름이다. */
  unavailable?: boolean;
  /** Astro 운영 필드의 캠퍼스. 안 적은 매장은 null — 화면에서 경북대로 센다(storeMetrics.ts). */
  campus?: Campus | null;
  /** 식당 앱 목록·검색·상세에서 빼 둔 매장. 학생이 못 보니 0 이 당연하다 — 조용한 매장에서 뺀다(storeMetrics.ts). */
  hidden_from_app?: boolean;
  /** 지난달 한 달 전체(백엔드 월별 스냅샷). 스냅샷을 못 읽었거나 그 달 것이 없으면 null — 0 이 아니라 모름이다. */
  prev?: { coupon_redeemed: number; stamp_earned: number } | null;
  /**
   * 지난달 **같은 날짜까지**(1일~오늘 날짜) — 달 중순에 한 달 전체와 견주면 늘 줄어 보여서(1022). 식사권은 쿠폰 사용에 포함돼 있어 따로 싣는다.
   * 옛 백엔드면 null — 화면은 「지난달 전체」(prev)로 내려간다.
   */
  prev_same?: { coupon_redeemed: number; stamp_earned: number; voucher_redeemed: number } | null;
  /**
   * 1022 백엔드 집계 — 쿠폰 쓴 사람 · 쿠폰이나 스탬프를 쓴 사람(계정) · 쓰인 식사권 장 수 · 마일리지 적립한 사람. 이번 달.
   * 옛 백엔드면 undefined → 화면은 「미확인」이 아니라 「집계 전」으로 둔다. 숫자 0 은 실제 0 이다.
   */
  coupon_users?: number | null;
  active_users?: number | null;
  voucher_redeemed?: number | null;
  mileage_earners?: number | null;
  /** 지금 켜져 있는 혜택 수(쿠폰 · 스탬프 쿠폰)와 그중 스탬프가 있는가 — 못 읽으면 null. 「조용한 매장」이 혜택이 없어서인지 가른다 */
  benefit_count?: number | null;
  has_stamp_benefit?: boolean | null;
}

/**
 * 매장 하나의 GA4 칸 — `/api/probe/store-activity`. 기기 단위(출시 앱이 setUserId 를 안 부른다).
 * 화면(클라이언트)도 이 타입을 쓰므로 BigQuery 모듈이 아니라 여기 둔다.
 */
export interface StoreActivity {
  /** 매장 상세를 연 기기 */
  detail_devices: number;
  /** 쿠폰 사용이나 스탬프 적립에 실패한 기기 */
  failed_devices: number;
  /** 쿠폰 사용 실패(건) */
  coupon_failed: number;
  /** 사용에 실패한 뒤 창 끝까지 사용 기록이 없는 쿠폰(장) */
  coupon_unresolved: number;
  /** 스탬프 적립 실패(건) */
  stamp_failed: number;
  /** 앱이 남긴 실패 이유(fail_reason) 그대로 */
  reasons: string[];
}

/* ═══════════ Castor ═══════════ */

export interface CastorScreen {
  id: string;
  route: string;
  file: string;
  title: string;
  layout?: string | null;
  blocks: string[];
}
export interface CastorEdge {
  from: string;
  to: string;
  trigger: string;
  kind: "Link" | "router.push" | "router.replace" | "redirect" | "manual";
}
export interface CastorGuard {
  match: string;
  rule: string;
  from: string;
}
export interface CastorGraph {
  version: string;
  source: { repo: string; commit: string; framework: string };
  generated_at: string;
  screens: CastorScreen[];
  edges: CastorEdge[];
  guards: CastorGuard[];
  /** 정적 분석으로 못 잡은 이동 수. 숨기지 않고 화면에 띄운다. */
  unresolved?: number;
  parsed_from?: "build-manifest" | "glob";
}

export interface CastorVariant {
  key: string;
  name: string;
  weight: number;
  blocks: string[];
}
export interface CastorExperiment {
  id: string;
  hypothesis: string;
  target: { screen: string; audience: string };
  variants: CastorVariant[];
  metric: { primary: string; guard: string[] };
  period: { from: string; days: number };
  status: "draft" | "running" | "done" | "abandoned";
  source: { commit: string };
  created_by: string;
  created_at: string;
}

/* ═══════════ Probe · 매장 리포트 (점주에게 보내는 공개 링크) ═══════════ */

/** LINKED = 링크는 있는데 아직 안 보냄. SENT 는 사람이 "보냈음"을 체크한 것 — 발급 ≠ 발송. */
export type ReportStatus = "DRAFT" | "APPROVED" | "LINKED" | "SENT" | "REVOKED";

/** 지표 한 칸 — 값 + 코호트(우리 채널 평소 게시물). 표본이 작으면 delta 는 null 이고 화면은 막대를 안 그린다. */
export interface ReportMetric {
  key: string;
  value: number;
  median: number | null;
  p10: number | null;
  p90: number | null;
  n: number;
  window_days: number | null;
  hidden: boolean;
  delta_pct: number | null;
  /** 어디서 온 숫자인가 — 출처 배지. graph = 인스타그램 Graph API, app = 우리 DB, sheet = 수기 시트. 0917 이전 스냅샷엔 없다. */
  source?: ReportMetricSource;
  /**
   * 건수 창 — 최근 5건 · 10건 · 전체. `n` 이 분모이고 `rank` 는 1 이 최고다.
   * 시간 창(p10·p90)을 대신한다: 이 계정 분포에서는 어떤 폭의 구간을 써도 절반이 분산에 찍힌다.
   * 0923 이전 스냅샷에는 없다 — 없으면 옛 방식(p10·p90)으로 떨어진다.
   */
  baskets?: MetricBaskets;
}

export interface MetricBasket {
  /** 분모 — 순위를 매긴 집합의 크기. 이 게시물을 포함한다. */
  n: number;
  /** 1 이 최고. 같은 값이면 위쪽 순위. */
  rank: number | null;
  median: number | null;
  pi: number | null;
  /** 표본이 얕다 — 순위·분모는 쓰되 중앙값으로 판정하지 않는다 */
  thin: boolean;
}
export interface MetricBaskets {
  recent5: MetricBasket;
  recent10: MetricBasket;
  all: MetricBasket;
}
export type ReportMetricSource = "graph" | "app" | "sheet";

/** 판정 한 마디의 색 — good 평소보다 높음 · warn 평소보다 낮음 · gray 판정 안 함/범위 안 */
export type VerdictTone = "good" | "warn" | "gray";

export interface ReportProposal {
  rule: string; // P1..P9
  title: string;
  generated_text: string; // 기계가 쓴 원문 — 템플릿 개선용으로 보관
  text: string; // 사람이 고친 본문
  approved: boolean;
  edited_by: string | null;
  edited_at: string | null;
  /**
   * 근거 — 서버가 만드는 읽기 전용 칸. 숫자를 text 에 넣으면 승인 가드가 "스냅샷에 없는 수치"로 막을 수 있어 따로 둔다.
   * reportAllText 가 title·text 만 읽으므로 가드 대상이 아니다. 0917 이전 제안엔 없다.
   */
  signal?: string;
  reading?: string;
  tone?: VerdictTone;
}

/**
 * 스냅샷 — 만든 순간의 값만, 화이트리스트로. StoreOps 를 통째로 넣지 않는다(연락처·PIN·사업자번호가 공개 URL 에 실린다).
 */
/**
 * 리포트 양식(v0.9)이 요구하는 한 벌 — 백엔드 `/api/satellite/plans/<id>/report-data/` 응답 그대로.
 * 스냅샷을 굳힐 때 같이 박아 둔다. 없으면(옛 스냅샷·권한 없음) 양식이 해당 칸을 숨긴다.
 */
/** 백엔드 PostMetric 의 지표 이름 */
export type ReportMetricKey = "views" | "reach" | "saved" | "likes" | "comments" | "shares" | "total_interactions" | "profile_visits" | "follows"
  /** 릴스만 (백엔드 0930) — 밀리초. 피드·0930 이전 스냅샷은 null */
  | "avg_watch_ms" | "total_watch_ms";
/** 비교군 한 지표 — 없는 값은 양식이 그 줄을 숨긴다 */
export interface ReportBenchmark { prev5_avg?: number; median?: number | null; p75?: number | null; rank?: number | null; rate_median?: number }

export interface ReportData {
  available: boolean;
  reason?: string;
  day?: number | null;
  window?: string;
  measured_at?: string;
  /** duration_sec — 릴스 길이. 세틀라이트로 올린 영상 파일에서만 안다(인스타 API 는 주지 않는다). 외부 발행·피드는 null */
  post?: { posted_at: string | null; permalink: string; format: string; thumb_url: string; caption: string; card_count: number; duration_sec?: number | null };
  metrics?: Partial<Record<ReportMetricKey, number | null>>;
  /**
   * 1일 · 7일 · 14일 중 **찍혀 있는 것만** (백엔드 `_series`). 없는 점은 오지 않는다 —
   * 0 으로 채우면 「1일 1,800 → 7일 0」처럼 줄어든 것으로 읽힌다.
   * 두 점 미만이면 양식이 그 섹션을 숨긴다(점 하나로는 추이가 아니다).
   */
  series?: ({ day: number; measured_at: string } & Partial<Record<ReportMetricKey, number>>)[];
  previous?: ({ day: number; measured_at: string } & Partial<Record<ReportMetricKey, number>>) | null;
  benchmarks?: { window?: string; total_posts?: number; prev_dates?: string[] } & Partial<Record<ReportMetricKey, ReportBenchmark>>;
  /** 측정일 우리 계정 팔로워 수 (백엔드 1210) — 스팟 리포트의 「팔로워 대비 도달」 분모. on = 그 기록의 날짜. 정기 리포트는 안 쓴다 */
  account?: { followers: number; on: string } | null;
}

/**
 * 인스타 앱에서 보고 **손으로 옮기는 값** (1003 — 마케팅·민열·민찬 합의: "3초 들여 숫자 두 쌍만").
 * 둘 다 인스타가 API 로는 주지 않는다(장별 좋아요 `(#100) Field is not available for Carousel children media`,
 * 게시물별 연령은 항목 자체가 없다). 리포트 편집 화면에서 적고, 「수치 다시 읽기」에도 남는다.
 */
export interface ReportManual {
  /**
   * 캐러셀 장별 좋아요(개) — thumb: 썸네일(첫) 장 · store: 이 가게가 실린 장. 리포트에는 store ÷ (전체 좋아요 − thumb) 로 쓴다.
   * top: 함께 소개된 가게 중 이 장이 좋아요 1위라고 사람이 확인했는가 — 그래야 "가장 높은 비중"이라고 쓴다(숫자 둘로는 알 수 없다).
   */
  slide_likes?: { thumb: number; store: number; top?: boolean } | null;
  /** 이 게시물을 본 사람의 연령 비중(%) — 18~24세 · 25~34세. 리포트에는 둘을 더한 18~34세 비중도 쓴다 */
  age?: { p18_24: number; p25_34: number } | null;
  /**
   * 큐레이션에 함께 소개한 가게 수(곳) — 큐레이션 소개 문단의 "…맛집 N곳을 함께 큐레이션". 우리 데이터 어디에도 없다
   * (1003 운영 조회: 캡션엔 파트너 매장 한 곳만, 대체 텍스트는 비어 있고, 카드 장수는 표지·마무리 장이 섞여 못 믿는다).
   * 비우면 "여러 곳"이라고 쓴다.
   */
  store_count?: number | null;
  /**
   * 연령 문장에 「대학가를 중심으로 한 {가게}의 핵심 타깃층」을 쓸 것인가 (1003 마케팅: 라라더처럼 대학가와 엮이기 싫어하거나
   * 교동처럼 대학가가 아닌 매장은 문구를 바꾼다). 안 정했으면(null) 앱 제휴 매장일 때 쓴다 — report.ts campusTarget.
   */
  campus_target?: boolean | null;
  /**
   * 조회 가운데 우주라이크를 팔로우하지 않는 사람에게서 나온 비율(%) — 인스타 인사이트 「조회」의 '팔로워 아님'.
   * 마케팅이 처음(1002)에 원했던 숫자인데 API 가 게시물 단위로 주지 않는다(`Incompatible breakdowns (follow_type)`). 1003 손으로.
   */
  non_follower_pct?: number | null;
}

export interface ReportSnapshot {
  /** 보낸 리포트를 되돌린 기록(1021) — 사유는 필수. 백엔드 칸을 늘리지 않으려고 스냅샷 JSON 에 둔다 */
  undo?: { reason: string; by: string; at: string };
  /** in_app: 앱에 등록된 제휴 매장인가(1003 — 협찬만 한 매장은 false). 옛 스냅샷엔 없다 */
  store: { name: string; campus: Campus | null; in_app?: boolean };
  post: { plan_id: number; topic: string; posted_at: string | null; permalink: string | null; format: string | null; caption: string | null; cover_url: string | null; owner_name: string | null; co_stores: number };
  as_of: string; // ISO — "○시 기준"
  /** 성과 지표가 며칠차 값인가 — 1009 부터 Probe 는 14일차로 부른다("D14"). 그 전 스냅샷은 "D7" */
  basis: "D7" | "D14" | "cumulative" | null;
  age_days: number | null;
  collecting: boolean;
  metrics: ReportMetric[];
  cohort_note: string | null; // "최근 90일 게시물 30건 기준"
  app: { month: string; coupon_redeemed: number; stamp_earned: number; revisit: number; loyal_total: number } | null;
  /** 양식이 쓰는 원본 한 벌 (0920) — 0919 이전 스냅샷엔 없다 */
  report_data?: ReportData | null;
  /** 인스타 앱에서 손으로 옮긴 값 (1003) — 없으면 그 문장은 리포트에 안 나온다 */
  manual?: ReportManual | null;
  /** 스팟 제작 리포트(kind "spot", 1210)만 — 어느 스팟 건의 며칠차인가, 14일차가 견줄 7일차 값. spotReport.ts */
  spot?: SpotReportInfo | null;
}

/** 스팟 리포트가 굳히는 것 — 숫자는 report_data, 사람 값은 manual, 여기는 스팟 건 · 며칠차 · 7일차 비교값 */
export interface SpotReportInfo {
  job_id: string;
  day: 7 | 14;
  product: string | null;
  /** 측정일 우리 계정 팔로워 수 — report_data.account 를 만들 때 굳힌 값 */
  followers: { followers: number; on: string } | null;
  /** 14일차만 — 7일차 리포트에 굳힌 팔로워 수와 손 입력값(없으면 7일차 리포트가 없던 것) */
  d7?: { followers: { followers: number; on: string } | null; manual: ReportManual | null } | null;
}

export interface StoreReport {
  id: string;
  token: string | null; // 40자 hex — 링크 발급 때 생긴다. 재발급하면 바뀐다.
  restaurant_id: number | null; // null = 앱에 없는 협찬 매장(1001) — 이름은 snapshot.store.name 에만 있다
  plan_id: number;
  /** post: 게시물 리포트(14일차) · spot: 스팟 제작 릴스 리포트(7일차 · 14일차, 1210 — spotReport.ts) */
  kind: "post" | "spot";
  status: ReportStatus;
  title: string;
  summary: string; // 한 줄 요약 (편집 가능)
  interpretation: string[]; // 비교 해석 문장 (편집 가능)
  snapshot: ReportSnapshot;
  proposals: ReportProposal[];
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  linked_at: string | null;
  sent_at: string | null;
  revoked_at: string | null;
  views: { count: number; first_at: string | null; last_at: string | null };
}
