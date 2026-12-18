/**
 * 허브 「끌림」 — 마케팅팀이 소재로 가져다 쓸 혜택을 화면에서 고른다 (1211 민열님: 「그냥 나열」 → 끌리는 것일수록 크게).
 *
 * 백엔드 rank(앱 순서)와는 따로 센다. rank 는 학생 앱의 공정한 순서이고, 이 점수는 「광고 소재로 눈길을 끄나」다.
 *   단계(12/13 4단계: 대학생 · 20대 > 캠퍼스 · 지역 > 학생회 > 공공) · 대학생 대상 · 세기 s · 무료 · 1+1 · 큰 할인율 · 마감 임박 · 브랜드 로고 · 오늘 새로 · 여러 채널이 같이 민 캠페인.
 *
 * 브랜드 색: 로고(data URL)에서 가장 많은 채도 높은 색을 뽑고, 없으면 분야 색. 글자색은 대비 4.5:1 이 나오게 고른다.
 * 브라우저 · 서버 의존 없는 순수 함수만 둔다 — tests/hubPull.test.ts
 */
import type { HubItem, HubUsed } from "./hubApi";

export type Kind = "leisure" | "public";

/** 오늘 기준 남은 날 — 백엔드 days_left, 옛 백엔드면 스냅샷 dday */
export const daysOf = (i: HubItem) => (i.days_left !== undefined ? i.days_left : i.dday);
/** 마감 임박(3일 이내) — 백엔드 urgent, 옛 백엔드면 스냅샷 상태 */
export const isUrgent = (i: HubItem) => i.urgent ?? i.status === "마감임박";
/** 기간을 알 수 없는 것 — 상시도 곧 열림도 아니고 마감일도 없다 */
export const noPeriod = (i: HubItem) => daysOf(i) == null && i.status !== "상시" && i.status !== "예정" && i.status !== "마감";
/** 「12/31」 */
export const md = (iso: string | null | undefined) => (iso ? iso.slice(5, 10).replace("-", "/") : "");
/** 「대상」 줄 — 백엔드 audience_label, 없으면 같은 규칙으로 */
export const audLabel = (i: HubItem) => i.audience_label ?? ((i.audience ?? "").trim() || "원문에 없음");

const PUBLIC_TOPIC = /금융지원|일자리|학습|주거|장학|취업|창업/;
/** 부류 — hub kind 칸(12/11), 없는 옛 스냅샷이면 출처 · 분야로 짐작 */
export function kindOf(i: HubItem): Kind {
  if (i.kind === "leisure" || i.kind === "public") return i.kind;
  if (i.account === "gov24" || i.layer === "public") return "public";
  return PUBLIC_TOPIC.test(i.topic ?? "") ? "public" : "leisure";
}

/** 부류 화면 이름 — 내부 값 leisure 는 그대로(12/12 민열님 「여가」 → 「문화·여가」) */
export const KIND_LABEL: Record<Kind, string> = { leisure: "문화·여가", public: "공공 · 지원" };

/**
 * 혜택 4단계(12/13 19:35 민열님) — 백엔드 tier 칸(hub.tier), 옛 백엔드면 같은 규칙으로 짐작. 「문화·여가 / 공공」 2부류를 대신해 화면 구획을 나눈다.
 *   1 대학생 · 20대 · 브랜드 혜택 + 팝업 · 굿즈 → 2 우리 캠퍼스 · 지역(상권 · 지자체 지역 행사 · 학교 공지) → 3 학생회 혜택(특정 학생회 제휴) → 4 공공 · 지원사업
 */
