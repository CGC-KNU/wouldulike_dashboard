import { test } from "node:test";
import assert from "node:assert/strict";
import { withBadge } from "../src/app/dashboard/admin/hub/hubApi";
import {
  atShort, byCat, capBrand, catOf, condLine, dayShort, heroOf, isWeak, mockPool, openCount, priceOf, shortLine, sortNotes, meterText, nearLine, nearMap, SPOTS, splitUrls, stuText, tileOf, topRow, untilText, urgText, weekRows,
  type DamoaItem, type DamoaNote,
} from "../src/app/dashboard/admin/hub/damoaCalc";

/** 허브 「다모아」(1218) — 목업이 쓰는 셈. 혜택 글은 지어낸 것이다 */

let seq = 0;
const it = (o: Partial<DamoaItem>): DamoaItem => ({
  id: ++seq, account: "x", review_state: "auto", useful: 3, status: "접수중", scope_level: "national", lv: "nation", layer: "brand", topic: "식음료",
  brand: "가게", one: "가게 아메리카노 30% 할인", sl: "30%", pct: 30, s: 70, dday: 10, ...o,
} as DamoaItem);

test("카테고리 — 편의점 · 카페 · 음식 · 패션 · 뷰티 · 문화 · 팝업", () => {
  assert.equal(catOf(it({ brand: "GS25" })), "cvs");
  assert.equal(catOf(it({ brand: "메가MGC커피" })), "cafe");
  assert.equal(catOf(it({ brand: "배스킨라빈스" })), "cafe");
  assert.equal(catOf(it({ brand: "교촌치킨" })), "food");
  assert.equal(catOf(it({ brand: "무신사", topic: "패션뷰티" })), "fashion");
  assert.equal(catOf(it({ brand: "올리브영", topic: "패션뷰티" })), "beauty");
  assert.equal(catOf(it({ brand: "메가박스", topic: "문화여가" })), "culture");
  assert.equal(catOf(it({ brand: "아트박스", topic: "팝업·굿즈", popup: true })), "popup");
  assert.equal(catOf(it({ brand: "Notion", topic: "학습" })), "etc");
  // 허브 묶음 칸(§7)이 있으면 음식 · 카페 · 편의점은 그대로 따른다
  assert.equal(catOf(it({ brand: "교촌치킨", group: "cafe" })), "cafe");
  assert.equal(catOf(it({ brand: "무신사", topic: "패션뷰티", group: "life" })), "fashion");
});

test("목업에 쓰는 것 — 게시 중인 전국 브랜드 혜택만, 약한 것(추첨 · 응모)은 뒤로", () => {
  const rows = [
    it({ brand: "A", rank: 700 }), it({ brand: "B", rank: 900 }), it({ brand: "추첨", sl: "추첨", rank: 990 }),
    it({ brand: "검수", review_state: "pending" }), it({ brand: "마감", status: "마감" }), it({ brand: "쓸모", useful: 1 }),
    it({ brand: "학생회", layer: "campus", scope_level: "dept" }), it({ brand: "대구", scope_level: "region" }), it({ brand: "", provider: null, org: null }),
  ];
  assert.deepEqual(mockPool(rows).map((i) => i.brand), ["B", "A", "추첨"]);
  assert.equal(isWeak(it({ weak: 1, sl: "혜택" })), true);
});

test("맨 위 줄 — 맞춤은 음식 · 카페 · 편의점에서 할인 폭 큰 순, 곧 끝남은 3일 안 급한 순, 브랜드마다 하나", () => {
  const pool = mockPool([
    it({ brand: "GS25", pct: 50, sl: "1+1", dday: 2 }), it({ brand: "GS25", pct: 40, sl: "40%", dday: 0 }), it({ brand: "스타벅스", pct: 20, sl: "20%", dday: 1 }),
    it({ brand: "무신사", topic: "패션뷰티", pct: 70, sl: "70%", dday: 9 }), it({ brand: "교촌치킨", pct: 30, dday: null }), it({ brand: "응모", sl: "응모", dday: 0 }),
  ]);
  assert.deepEqual(topRow(pool, "pick").map((i) => i.brand), ["GS25", "교촌치킨", "스타벅스"]);
  assert.deepEqual(topRow(pool, "soon").map((i) => [i.brand, i.dday]), [["GS25", 0], ["스타벅스", 1]]);
  assert.deepEqual(topRow(pool, "near").map((i) => i.brand).sort(), ["GS25", "스타벅스"]);
  assert.equal(topRow(pool, "hot", 2).length, 2);
  assert.equal(capBrand(pool, 1).filter((i) => i.brand === "GS25").length, 1);
});

