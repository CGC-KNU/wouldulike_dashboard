import { test } from "node:test";
import assert from "node:assert/strict";
import type { HubItem } from "../src/app/dashboard/admin/hub/hubApi";
import { contrast, copyLine, dominant, heroCaption, imageMode, inkFor, kindOf, pctOf, pull, tiers } from "../src/app/dashboard/admin/hub/pull";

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

test("세 칸 — 피처 5 · 중간 9 까지, 같은 계정은 피처 1장 · 중간 2장", () => {
  const rows = Array.from({ length: 30 }, (_, k) => item({ account: k < 10 ? "cu" : `a${k}`, kind: "leisure", s: 95, sl: "무료", dday: k < 10 ? 2 : 20 }));
  const t = tiers(rows, (r) => pull(r, { hasLogo: true }));
  assert.equal(t.feature.length, 5);
  assert.equal(t.mid.length, 9);
  assert.equal(t.feature.length + t.mid.length + t.rest.length, 30);
  assert.equal(t.feature.filter((r) => r.account === "cu").length, 1);
  assert.ok(t.mid.filter((r) => r.account === "cu").length <= 2);
});

test("세 칸 — 약한 것은 피처로 올리지 않는다", () => {
  const t = tiers([item({ kind: "public", s: 10, sl: "응모" })], (r) => pull(r));
  assert.equal(t.feature.length, 0);
  assert.equal(t.rest.length, 1);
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