export type Tier = 1 | 2 | 3 | 4;
export const TIERS: Tier[] = [1, 2, 3, 4];
export const TIER_LABEL: Record<Tier, string> = { 1: "대학생 · 20대 혜택", 2: "우리 캠퍼스 · 지역", 3: "학생회 혜택", 4: "공공 · 지원사업" };
const PUBLIC_ACC = new Set(["gov24", "youthcenter", "kosaf"]);
const SCHOOL_OFFICE = /학생처|학생지원|대학본부|본부|교무|학사|장학|취업|진로|국제처|도서관|생활관|기숙사|센터/;
const COUNCIL_WORD = /학생회|총학|비대위|비상대책|제휴|동아리|대의원|운영위/;
/** 학교 기관 공지(학생처 · 센터 · 학교 이름) — campus 층이어도 학생회가 아니라 그 학교 학생 전체 대상(2단계) */
function schoolNotice(i: HubItem): boolean {
  const org = (i.org ?? "").replace(/\s+/g, ""), school = (i.school ?? "").replace(/\s+/g, "");
  if (!org || COUNCIL_WORD.test(org)) return false;
  return SCHOOL_OFFICE.test(org) || (Boolean(school) && [school, `${school}학교`, school.replace(/학교$/, "")].includes(org));
}
export function tierOf(i: HubItem): Tier {
  if (i.tier === 1 || i.tier === 2 || i.tier === 3 || i.tier === 4) return i.tier;
  if (i.popup === true) return 1;
  if (PUBLIC_ACC.has(i.account)) return 4;
  if (i.layer === "campus") return schoolNotice(i) ? 2 : 3;
  if (i.layer === "local") return 2;
  if (i.layer === "public") return kindOf(i) === "public" ? 4 : 2;
  if (i.layer === "brand") return 1;
  return kindOf(i) === "public" ? 4 : 1;
}
/** 학생회 카드 「대상」 강조 — 「경북대 IT대학 학생만」 · 총학생회면 「경북대 학생만」. 학생회(3단계)가 아니면 "" */
export function councilOnly(i: HubItem): string {
  if (tierOf(i) !== 3) return "";
  const school = (i.school ?? "").trim();
  let org = (i.org ?? "").replace(/\s*제휴$/, "").trim();
  if (school && org.startsWith(school)) org = org.slice(school.length).replace(/^학교/, "").trim();
  const whole = !org || /총학|중앙|비상대책|총동아리|총동연/.test(org);
  return `${school}${whole ? "" : ` ${org}`} 학생만`.trim();
}

/** 대상이 대학생인가(12/12) — 대학생이면 누구나 받는 것. 백엔드 student 칸(hub.is_student), 옛 백엔드면 학과 층 · 대상 글로 짐작.
 *  12/13 학생회 제휴(3단계)는 「대학생」이 아니다 — 그 학생회 학생만 받으니. 학생회 카드엔 「학생회」 표시 */
const STUDENT = /학우|재학|휴학|대학\(?원\)?생|학생증|학생 인증|학생회|대학생/;
const STUDENT_NOT = /한정 아님|아니어도|누구나/;
export function isStudent(i: HubItem): boolean {
  if (typeof i.student === "boolean") return i.student;
  if (tierOf(i) === 3) return false;
  if (i.scope_level === "dept") return true;
  const aud = i.audience ?? "";
  return (STUDENT.test(aud) && !STUDENT_NOT.test(aud)) || /학생증|학생 인증|재학/.test(i.verify_method ?? "");
}
/** 끌림 가산 — 같은 부류 안에서 대학생 대상을 일반 20대 · 청년 대상보다 위로(부류 몫 30 보다 작게 — 부류 순서는 그대로).
 *  12/18 지인 설문 v4(완료 18명): 「대학생 전용가」 top3 는 3명뿐 — 할인 폭(30% 이상 +6 · 50% 이상 +12)보다 작게 14 → 5 */
export const STUDENT_PULL = 5;
/** 기간 표기 없음 감점 — 12/18 설문 v4 「기간 미상 40% > 기간 표시 30%」(14:4)라 6 → 2 */
export const NO_PERIOD_DROP = 2;