test("카테고리별 묶음 — 설문 순서(음식 → 카페 → 편의점 → 패션), 빈 묶음 없음", () => {
  const pool = mockPool([it({ brand: "무신사", topic: "패션뷰티" }), it({ brand: "CU" }), it({ brand: "CU" }), it({ brand: "CU" }), it({ brand: "컴포즈커피" }), it({ brand: "맘스터치" })]);
  const g = byCat(pool);
  assert.deepEqual(g.map((x) => x.cat), ["food", "cafe", "cvs", "fashion"]);
  assert.deepEqual([g[2].rows.length, g[2].total], [1, 3]);
});

test("이번 주 새 혜택 — 최근 7일에 들어온 것", () => {
  const pool = mockPool([it({ brand: "새", created_at: "2026-12-16T03:00:00+00:00" }), it({ brand: "옛", created_at: "2026-12-01T03:00:00+00:00" }), it({ brand: "모름", created_at: null })]);
  assert.deepEqual(weekRows(pool, "2026-12-18").map((i) => i.brand), ["새"]);
});

test("한 줄 문구 · 조건 한 줄", () => {
  assert.equal(shortLine(it({ brand: "배스킨라빈스", one: "배스킨라빈스 성탄 케이크 예약 최대 30% 혜택 · 기한 미확인" })), "성탄 케이크 예약 최대 30% 혜택");
  assert.ok(shortLine(it({ one: "가".repeat(60) }), 20).endsWith("…"));
  assert.equal(heroOf(it({ sl: " 1+1 " })), "1+1");
  assert.equal(heroOf(it({ sl: "혜택", big: "3,000원" })), "3,000원");
  assert.equal(condLine(it({ audience: "전국 누구나 (구매 대상 제한 표기 없음)" })), "누구나");
  assert.equal(condLine(it({ cond_line: "15,000원 이상 주문 · ID당 1일 1회", audience: "누구나" })), "15,000원 이상 주문 · ID당 1일 1회");
  assert.equal(condLine(it({ audience: "누구나(우리동네GS 앱 이용자)" })), "우리동네GS 앱 이용자");
  assert.equal(condLine(it({ audience: "비씨카드 또는 NH농협카드 개인 신용·체크카드 결제자" })), "비씨카드 또는 NH농협카드 개인 신용·체크카드 결제자");
  assert.equal(condLine(it({ audience: null })), "조건은 원문에서 확인");
  assert.equal(condLine(it({ audience_label: "원문에 없음" })), "조건은 원문에서 확인");
});

test("원래가 → 할인가 — 허브 가격 칸이 먼저, 옛 스냅샷이면 혜택 글에서. 원문에 없으면 지어내지 않는다", () => {
  assert.deepEqual(priceOf(it({ price_from: 7400, price_to: 4900, benefit: "1,000→700원" })), { from: 7400, to: 4900 });
  assert.equal(priceOf(it({ price_from: null, price_to: null, benefit: "붕어빵 1,000→700원" })), null);   // 허브가 「한 쌍 아님」으로 본 글
  assert.deepEqual(priceOf(it({ benefit: "붕어빵 1,000→700원, 구운란 1,300→1,000원" })), { from: 1000, to: 700 });
  assert.equal(priceOf(it({ brand: "메가MGC커피", benefit: "아메리카노 30% 할인", pct: 30 })), null);
  assert.equal(priceOf(it({ benefit: "700→1,000원 인상", pct: null, sl: "혜택" })), null);
});

test("마감 배지 — 3일 안일 때만, 「오늘만」은 당일에만", () => {
  assert.equal(urgText(it({ dday: 0 }), "today"), "오늘만");
  assert.equal(urgText(it({ dday: 2 }), "today"), "D-2");
  assert.equal(urgText(it({ dday: 0 }), "dday"), "D-DAY");
  assert.equal(urgText(it({ dday: 3 }), "soon"), "마감 임박");
  assert.equal(urgText(it({ dday: 1, quota: "100명" }), "first"), "선착순");
  assert.equal(urgText(it({ dday: 1, quota: null }), "first"), "마감 임박");
  assert.equal(urgText(it({ dday: 4 }), "today"), null);
  assert.equal(urgText(it({ dday: null }), "soon"), null);
  assert.equal(urgText(it({ dday: 9, days_left: 1 }), "dday"), "D-1");   // 백엔드가 센 남은 날을 먼저 본다
});

