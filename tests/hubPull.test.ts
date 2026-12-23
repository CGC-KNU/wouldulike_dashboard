import { test } from "node:test";
import assert from "node:assert/strict";
import type { HubItem, HubUsed } from "../src/app/dashboard/admin/hub/hubApi";
import { bigOf, condLine, priceLine, NO_PERIOD_DROP, STUDENT_PULL, linksOf, cleanChannel, contrast, copyLine, councilOnly, hasUsed, isPopup, popupLine, lastUsed, localDay, usedBadge, usedLine, USED_CHANNELS, dominant, heroCaption, heroText, foldSub, powTier, imageCredit, imageMode, inkFor, isStudent, KIND_LABEL, kindOf, pctOf, pull, SUB_LABEL, subOf, SUBS, TIER_LABEL, tierOf } from "../src/app/dashboard/admin/hub/pull";

/** 허브 끌림(1211) — 끌림 점수 · 세 칸 나누기 · 브랜드 색 대비. 데이터는 지어낸 것이다 */

let seq = 0;
function item(over: Partial<HubItem>): HubItem {
  seq += 1;
  return {
    id: seq, account: "acc", school: null, org: null, provider: null, title: null, benefit: null, audience: null, verify_method: null, how_to: null,
    topic: null, benefit_type: null, period_type: null, apply_from: null, apply_until: null, quota: null, deadline_raw: null, evidence: null,
    source_url: null, review_state: "auto", created_at: null, layer: null, scope: null, useful: 3, oneliner: null, trust: null, verify_note: null,
    group_key: null, status: "접수중", dday: 20, s: 50, sl: "혜택", lv: "nation", where: "", one: "x",
    ...over,
  };
}

test("부류 — kind 칸이 먼저, 없으면 정부 · 공공 출처 · 분야로 짐작", () => {
  assert.equal(kindOf(item({ kind: "public", topic: "식음료" })), "public");
  assert.equal(kindOf(item({ account: "gov24" })), "public");
  assert.equal(kindOf(item({ topic: "금융지원" })), "public");
  assert.equal(kindOf(item({ topic: "식음료" })), "leisure");
});

test("할인율 읽기", () => {
  assert.equal(pctOf("63%"), 63);
  assert.equal(pctOf("최대 50 %"), 50);
  assert.equal(pctOf("무료"), null);
});

test("끌림 — 여가가 같은 세기의 공공보다, 무료 · 임박 · 로고가 위", () => {
  const base = { s: 80, sl: "30%" };
  assert.ok(pull(item({ ...base, kind: "leisure" })) > pull(item({ ...base, kind: "public" })));
  assert.ok(pull(item({ kind: "leisure", s: 95, sl: "무료" })) > pull(item({ kind: "leisure", s: 95, sl: "혜택" })));
  assert.ok(pull(item({ kind: "leisure", dday: 2 })) > pull(item({ kind: "leisure", dday: 20 })));
  assert.ok(pull(item({ kind: "leisure" }), { hasLogo: true }) > pull(item({ kind: "leisure" })));
  assert.ok(pull(item({ kind: "public", narrow: true })) < pull(item({ kind: "public" })));
  // 기간 표기 없음은 깎는다
  assert.ok(pull(item({ kind: "leisure", dday: null, status: "미상" })) < pull(item({ kind: "leisure", dday: 20 })));
});

test("작은 갈래 — 팝업 · 축제/행사: popup 칸 · 팝업 분야 · 관광공사 축제 · 할인이 아닌 행사 글", () => {
  assert.deepEqual(SUBS, ["popup", "sale", "etc"]);
  assert.equal(SUB_LABEL.popup, "팝업 · 축제/행사");
  assert.equal(subOf(item({ popup: true, benefit_type: "할인율", s: 80, sl: "30%" })), "popup");   // 팝업이면 할인이 있어도 팝업
  assert.equal(subOf(item({ topic: "팝업·굿즈" })), "popup");
  assert.equal(subOf(item({ account: "tourapi", s: 50, one: "대구 치맥 페스티벌" })), "popup");
  assert.equal(subOf(item({ benefit_type: null, s: 40, sl: "혜택", one: "2.28공원 재즈 공연" })), "popup");
  assert.equal(subOf(item({ benefit_type: "캐시백", s: 64, sl: "적립", one: "더현대 대구 팝업 10만원 이상 H.Point 적립" })), "popup");
});