/** 크게 보여 줄 할인 폭 표기(12/18) — 백엔드 big 칸, 옛 백엔드면 배지(sl)가 값(20% · 1+1 · 무료 · 3,000원)일 때만. 갈래 이름(증정 · 혜택)은 null */
const BIG_VALUE = /^([1-9]\d?%|[12]\+1|무료|[1-9][\d,]*(\.\d)?만?원)$/;
export function bigOf(i: Pick<HubItem, "big" | "sl">): string | null {
  if (i.big !== undefined) return i.big || null;
  const sl = (i.sl ?? "").trim();
  return BIG_VALUE.test(sl) ? sl : null;
}
/** 조건 한 줄(12/18) — 백엔드 cond_line(원문에 적힌 것만). 없으면 "" — 화면이 지어내지 않는다 */
export const condLine = (i: Pick<HubItem, "cond_line">) => (i.cond_line ?? "").trim();
const won = (v: number) => `${v.toLocaleString("ko-KR")}원`;
/** 「7,400원 → 4,900원」(12/18) — 원래 가격 · 할인 가격이 둘 다 있고 내려갔을 때만. 아니면 "" */
export function priceLine(i: Pick<HubItem, "price_from" | "price_to">): { from: string; to: string } | null {
  const a = i.price_from, b = i.price_to;
  return typeof a === "number" && typeof b === "number" && a > b && b > 0 ? { from: won(a), to: won(b) } : null;
}

/** 세기 글에서 할인율 — 「63%」 「최대 50%」 */
export function pctOf(sl: string | null | undefined): number | null {
  const m = /(\d{1,3})\s*%/.exec(sl ?? "");
  return m ? Number(m[1]) : null;
}
const FREEISH = /^(무료|1\+1|2\+1|0원)$/;
export const isFreeish = (i: HubItem) => FREEISH.test((i.sl ?? "").trim()) || /(^|\s)0원/.test(i.one ?? "");

/** 기간 한 마디 — 카드 · 카피에 같이 쓴다 */
export function periodText(i: HubItem): string {
  const d = daysOf(i), until = md(i.apply_until);
  if (d != null && d < 0) return "마감";
  if (isUrgent(i)) return d === 0 ? "오늘 마감" : `D-${d}${until ? ` · ${until}까지` : ""}`;
  if (i.status === "예정") return i.apply_from ? `${md(i.apply_from)} 오픈` : "곧 열림";
  if (i.status === "상시") return "상시";
  if (noPeriod(i)) return "기간 표기 없음";
  return until ? `${until}까지` : d != null ? `D-${d}` : "받는 중";
}

/** 큰 숫자 아래 작은 말 — 할인율 · 정액은 「할인」, 캐시백은 「적립」 */
export function heroCaption(i: HubItem): string {
  const sl = (i.sl ?? "").trim();
  if (FREEISH.test(sl) || !/\d/.test(sl)) return "";
  if (i.benefit_type === "캐시백") return "적립";
  if (i.benefit_type === "지원금") return "지원";
  if (i.benefit_type === "할인율" || i.benefit_type === "정액" || /%|원$/.test(sl)) return "할인";
  return "";
}

export const POPUP_TOPIC = "팝업·굿즈";
/** 팝업 · 굿즈 — hub popup 칸(12/12), 없는 옛 스냅샷이면 분야로 */
export const isPopup = (i: HubItem) => i.popup === true || (i.popup == null && i.topic === POPUP_TOPIC);
/** 대구 · 대구경북 권역 — 팝업 끌림을 더 준다(민열님 12/12: 대구 먼저) */
const DAEGYEONG = (i: HubItem) => i.region === "daegu" || i.region === "gyeongbuk" || i.zone === "daegyeong";
export const POPUP_PULL_NEAR = 15;
export const POPUP_PULL_FAR = 5;

