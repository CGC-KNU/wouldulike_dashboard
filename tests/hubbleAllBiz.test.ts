import { test } from "node:test";
import assert from "node:assert/strict";
import { bizStores, catColor, catLabel, catOf, leadCategory, matchTies, normName, type BizDoc, type Store } from "../src/lib/hubble";

/** 허블 모든 업종(1214) — 상가정보 문서 b:<key> 를 식당 줄과 같은 모양으로 펴고, 후보 업종 칸 · 후보 표시가 맞는지 */

const doc = (rows: BizDoc["stores"], part = 1): BizDoc => ({
  campus: "가나대학교:본교:대구광역시", built_at: "2026-12-14", fit_version: 2, source: "상가정보_20260930", verified: false, part, parts: 2,
  cats: { G20405: ["G2", "소매", "종합 소매", "편의점"], I20101: ["I2", "음식", "한식", "백반/한정식"] },
  stores: rows,
});
const row = (id: string, c: string, extra: Partial<BizDoc["stores"][number]> = {}): BizDoc["stores"][number] =>
  ({ id, c, n: `가게${id}`, a: "대구 북구 대학로 1", y: 35.89, x: 128.61, d: 120, dn: 4, g: "B", sc: 42, p: [7, 25, 5], ...extra });

test("조각 여럿을 합쳐 펴고, 업종 이름은 문서 머리에서 찾는다", () => {
  const s = bizStores([doc([row("MA1", "G20405", { ch: "GS25", gn: "북문" })]), doc([row("MA2", "I20101")], 2), null]);
  assert.equal(s.length, 2);
  assert.deepEqual([s[0].k, s[0].L, s[0].m, s[0].c, s[0].ch, s[0].gn, s[0].u], ["상", "G2", "종합 소매", "편의점", "GS25", "북문", 1]);
  assert.deepEqual(s[0].p, { dense: 7, dist: 25, indep: 5, kind: 0, new: 0 });
  assert.equal(s[1].ch, null);
  assert.deepEqual([s[1].t, s[1].o], ["", ""]);   // 전화 · 개업일 없음 — 화면이 빈 칸으로 다룬다
  assert.equal(catOf(s[1]), "I2");
});

test("모르는 소분류 코드는 코드 그대로, 대분류는 「기타」(회색) — 음식으로 새지 않는다", () => {
  const [s] = bizStores([doc([row("MA3", "Z99999")])]);
  assert.equal(s.c, "Z99999");
  assert.equal(catOf(s), "ZZ");
  assert.equal(catLabel(catOf(s)), "기타");
  assert.equal(catColor("ZZ"), "#9CA3AF");
  assert.equal(catOf({}), "I2");   // 인허가 식당(L 없음)은 음식
  assert.equal(catLabel("Q1"), "보건의료");
});

test("후보 업종 칸 — 식당은 업태, 상가정보는 「대분류 · 소분류」, 50자에서 자름", () => {
  const [s] = bizStores([doc([row("MA1", "G20405")])]);
  assert.equal(leadCategory(s), "소매 · 편의점");
  const f = { k: "휴", c: "", L: undefined } as unknown as Store;
  assert.equal(leadCategory(f), "카페 · 분식");
  assert.equal(leadCategory({ ...s, c: "가".repeat(80) }).length, 50);
});

test("허블에서 넘긴 상가정보 후보는 메모의 상가업소번호로 이어진다", () => {
  const stores = bizStores([doc([row("MA1", "G20405"), row("MA2", "G20405")])]);
  const ties = matchTies(stores, [], [{ id: 7, name: "전혀 다른 이름", stage: "미컨택", owner: "a", memo: "허블에서 추가 · 주소 · 상가정보 MA2" }], "가나대");
  assert.deepEqual(Object.keys(ties), ["MA2"]);
});

test("1214 식당 밖 인허가 줄은 개업일 · 원천을, 교내 수기 줄은 src 를 그대로 넘긴다", () => {
  const [a, b, c] = bizStores([doc([row("L1", "G20405", { o: "2026-12-01", src: "인허가", geo: "addr" }), row("수기-1", "I20101", { src: "수기" }), row("MA1", "G20405")])]);
  assert.deepEqual([a.o, a.src, a.geo], ["2026-12-01", "인허가", "addr"]);
  assert.deepEqual([b.o, b.src], ["", "수기"]);
  assert.equal("src" in c, false);
});

test("1214 상호 별칭 — 영문 · 한글 표기가 달라도 같은 이름으로 본다(정본 scripts/hubble/name_alias.json)", () => {
  assert.equal(normName("비에이치씨(BHC) 신암점"), normName("BHC 신암점"));
  assert.equal(normName("GS25 경북대첨성관점"), normName("지에스25 경북대학교첨성관점"));
  assert.equal(normName("이디아커피"), normName("이디야커피"));
  assert.equal(normName("MAI CUONG QUAN"), "maicuongquan");
  const stores = bizStores([doc([row("MA9", "G20405", { n: "지에스25 경대북문점" })])]);
  const ties = matchTies(stores, [], [{ id: 1, name: "GS25 경북대북문점", stage: "컨택", owner: null }], "경북대학교:본교:대구광역시");
  assert.equal(ties.MA9?.kind, "lead");
});