test("작은 갈래 — 할인: 무료 · 1+1 · 할인율 · 금액 · 결제사 할인", () => {
  assert.equal(subOf(item({ benefit_type: "무료", s: 94, sl: "1+1", one: "아메리카노 1+1" })), "sale");
  assert.equal(subOf(item({ benefit_type: "할인율", s: 76, sl: "30%" })), "sale");
  assert.equal(subOf(item({ benefit_type: "정액", s: 56, sl: "2,000원" })), "sale");
  assert.equal(subOf(item({ benefit_type: "할인율", s: 62, one: "포켓CU 도서 전시 10% 할인" })), "sale");   // 할인이 먼저 — 행사 글이 섞여도
  assert.equal(subOf(item({ benefit_type: "사은품", s: 95, sl: "무료", one: "행사카드로 샌드위치 사면 커피 무료" })), "sale");   // 세기 90~ 무료 · 1+1
  // 결제사 — 타입이 적립이어도 결제 시 할인이면 할인
  assert.equal(subOf(item({ benefit_type: "캐시백", s: 72, sl: "10%", one: "토스페이로 결제하면 10% 즉시 할인" })), "sale");
  // 타입이 없으면 글 · 세기 구간(55~100 = 무료 · 1+1 · 할인율 · 금액)
  assert.equal(subOf(item({ benefit_type: null, s: 94, sl: "1+1", one: "CU페이 20종 최대 30% 추가 할인" })), "sale");
  assert.equal(subOf(item({ benefit_type: null, s: 61, sl: "1.5만원", one: "무진장 팩 15,200원에서 13,000원" })), "sale");
  assert.equal(subOf(item({ benefit_type: null, s: 40, sl: "혜택", one: "제휴카드 구매 시 커피 0원" })), "sale");
});

test("작은 갈래 — 기타: 증정 · 적립 · 이용권 · 응모 · 추첨 · 경품", () => {
  assert.equal(subOf(item({ benefit_type: "사은품", s: 50, sl: "증정", one: "커피세트 사면 캔뱃지 4개" })), "etc");
  assert.equal(subOf(item({ benefit_type: "캐시백", s: 45, sl: "적립", one: "첫구매 선착순 2천P" })), "etc");
  assert.equal(subOf(item({ benefit_type: "캐시백", s: 71, sl: "5%", one: "동네맛집 주문 최대 5% 적립" })), "etc");
  assert.equal(subOf(item({ benefit_type: "기회", s: 28, sl: "추첨", one: "댓글 이벤트 5천원권 10명 추첨" })), "etc");
  assert.equal(subOf(item({ benefit_type: "기회", s: 26, sl: "추첨", one: "브랜드 경품 응모" })), "etc");
  // 타입이 없으면 세기 구간 — 55 아래(증정 50 · 적립 45 · 기타 40 · 응모 28)는 기타, 55 위라도 적립 글이면 기타
  assert.equal(subOf(item({ benefit_type: null, s: 50, sl: "증정", one: "17잔 모으면 증정품" })), "etc");
  assert.equal(subOf(item({ benefit_type: null, s: 40, sl: "혜택", one: "앱 신상 좋아요 누르면 랜덤쿠폰" })), "etc");
  assert.equal(subOf(item({ benefit_type: null, s: 71, sl: "3%", one: "CU페이로 결제하면 최대 3% 적립" })), "etc");
});

test("바탕 · 글자 대비는 4.5:1 이상", () => {
  for (const c of ["#FFD400", "#E31937", "#00704A", "#7FDBFF", "#141414", "#FFFFFF", "#F5A623"]) {
    const { bg, ink } = inkFor(c);
    assert.ok(contrast(bg, ink) >= 4.5, `${c} → ${bg}/${ink} ${contrast(bg, ink).toFixed(2)}`);
  }
});

test("로고 색 — 채도 있는 색 · 검은 글자 로고 · 흰 로고", () => {
  const fill = (rgb: number[], n: number) => Array.from({ length: n }, () => [...rgb, 255]).flat();
  assert.equal(dominant([...fill([230, 0, 18], 30), ...fill([255, 255, 255], 70)]), "#e60012");
  assert.equal(dominant([...fill([0, 0, 0], 40), ...fill([255, 255, 255], 60)]), "#141414");
  assert.equal(dominant(fill([255, 255, 255], 100)), null);
});