/** 「12/1~12/17」 */
const span = (i: HubItem) => (i.apply_from && i.apply_until ? `${md(i.apply_from)}~${md(i.apply_until)}` : i.apply_until ? `~${md(i.apply_until)}` : i.apply_from ? `${md(i.apply_from)}~` : "");
/** 팝업 카드 한 줄 — 기간 · 장소 · 굿즈 · 예약 · 증정(모르는 칸은 뺀다). 팝업이 아니면 "" */
export function popupLine(i: HubItem): string {
  if (!isPopup(i)) return "";
  const p = i.popup_info ?? {};
  const where = p.venue || (i.place ?? "") || "";
  return [span(i), where, p.goods === true ? "굿즈 판매" : "", p.reserve === true ? "예약 필요" : p.reserve === false ? "예약 없이 입장" : "",
    p.gift ? `현장 증정 ${p.gift}` : ""].filter(Boolean).join(" · ");
}

/** 단계 몫 — 화면은 단계별 구획이라 구획 안 순서엔 영향이 없고, 「끌림 순」 목록 정렬에만 쓰인다 */
const TIER_PULL: Record<Tier, number> = { 1: 30, 2: 20, 3: 10, 4: 0 };

export interface PullCtx { hasLogo?: boolean; isNew?: boolean; kids?: number }

/** 끌림 점수(대략 0~120). 클수록 크게 보인다 */
export function pull(i: HubItem, c: PullCtx = {}): number {
  let p = TIER_PULL[tierOf(i)];
  if (i.narrow) p -= 15;
  if (isStudent(i)) p += STUDENT_PULL;
  p += Math.max(0, Math.min(100, i.s ?? 0)) * 0.4;
  if (isFreeish(i)) p += 18;
  const pct = pctOf(i.sl);
  if (pct != null) p += pct >= 50 ? 12 : pct >= 30 ? 6 : 0;
  const d = daysOf(i);
  if (d != null && d >= 0) p += d <= 3 ? 12 : d <= 7 ? 6 : 0;
  if (noPeriod(i)) p -= NO_PERIOD_DROP;
  if (c.hasLogo) p += 10;
  if (i.image) p += 14;   // 12/11 사진이 있는 혜택이 소재로 더 끌림 — 큰 카드 · 타일로 먼저
  if (isPopup(i)) p += DAEGYEONG(i) ? POPUP_PULL_NEAR : POPUP_PULL_FAR;   // 12/12 팝업 · 굿즈 — 대구 · 대구경북 +15, 그 밖 +5
  if (c.isNew) p += 4;
  p += 2 * Math.min(3, c.kids ?? 0);
  return Math.round(p * 10) / 10;
}

/**
 * 대학생 · 20대 혜택(1단계) 안 작은 갈래 셋(12/13 19:51 민열님) — 카드 슬라이드 대신 갈래별 격자, 갈래 안 순서는 rank(앱과 같은 순서).
 *   popup 팝업 · 축제/행사 — 팝업 · 굿즈(popup 칸 · 분야), 관광공사 축제(account tourapi), 할인이 아닌 공연 · 전시 · 축제 같은 행사 글
 *   sale  할인 프로모션 — 무료 · 1+1 · 할인율 · 금액 할인 · 결제사 할인(토스페이 · 네이버페이 · CU Pay 등 결제 시 할인)
 *   etc   기타 프로모션 — 증정 · 적립 · 이용권 · 응모 · 추첨 · 경품 등 나머지
 * 근거는 benefit_type(무료 · 할인율 · 정액 = 할인, 세기 90 이상 무료 · 1+1 도 할인)이 먼저, 없으면 글(할인 · 1+1 · 0원)과 세기 s 등급 구간(백엔드 hub.py:
 *   무료 · 1+1 90~100 · 할인율 70~89 · 금액 55~69 = 할인 / 증정 · 이용권 50 · 적립 45 · 기타 40 · 대출 30 · 응모 · 추첨 28 · 경품 26 = 기타).
 */