test("학생 배지 · 기간 · 브랜드 칸", () => {
  assert.deepEqual([stuText("school"), stuText("student"), stuText("id")], ["경북대 한정", "대학생 전용", "학생증 인증"]);
  assert.equal(untilText(it({ apply_until: "2026-12-31" })), "12/31까지");
  assert.equal(untilText(it({ apply_until: null, status: "상시" })), "상시");
  assert.equal(untilText(it({ apply_until: null, status: "미상" })), "기간 표기 없음");
  assert.equal(tileOf("GS25").initial, "GS");
  assert.equal(tileOf("올리브영").initial, "올");
  assert.deepEqual(tileOf("CU"), tileOf("CU"));
});

const note = (o: Partial<DamoaNote>): DamoaNote => ({ id: "n", sec: "check", title: "t", body: "", status: "open", decision: "", source: "", url: "", where: "", by: "human", author: "", created: "2026-12-18", updated: "2026-12-18", ...o });

test("메모 — 열린 것 먼저 · 최근에 고친 것 먼저, 근거는 올린 순서", () => {
  const notes = [note({ id: "a", status: "decided", updated: "2026-12-20" }), note({ id: "b", updated: "2026-12-18" }), note({ id: "c", updated: "2026-12-19" }),
    note({ id: "z", sec: "basis" }), note({ id: "y", sec: "basis" }), note({ id: "t", sec: "think" })];
  assert.deepEqual(sortNotes(notes, "check").map((n) => n.id), ["c", "b", "a"]);
  assert.deepEqual(sortNotes(notes, "basis").map((n) => n.id), ["z", "y"]);
  assert.equal(openCount(notes), 3);
  assert.equal(dayShort("2026-12-08"), "12/8");
  assert.equal(atShort("2026-12-18T05:30:00+00:00"), "12/18 14:30");
  assert.equal(atShort(null), "");
  assert.deepEqual(splitUrls("다모아로 (자동 · 근거 https://x.slack.com/archives/C1/p1)").map((p) => p.url), [false, true, false]);
});

test("내 주변 — 앱 응답의 가까운 매장으로 줄을 채우고 지점 · 거리를 붙인다", () => {
  const a = it({ brand: "GS25", one: "GS25 도시락 1+1", sl: "1+1" }), b = it({ brand: "스타벅스", one: "스타벅스 1+1", sl: "1+1" });
  const c = it({ brand: "맥도날드", one: "맥도날드 30% 할인" }), d = it({ brand: "동네가게", one: "동네가게 30% 할인" });
  const app = [
    { id: String(b.id), store_state: "near", near_store: { name: "경북대점", m: 87.4, lat: 35.89, lng: 128.61 } },
    { id: String(a.id), store_state: "near", near_store: { name: " ", m: 1240 } },
    { id: String(c.id), store_state: "none", near_store: null },
    { id: String(d.id), store_state: "unknown", near_store: null },
    { id: "x", store_state: "near", near_store: { name: "거리 없음" } },
  ];
  const near = nearMap(app);
  assert.deepEqual([...near.keys()], [String(b.id), String(a.id)]);
  assert.deepEqual(topRow([a, b, c, d], "near", 6, near).map((i) => i.id), [b.id, a.id]);      // 앱이 준 차례 · 매장 없는 브랜드는 빠진다
  assert.equal(nearLine(near.get(String(b.id))), "경북대점 · 90m");
  assert.equal(nearLine(near.get(String(a.id))), "1.2km");                                     // 지점 이름이 비면 거리만
  assert.equal(nearLine(undefined), null);
  assert.deepEqual([meterText(4), meterText(109), meterText(995), meterText(1000), meterText(2960)], ["10m", "110m", "1000m", "1.0km", "3.0km"]);
  assert.deepEqual(topRow([a, b, c, d], "near", 6).map((i) => i.id), [a.id, b.id, c.id]);       // 못 받았으면 흔한 브랜드로 대신
  assert.deepEqual(topRow([a, b, c, d], "near", 6, new Map()).map((i) => i.id), [a.id, b.id, c.id]);
  assert.equal(nearMap(null).size, 0);
  assert.ok(SPOTS.every((s) => s.lat > 33 && s.lat < 39 && s.lng > 124 && s.lng < 132) && new Set(SPOTS.map((s) => s.key)).size === SPOTS.length);
});

test("백엔드가 고친 배지가 있으면 그것을 쓴다(12/20)", () => {
  const [a, b, c] = withBadge([it({ sl: "4만원", badge: "20%" }), it({ sl: "1+1", badge: "1+1" }), it({ sl: "30%" })] as { sl: string; badge?: string | null }[]);
  assert.deepEqual([a.sl, b.sl, c.sl], ["20%", "1+1", "30%"]);
});