test("큰 숫자 아래 말 · 카피 한 줄", () => {
  assert.equal(heroCaption(item({ sl: "63%", benefit_type: "할인율" })), "할인");
  assert.equal(heroCaption(item({ sl: "무료" })), "");
  assert.equal(heroCaption(item({ sl: "50%", benefit_type: "캐시백" })), "적립");
  assert.equal(copyLine(item({ one: "유니클로 후리스 체험단", audience: "앱 회원", apply_until: "2026-12-31", dday: 20 })), "유니클로 후리스 체험단 · 대상 앱 회원 · 12/31까지");
  assert.equal(copyLine(item({ one: "상시 할인", status: "상시", dday: null })), "상시 할인 · 상시");
});

test("카드 이미지 — kogl-3(변경금지)은 contain, 나머지는 cover, 없으면 none", () => {
  assert.equal(imageMode(item({})), "none");
  assert.equal(imageMode(item({ image: null })), "none");
  assert.equal(imageMode(item({ image: "https://tong.visitkorea.or.kr/a.jpg", image_license: "kogl-3" })), "contain");
  assert.equal(imageMode(item({ image: "https://tong.visitkorea.or.kr/a.jpg", image_license: "kogl-1" })), "cover");
  assert.equal(imageMode(item({ image: "https://bk.s3.ap-northeast-2.amazonaws.com/hub/img/a.jpg" })), "cover");
  // 12/12 TourAPI 원문 유형 Type3 · 유형 모르는 관광공사 사진은 자르지 않는다. 출처는 비어도 「한국관광공사」
  assert.equal(imageMode(item({ image: "https://tong.visitkorea.or.kr/a.jpg", image_license: "Type3" })), "contain");
  assert.equal(imageMode(item({ account: "tourapi", image: "https://tong.visitkorea.or.kr/a.jpg" })), "contain");
  assert.equal(imageCredit(item({ account: "tourapi", image: "https://tong.visitkorea.or.kr/a.jpg" })), "이미지 한국관광공사");
  assert.equal(imageCredit(item({ image: "https://bk.s3.ap-northeast-2.amazonaws.com/hub/img/a.jpg", image_credit: "인스타그램 @cu" })), "이미지 인스타그램 @cu");
  assert.equal(imageCredit(item({})), "");
});

/* ── 날짜 범위(1211) ── */
import { cleanDate, hasRange, inRange, normRange, overlaps, quickRange, rangeFromQuery, rangeToQuery, seenIn, NO_RANGE, type DateRange } from "../src/app/dashboard/admin/hub/pull";
const R = (over: Partial<DateRange>): DateRange => ({ ...NO_RANGE, ...over });

test("범위 — 시작 > 끝이면 바꾸고, 잘못된 날짜는 비운다", () => {
  assert.deepEqual(normRange(R({ from: "2026-12-20", to: "2026-12-01" })), R({ from: "2026-12-01", to: "2026-12-20" }));
  assert.equal(cleanDate("2026-02-30"), "");
  assert.equal(cleanDate("12/11"), "");
  assert.equal(hasRange(NO_RANGE), false);
});

test("겹침 — 양쪽 · 한쪽만 · 없음(상시 포함 체크)", () => {
  const r = R({ from: "2026-12-10", to: "2026-12-20" });
  assert.equal(overlaps({ apply_from: "2026-12-01", apply_until: "2026-12-10" }, r), true);   // 끝날 맞닿음
  assert.equal(overlaps({ apply_from: "2026-12-01", apply_until: "2026-12-09" }, r), false);
  assert.equal(overlaps({ apply_from: "2026-12-21", apply_until: "2026-12-31" }, r), false);
  assert.equal(overlaps({ apply_from: "2026-12-01", apply_until: "2026-12-31" }, r), true);   // 범위를 감쌈
  assert.equal(overlaps({ apply_from: null, apply_until: "2026-12-15" }, r), true);
  assert.equal(overlaps({ apply_from: null, apply_until: "2026-12-05" }, r), false);
  assert.equal(overlaps({ apply_from: "2026-12-15", apply_until: null }, r), true);
  assert.equal(overlaps({ apply_from: "2026-12-25", apply_until: null }, r), false);
  assert.equal(overlaps({ apply_from: null, apply_until: null }, r), true);
  assert.equal(overlaps({ apply_from: null, apply_until: null }, { ...r, always: false }), false);
  assert.equal(overlaps({ apply_from: "2026-01-01", apply_until: "2026-01-02" }, NO_RANGE), true);   // 범위 없으면 전부
  assert.equal(overlaps({ apply_from: null, apply_until: "2026-12-05" }, R({ to: "2026-12-20" })), true);   // 한쪽만 지정
  assert.equal(overlaps({ apply_from: "2026-12-25", apply_until: null }, R({ from: "2026-12-10" })), true);
});