export type Sub = "popup" | "sale" | "etc";
export const SUBS: Sub[] = ["popup", "sale", "etc"];
export const SUB_LABEL: Record<Sub, string> = { popup: "팝업 · 축제/행사", sale: "할인 프로모션", etc: "기타 프로모션" };
const SALE_TYPE = new Set(["무료", "할인율", "정액"]);
/** 세기 등급 「금액 할인」 아래끝 — 이 위(55~100)는 무료 · 1+1 · 할인율 · 금액 할인 */
const SALE_MIN_S = 55;
/** 세기 등급 「무료 · 1+1」(90~100) — 타입이 증정 · 적립이어도 무료면 할인 쪽 */
const FREE_MIN_S = 90;
const SALE_WORD = /할인|1\+1|2\+1|무료|(^|[^\d,])0원/;
const OTHER_WORD = /적립|캐시백|포인트|증정|응모|추첨|경품|이용권|사은품/;
const PAY_WORD = /페이|pay|payco/i;
const EVENT_WORD = /팝업|축제|페스티벌|공연|전시|콘서트|뮤지컬|박람회|버스킹/;
export function subOf(i: HubItem): Sub {
  if (isPopup(i) || i.account === "tourapi") return "popup";
  const txt = `${i.sl ?? ""} ${i.one ?? ""} ${i.title ?? ""}`;
  const bt = i.benefit_type;
  const sale = bt
    ? SALE_TYPE.has(bt) || (i.s ?? 0) >= FREE_MIN_S || /^(1\+1|2\+1)$/.test((i.sl ?? "").trim()) || (PAY_WORD.test(txt) && /할인/.test(txt))
    : SALE_WORD.test(txt) || ((i.s ?? 0) >= SALE_MIN_S && !OTHER_WORD.test(txt));
  if (sale) return "sale";
  return EVENT_WORD.test(`${i.one ?? ""} ${i.title ?? ""}`) ? "popup" : "etc";
}

/* ── 색 ── */

/** 분야 색 — 로고가 없거나 무채색일 때. 남색(세틀라이트) 옆에서 서로 구분되는 채도 높은 여섯 */
export const TOPIC_COLOR: Record<string, string> = {
  식음료: "#E8590C", 패션뷰티: "#C2255C", 문화여가: "#6741D9", 교통여행: "#1971C2",
  테크: "#0C8599", 건강: "#2B8A3E", 금융지원: "#364FC7", 일자리: "#364FC7", 학습: "#364FC7",
  "팝업·굿즈": "#F08C00",
};
export const NAVY = "#050072";

export function hexToRgb(h: string): [number, number, number] {
  const s = h.replace("#", "");
  const v = s.length === 3 ? s.split("").map((c) => c + c).join("") : s;
  return [0, 2, 4].map((k) => parseInt(v.slice(k, k + 2), 16)) as [number, number, number];
}
export const rgbToHex = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
/** WCAG 상대 휘도 */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const INK = "#0B0B2B";
/**
 * 카드 바탕 · 글자색. 밝은 색(노랑 · 연두)은 짙은 글자, 나머지는 흰 글자 — 흰 글자가 4.5:1 이 안 나오면 바탕을 조금씩 어둡게.
 * 브랜드 색을 크게 바꾸지 않으려고 어둡게만 한다(색상은 그대로)
 */
export function inkFor(bg: string): { bg: string; ink: string; soft: string } {
  if (contrast(bg, INK) >= 7 && luminance(bg) > 0.4) return { bg, ink: INK, soft: "rgba(11,11,43,0.72)" };
  let [r, g, b] = hexToRgb(bg);
  let cur = bg;
  for (let k = 0; k < 20 && contrast(cur, "#ffffff") < 4.5; k++) { r *= 0.9; g *= 0.9; b *= 0.9; cur = rgbToHex(r, g, b); }
  return { bg: cur, ink: "#ffffff", soft: "rgba(255,255,255,0.8)" };
}

/**
 * 로고 픽셀(RGBA)에서 브랜드 색. 채도 있는 색이 6% 이상이면 가장 많은 색 덩어리의 평균,
 * 아니면 검은 글자 로고(무신사 · 29CM)는 거의 검정, 그 밖(흰 로고 등)은 null — 분야 색으로 물러난다
 */
export function dominant(px: ArrayLike<number>): string | null {
  const buckets = new Map<number, [number, number, number, number]>();
  let total = 0, dark = 0, colored = 0;
  for (let k = 0; k + 3 < px.length; k += 4) {
    const r = px[k], g = px[k + 1], b = px[k + 2], a = px[k + 3];
    if (a < 128) continue;
    total += 1;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 60) { dark += 1; continue; }
    if (mn > 225) continue;
    if ((mx - mn) / mx < 0.35) continue;
    colored += 1;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(key) ?? [0, 0, 0, 0];
    e[0] += r; e[1] += g; e[2] += b; e[3] += 1;
    buckets.set(key, e);
  }
  if (!total) return null;
  if (colored / total >= 0.06) {
    const top = [...buckets.values()].sort((x, y) => y[3] - x[3])[0];
    return rgbToHex(top[0] / top[3], top[1] / top[3], top[2] / top[3]);
  }
  return dark / total >= 0.15 ? "#141414" : null;
}

/** 소재 카피 한 줄 — 제목 · 대상 · 기간 */
/** 카드 사진 칸에 그리는 법 — kogl-3(공공누리 변경금지 · TourAPI Type3)은 자르기 없이 원본 비율 그대로(contain),
 *  관광공사 사진인데 유형을 모르면 변경금지로 본다(12/12). 나머지는 칸을 채운다(cover). 덮개 · 글자는 얹지 않는다. 출처 표기는 사진 칸 아래 늘 */
export function imageMode(i: HubItem): "none" | "cover" | "contain" {
  if (!i.image) return "none";
  if (i.image_license === "kogl-3" || i.image_license === "Type3") return "contain";
  return isTour(i) && !i.image_license ? "contain" : "cover";
}
const isTour = (i: HubItem) => i.account === "tourapi" || /^https:\/\/tong\.visitkorea\.or\.kr\//.test(i.image ?? "");
/** 사진 출처 표기 — 관광공사 사진은 표기가 비어 있어도 「한국관광공사」 */
export function imageCredit(i: HubItem): string {
  if (imageMode(i) === "none") return "";
  const c = (i.image_credit ?? "").trim() || (isTour(i) ? "한국관광공사" : "");
  return c ? `이미지 ${c}` : "";
}

/** 혜택 세기 등급 — 90 이상 3(남색 칩) · 70 이상 2(옅은 남색) · 나머지 1(회색). 목록 줄 · 압축형 카드 칩이 같이 쓴다 */
export const powTier = (s: number): 1 | 2 | 3 => (s >= 90 ? 3 : s >= 70 ? 2 : 1);
/** 혜택 칩 글 — 「83% 할인」 「20만원 적립」 「무료」 「증정」 */
export const heroText = (i: HubItem) => [(i.sl || "혜택").trim(), heroCaption(i)].filter(Boolean).join(" ");

/**
 * 작은 갈래 접기(12/13 21:37 민열님) — 사진 있는 카드와 없는 카드(압축형)를 나눠 각자 rank 순서 그대로.
 * 처음엔 사진 카드 rows 줄 + 압축형 rows 줄(사진 카드가 없으면 압축형 rows+1 줄), 나머지는 「더 보기」로
 */
export function foldSub<T extends HubItem>(rs: T[], photoCols: number, plainCols: number, more = false, rows = 2): { photo: T[]; plain: T[]; hidden: number } {
  const photo = rs.filter((r) => imageMode(r) !== "none"), plain = rs.filter((r) => imageMode(r) === "none");
  if (more) return { photo, plain, hidden: 0 };
  const p = photo.slice(0, Math.max(1, photoCols) * rows);
  const q = plain.slice(0, Math.max(1, plainCols) * (photo.length ? rows : rows + 1));
  return { photo: p, plain: q, hidden: rs.length - p.length - q.length };
}

export function copyLine(i: HubItem): string {
  const aud = audLabel(i);
  return [i.one, aud && aud !== "원문에 없음" ? `대상 ${aud}` : "", periodText(i)].filter(Boolean).join(" · ");
}

/* ── 링크(12/14) — 카드 · 상세의 「원문」 자리. 대표 링크 하나 + 다를 때만 보조 ── */