test("수집일 기준 — created_at, 없으면 뺀다", () => {
  const r = R({ from: "2026-12-10", to: "2026-12-11", basis: "seen" });
  assert.equal(seenIn({ created_at: "2026-12-11T08:00:00Z" }, r), true);
  assert.equal(seenIn({ created_at: "2026-12-09T23:00:00Z" }, r), false);
  assert.equal(seenIn({ created_at: null }, r), false);
  assert.equal(inRange(item({ created_at: "2026-12-10" }), r), true);
});

test("빠른 버튼 — 2026-12-11(금)", () => {
  const now = new Date(2026, 11, 11);
  assert.deepEqual(quickRange("week", now), { from: "2026-12-07", to: "2026-12-13" });
  assert.deepEqual(quickRange("month", now), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(quickRange("next", now), { from: "2027-01-01", to: "2027-01-31" });
  assert.deepEqual(quickRange("last30", now), { from: "2026-11-12", to: "2026-12-11" });
});

test("URL 쿼리 왕복 — 다른 쿼리는 보존", () => {
  const r = R({ from: "2026-12-01", to: "2026-12-20", basis: "seen", always: false });
  assert.deepEqual(rangeFromQuery(rangeToQuery("x=1", r)), r);
  assert.match(rangeToQuery("x=1", r), /x=1/);
  assert.equal(rangeToQuery("from=2026-12-01&x=1", NO_RANGE), "x=1");
  assert.deepEqual(rangeFromQuery("from=2026-12-20&to=2026-12-01").from, "2026-12-01");
});

/** 사용한 소재(1211) — 표시만, 거르지 않는다 */
const u = (at: string, channel: string, over: Partial<HubUsed> = {}): HubUsed => ({ at, channel, by: "민열", note: "", rid: `r${at}${channel}`, ...over });

test("사용 배지 — 기록 없으면 빈 글, 있으면 횟수 · 최근 날짜 · 채널", () => {
  assert.equal(usedBadge(undefined), "");
  assert.equal(usedBadge([]), "");
  assert.equal(usedBadge([u("2026-12-10", "인스타")]), "사용 1회 · 최근 12/10 인스타");
  assert.equal(usedBadge([u("2026-12-10", "인스타"), u("2026-12-03", "블로그")]), "사용 2회 · 최근 12/10 인스타");
  // 쌓인 순서와 상관없이 날짜가 가장 늦은 것
  assert.equal(usedBadge([u("2026-12-10", "릴스"), u("2026-12-01", "블로그")]), "사용 2회 · 최근 12/10 릴스");
});

test("사용 기록 — 최근 · 있음 · 한 줄 · 채널 정리 · 오늘 날짜", () => {
  assert.equal(lastUsed([u("2026-12-01", "a"), u("2026-12-01", "b")])?.channel, "b");   // 같은 날이면 나중에 쌓인 것
  assert.equal(hasUsed(item({})), false);
  assert.equal(hasUsed(item({ used: [u("2026-12-10", "인스타")] })), true);
  assert.equal(usedLine(u("2026-12-10", "인스타", { note: "첫 장" })), "12/10 · 인스타 · 민열 · 첫 장");
  assert.equal(usedLine(u("2026-12-10", "인스타")), "12/10 · 인스타 · 민열");
  assert.equal(cleanChannel("  스레드   공식  "), "스레드 공식");
  assert.equal(cleanChannel("가".repeat(30)).length, 20);
  assert.deepEqual([...USED_CHANNELS], ["인스타", "릴스", "카드뉴스", "블로그", "기타"]);
  assert.equal(localDay(new Date(2026, 11, 1)), "2026-12-01");
});

test("팝업 · 굿즈(1212) — 끌림 대구 · 대구경북 +15 · 그 밖 +5, 칸 없는 옛 스냅샷은 분야로", () => {
  const base = { kind: "leisure" as const, s: 40, sl: "팝업" };
  const plain = pull(item({ ...base, region: "daegu" }));
  assert.equal(pull(item({ ...base, region: "daegu", popup: true })), plain + 15);
  assert.equal(pull(item({ ...base, region: "gyeongbuk", popup: true })), pull(item({ ...base, region: "gyeongbuk" })) + 15);
  assert.equal(pull(item({ ...base, zone: "daegyeong", popup: true })), pull(item({ ...base, zone: "daegyeong" })) + 15);
  assert.equal(pull(item({ ...base, region: "seoul", popup: true })), pull(item({ ...base, region: "seoul" })) + 5);
  assert.equal(pull(item({ ...base, popup: true })), pull(item(base)) + 5);   // 전국
  assert.ok(isPopup(item({ topic: "팝업·굿즈" })));
  assert.ok(!isPopup(item({ topic: "팝업·굿즈", popup: false })));             // hub 가 준 값이 먼저
  assert.ok(!isPopup(item({ topic: "식음료" })));
});

test("팝업 한 줄 — 기간 · 장소 · 굿즈 · 예약 · 증정, 모르는 칸은 뺀다 · 이모지 없음", () => {
  const it = item({ popup: true, apply_from: "2026-12-01", apply_until: "2026-12-17", place: "9층",
    popup_info: { venue: "더현대 대구", goods: true, reserve: true, gift: "포토카드" } });
  assert.equal(popupLine(it), "12/01~12/17 · 더현대 대구 · 굿즈 판매 · 예약 필요 · 현장 증정 포토카드");
  assert.equal(popupLine(item({ popup: true, apply_until: "2026-12-31", place: "트렌드팟 성수", popup_info: { reserve: false } })),
    "~12/31 · 트렌드팟 성수 · 예약 없이 입장");
  assert.equal(popupLine(item({ topic: "식음료" })), "");
  assert.doesNotMatch(popupLine(it), /\p{Extended_Pictographic}/u);
});

test("12/12 부류 화면 이름 — leisure 는 「문화·여가」", () => {
  assert.equal(KIND_LABEL.leisure, "문화·여가");
});

test("12/12 대학생 먼저 — 같은 부류 안에서 대학생 대상이 일반 20대 · 청년 대상보다 위, 부류 순서는 그대로", () => {
  assert.equal(isStudent(item({ student: true })), true);
  assert.equal(isStudent(item({ student: false, layer: "campus" })), false);   // 백엔드 칸이 먼저
  assert.equal(isStudent(item({ layer: "campus", school: "경북대", org: "공과대학", audience: "공대 학우" })), false);   // 12/13 학생회 제휴는 대학생 아님
  assert.equal(isStudent(item({ layer: "campus", school: "경북대", org: "학생처", audience: "재학생" })), true);      // 학교 공지는 대학생
  assert.equal(isStudent(item({ audience: "경북대 자율전공학부 학우 전체" })), true);
  assert.equal(isStudent(item({ audience: "전체", verify_method: "학생증 제시" })), true);
  assert.equal(isStudent(item({ audience: "누구나 (대학생 한정 아님)" })), false);
  assert.equal(isStudent(item({ audience: "만 19~34세 청년" })), false);
  const base = { kind: "leisure" as const, s: 80, sl: "30%" };
  assert.ok(pull(item({ ...base, student: true })) > pull(item({ ...base, audience: "20대" })));
  assert.ok(pull(item({ kind: "leisure", s: 80, sl: "30%", audience: "20대" })) > pull(item({ kind: "public", s: 80, sl: "30%", student: true })));
});

test("12/13 혜택 4단계 — 백엔드 tier 칸이 먼저, 없으면 같은 규칙으로", () => {
  assert.equal(tierOf(item({ tier: 3, layer: "brand" })), 3);
  assert.equal(tierOf(item({ layer: "brand", account: "tosspay" })), 1);              // 결제사 한정 쿠폰도 브랜드
  assert.equal(tierOf(item({ layer: "local", popup: true })), 1);                     // 팝업 · 굿즈
  assert.equal(tierOf(item({ layer: "local" })), 2);                                  // 상권
  assert.equal(tierOf(item({ layer: "public", account: "daegucity_official", kind: "leisure" })), 2);
  assert.equal(tierOf(item({ layer: "campus", school: "경북대", org: "학생처" })), 2);   // 학교 공지
  assert.equal(tierOf(item({ layer: "campus", school: "경북대", org: "IT대학" })), 3);   // 학생회 제휴
  assert.equal(tierOf(item({ layer: "campus", school: "경북대", account: "gov24" })), 4);
  assert.equal(tierOf(item({ layer: "public", account: "buk_daegu", kind: "public" })), 4);
  assert.deepEqual([1, 2, 3, 4].map((k) => TIER_LABEL[k as 1 | 2 | 3 | 4]), ["대학생 · 20대 혜택", "우리 캠퍼스 · 지역", "학생회 혜택", "공공 · 지원사업"]);
});

test("12/13 학생회 카드 대상 강조 — 「OO 학생만」, 총학생회는 학교 전체", () => {
  assert.equal(councilOnly(item({ layer: "campus", school: "경북대", org: "IT대학" })), "경북대 IT대학 학생만");
  assert.equal(councilOnly(item({ layer: "campus", school: "경북대", org: "자율전공학부 제휴" })), "경북대 자율전공학부 학생만");
  assert.equal(councilOnly(item({ layer: "campus", school: "경북대", org: "경북대학교 총학생회 제휴" })), "경북대 학생만");
  assert.equal(councilOnly(item({ layer: "brand", org: "CU" })), "");
  assert.equal(councilOnly(item({ tier: 1, layer: "campus", school: "경북대", org: "IT대학" })), "");   // 백엔드 단계가 먼저
});

test("작은 갈래 접기(12/13) — 사진 카드 · 압축형을 나눠 각자 rank 순서, 처음엔 사진 2줄 + 압축형 2줄", () => {
  const img = "https://bk.s3.ap-northeast-2.amazonaws.com/hub/img/a.jpg";
  const rs = [item({ one: "a" }), item({ one: "b", image: img }), item({ one: "c" }), item({ one: "d", image: img }), item({ one: "e" }), item({ one: "f", image: img })];
  const all = foldSub(rs, 2, 2, true);
  assert.deepEqual(all.photo.map((r) => r.one), ["b", "d", "f"]);
  assert.deepEqual(all.plain.map((r) => r.one), ["a", "c", "e"]);
  assert.equal(all.hidden, 0);
  // 사진 2열 × 2줄 = 4(3건 다), 압축형 1열 × 2줄 = 2 → 1건 접힘
  const f = foldSub(rs, 2, 1);
  assert.deepEqual(f.photo.map((r) => r.one), ["b", "d", "f"]);
  assert.deepEqual(f.plain.map((r) => r.one), ["a", "c"]);
  assert.equal(f.hidden, 1);
  // 사진이 하나도 없으면 압축형을 한 줄 더(3줄)
  const plain = [1, 2, 3, 4, 5, 6, 7].map((n) => item({ one: String(n) }));
  const g = foldSub(plain, 6, 2);
  assert.equal(g.plain.length, 6);
  assert.equal(g.hidden, 1);
  // kogl-3(contain)도 사진 카드
  assert.equal(foldSub([item({ image: "https://tong.visitkorea.or.kr/a.jpg", image_license: "kogl-3" })], 1, 1).photo.length, 1);
});

test("압축형 혜택 칩 — 세기 등급 · 글", () => {
  assert.equal(powTier(95), 3);
  assert.equal(powTier(90), 3);
  assert.equal(powTier(70), 2);
  assert.equal(powTier(69), 1);
  assert.equal(heroText(item({ sl: "83%", benefit_type: "할인율" })), "83% 할인");
  assert.equal(heroText(item({ sl: "20만원", benefit_type: "캐시백" })), "20만원 적립");
  assert.equal(heroText(item({ sl: "무료" })), "무료");
  assert.equal(heroText(item({ sl: "증정" })), "증정");
  assert.equal(heroText(item({ sl: "" })), "혜택");
});

test("링크 — 대표는 link_best, 갈래는 쿠폰 · 상세 · 원문, 원래 글은 다를 때만 보조", () => {
  const ig = "https://www.instagram.com/p/abc/";
  // 쿠폰이 대표: 상세 · 인스타 원문이 보조
  const a = linksOf({ source_url: ig, coupon_url: "https://brand.example/coupon?id=1", detail_url: "https://brand.example/event", link_best: "https://brand.example/coupon?id=1" });
  assert.deepEqual([a.main?.kind, a.main?.label], ["coupon", "쿠폰 · 신청"]);
  assert.deepEqual(a.subs.map((s) => [s.kind, s.label]), [["detail", "상세 보기"], ["source", "인스타 원문"]]);
  // 상세가 대표
  const b = linksOf({ source_url: ig, coupon_url: null, detail_url: "https://brand.example/event", link_best: "https://brand.example/event" });
  assert.deepEqual([b.main?.kind, b.main?.label, b.subs.length, b.subs[0]?.host], ["detail", "상세 보기", 1, "instagram.com"]);
  // 원문만 — 인스타면 「인스타 원문」, 아니면 「원문」. 보조 없음
  const c = linksOf({ source_url: ig, coupon_url: null, detail_url: null, link_best: ig });
  assert.deepEqual([c.main?.kind, c.main?.label, c.subs.length], ["source", "인스타 원문", 0]);
  const d = linksOf({ source_url: "https://www.gov.kr/portal/service/1", link_best: "https://www.gov.kr/portal/service/1" });
  assert.deepEqual([d.main?.label, d.main?.host, d.main?.insta], ["원문", "gov.kr", false]);
  // 옛 스냅샷(칸 없음) — source_url 로, link_best 가 없어도 coupon → detail → source 순
  assert.equal(linksOf({ source_url: ig }).main?.label, "인스타 원문");
  assert.equal(linksOf({ source_url: ig, coupon_url: "https://brand.example/c" }).main?.kind, "coupon");
  // 끝 빗금 · www 만 다른 주소는 같은 글 — 보조로 또 내지 않는다
  assert.equal(linksOf({ source_url: "https://instagram.com/p/abc", detail_url: ig, link_best: ig }).subs.length, 0);
  // 링크가 없거나 http(s) 가 아니면 없음
  assert.deepEqual(linksOf({ source_url: null }), { main: null, subs: [] });
  assert.equal(linksOf({ source_url: "javascript:alert(1)", link_best: "javascript:alert(1)" }).main, null);
  assert.equal(linksOf({ source_url: "글 주소 없음" }).main, null);
});

test("12/18 설문 v4 카드 칸 — 할인 폭 표기 · 조건 한 줄 · 원래 가격 → 할인 가격(원문에 있을 때만)", () => {
  // 백엔드 big 칸이 먼저, 옛 백엔드면 배지(sl)가 값일 때만
  assert.equal(bigOf({ big: "20%", sl: "20%" }), "20%");
  assert.equal(bigOf({ big: null, sl: "20%" }), null);
  for (const sl of ["20%", "1+1", "2+1", "무료", "3,000원", "1.5만원"]) assert.equal(bigOf({ sl }), sl);
  for (const sl of ["증정", "혜택", "응모", "팝업", ""]) assert.equal(bigOf({ sl }), null);
  // 조건 · 가격은 화면이 만들지 않는다 — 칸이 없으면 빈 값
  assert.equal(condLine({ cond_line: " 1인 1회 " }), "1인 1회");
  assert.equal(condLine({ cond_line: null }), "");
  assert.equal(condLine({}), "");
  assert.deepEqual(priceLine({ price_from: 7400, price_to: 4900 }), { from: "7,400원", to: "4,900원" });
  assert.equal(priceLine({ price_from: 4900, price_to: 7400 }), null);
  assert.equal(priceLine({ price_from: 7400, price_to: null }), null);
  assert.equal(priceLine({}), null);
  // 대학생 가산은 할인 폭 가산보다 작게 · 기간 표기 없음 감점은 작게
  const base = { kind: "leisure" as const, s: 76, audience: "20대" };
  assert.ok(pull(item({ ...base, sl: "30%" })) > pull(item({ ...base, sl: "10%", student: true })));
  assert.ok(pull(item({ ...base, sl: "30%", student: true })) > pull(item({ ...base, sl: "30%" })));
  assert.ok(STUDENT_PULL < 6 && NO_PERIOD_DROP <= 2);
});