export type LinkKind = "coupon" | "detail" | "source";
export interface HubLink {
  kind: LinkKind;
  href: string;
  /** 버튼 글 — 「쿠폰 · 신청」 · 「상세 보기」 · 「인스타 원문」(출처가 인스타가 아니면 「원문」) */
  label: string;
  /** 주소의 호스트(www. 뺌) — 긴 주소 대신 보조 링크 · 툴팁에 쓴다 */
  host: string;
  insta: boolean;
}
const LINK_LABEL: Record<Exclude<LinkKind, "source">, string> = { coupon: "쿠폰 · 신청", detail: "상세 보기" };
/** http(s) 주소만 — 그 밖(빈 값 · javascript: · 깨진 글)은 링크로 쓰지 않는다 */
function httpUrl(v: unknown): URL | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname ? u : null;
  } catch { return null; }
}
const linkKey = (u: URL) => `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
function mkLink(kind: LinkKind, u: URL): HubLink {
  const host = u.hostname.replace(/^www\./, "");
  const insta = /(^|\.)instagram\.com$/i.test(host);
  return { kind, href: u.href, host, insta, label: kind === "source" ? (insta ? "인스타 원문" : "원문") : LINK_LABEL[kind] };
}
/**
 * 항목의 링크 — main 은 link_best(없는 옛 스냅샷이면 coupon → detail → source 순으로 직접 고름),
 * 갈래는 link_best 가 coupon_url 과 같으면 coupon, detail_url 과 같으면 detail, 그 밖은 source.
 * subs 는 main 과 주소가 다를 때만: 쿠폰이 대표면 상세, 그리고 원래 source_url. 링크가 하나도 없으면 main=null
 */
export function linksOf(i: Pick<HubItem, "source_url" | "coupon_url" | "detail_url" | "link_best">): { main: HubLink | null; subs: HubLink[] } {
  const coupon = httpUrl(i.coupon_url), detail = httpUrl(i.detail_url), source = httpUrl(i.source_url);
  const best = httpUrl(i.link_best) ?? coupon ?? detail ?? source;
  if (!best) return { main: null, subs: [] };
  const same = (a: URL | null, b: URL) => a != null && linkKey(a) === linkKey(b);
  const kind: LinkKind = same(coupon, best) ? "coupon" : same(detail, best) ? "detail" : "source";
  const subs: HubLink[] = [];
  if (kind === "coupon" && detail && !same(detail, best)) subs.push(mkLink("detail", detail));
  if (source && !same(source, best) && !subs.some((s) => linkKey(new URL(s.href)) === linkKey(source))) subs.push(mkLink("source", source));
  return { main: mkLink(kind, best), subs };
}

/* ── 사용한 소재(1211) — 숨기지 않고 표시만 ── */

export const USED_CHANNELS = ["인스타", "릴스", "카드뉴스", "블로그", "기타"] as const;
/** 기록이 있는가 */
export const hasUsed = (i: Pick<HubItem, "used">) => (i.used?.length ?? 0) > 0;
/** 가장 최근 기록 — 날짜가 같으면 나중에 쌓인 것 */
export function lastUsed(used: HubUsed[] | null | undefined): HubUsed | null {
  let best: HubUsed | null = null;
  for (const u of used ?? []) if (!best || u.at >= best.at) best = u;
  return best;
}
/** 「사용 2회 · 최근 12/10 인스타」 — 기록이 없으면 빈 글 */
export function usedBadge(used: HubUsed[] | null | undefined): string {
  const last = lastUsed(used);
  return last ? `사용 ${used!.length}회 · 최근 ${md(last.at)} ${last.channel}` : "";
}
/** 기록 한 줄 — 「12/10 · 인스타 · 민열 · 메모」 */
export const usedLine = (u: HubUsed) => [md(u.at), u.channel, u.by, u.note].filter(Boolean).join(" · ");
/** 오늘(로컬) YYYY-MM-DD — 날짜 칸 기본값 */
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** 채널 입력 정리 — 앞뒤 공백 · 이어진 공백 · 20자 */
export const cleanChannel = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, 20);

/* ── 날짜 범위 필터(1211) — 마케팅팀이 소재가 겹치지 않게 고를 때 ── */

export type RangeBasis = "period" | "seen";
export interface DateRange { from: string; to: string; basis: RangeBasis; always: boolean }
export const NO_RANGE: DateRange = { from: "", to: "", basis: "period", always: true };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** 「2026-12-11」 모양이 아니거나 없는 날(2월 30일)이면 빈 글 */
export function cleanDate(v: string | null | undefined): string {
  const s = (v ?? "").trim();
  if (!ISO.test(s)) return "";
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? "" : s;
}
/** 시작 > 끝이면 서로 바꾼다. 둘 중 하나만 있어도 된다 */
export function normRange(r: DateRange): DateRange {
  const from = cleanDate(r.from), to = cleanDate(r.to);
  return from && to && from > to ? { ...r, from: to, to: from } : { ...r, from, to };
}
export const hasRange = (r: DateRange) => Boolean(r.from || r.to);

/** 혜택 기간이 [from, to] 와 겹치나. 시작 · 끝 중 하나만 있으면 그쪽으로 연다. 둘 다 없으면 always 가 정한다 */
export function overlaps(i: Pick<HubItem, "apply_from" | "apply_until">, r: DateRange): boolean {
  if (!hasRange(r)) return true;
  const a = cleanDate((i.apply_from ?? "").slice(0, 10)), b = cleanDate((i.apply_until ?? "").slice(0, 10));
  if (!a && !b) return r.always;
  if (r.from && b && b < r.from) return false;
  if (r.to && a && a > r.to) return false;
  return true;
}
/** 수집일(hub 에 들어온 날 = created_at)이 범위 안인가. 날짜가 없으면 뺀다 */
export function seenIn(i: Pick<HubItem, "created_at">, r: DateRange): boolean {
  if (!hasRange(r)) return true;
  const d = cleanDate((i.created_at ?? "").slice(0, 10));
  if (!d) return false;
  return (!r.from || d >= r.from) && (!r.to || d <= r.to);
}
export const inRange = (i: HubItem, r: DateRange) => (r.basis === "seen" ? seenIn(i, r) : overlaps(i, r));

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** 빠른 버튼 — 이번 주(월~일) · 이번 달 · 다음 달 · 지난 30일(오늘 포함) */
export function quickRange(kind: "week" | "month" | "next" | "last30", now: Date): { from: string; to: string } {
  const y = now.getFullYear(), m = now.getMonth();
  if (kind === "week") { const mon = addDays(now, -((now.getDay() + 6) % 7)); return { from: ymd(mon), to: ymd(addDays(mon, 6)) }; }
  if (kind === "month") return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) };
  if (kind === "next") return { from: ymd(new Date(y, m + 1, 1)), to: ymd(new Date(y, m + 2, 0)) };
  return { from: ymd(addDays(now, -29)), to: ymd(now) };
}

/** URL 쿼리 ↔ 범위 — from · to · basis(seen) · always=0 */
export function rangeFromQuery(q: string): DateRange {
  const p = new URLSearchParams(q);
  return normRange({ from: p.get("from") ?? "", to: p.get("to") ?? "", basis: p.get("basis") === "seen" ? "seen" : "period", always: p.get("always") !== "0" });
}
/** 범위를 쿼리에 얹은 새 쿼리 글(앞의 ? 없음). 다른 쿼리는 그대로 */
export function rangeToQuery(q: string, r: DateRange): string {
  const p = new URLSearchParams(q);
  ["from", "to", "basis", "always"].forEach((k) => p.delete(k));
  if (hasRange(r)) {
    if (r.from) p.set("from", r.from);
    if (r.to) p.set("to", r.to);
    if (r.basis === "seen") p.set("basis", "seen");
    if (!r.always) p.set("always", "0");
  }
  return p.toString();
}
