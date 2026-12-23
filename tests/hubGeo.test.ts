import { test } from "node:test";
import assert from "node:assert/strict";
import type { HubItem } from "../src/app/dashboard/admin/hub/hubApi";
import { pickGeo } from "../src/app/dashboard/admin/hub/hubApi";
import { coverage, inPath, regionOf, sidoFromText, units } from "../src/app/dashboard/admin/hub/geo";

/** 허브 전국판 — 시도 짐작 · 경로 거르기 · 커버리지 · 빈 geo (1211 검수 지적 고정). 데이터는 지어낸 것이다 */

let seq = 0;
function item(over: Partial<HubItem>): HubItem {
  seq += 1;
  return {
    id: seq, account: "acc", school: null, org: null, provider: null, title: null, benefit: null, audience: null, verify_method: null, how_to: null,
    topic: null, benefit_type: null, period_type: null, apply_from: null, apply_until: null, quota: null, deadline_raw: null, evidence: null,
    source_url: null, review_state: "auto", created_at: null, layer: null, scope: null, useful: 3, oneliner: null, trust: null, verify_note: null,
    group_key: null, status: "접수중", dday: null, s: 50, sl: "혜택", lv: "nation", where: "", one: "x",
    ...over,
  };
}

test("시도 짐작: 중앙로는 대구가 함께 있을 때만 · 학교 이름 속 시도는 소재지가 아니다", () => {
  assert.equal(sidoFromText("대전 중앙로"), "daejeon");
  assert.equal(sidoFromText("중앙로"), null);
  assert.equal(sidoFromText("대구 중앙로"), "daegu");
  assert.equal(sidoFromText("경북대 북문"), "daegu");
  assert.equal(sidoFromText("대구·경북"), "daegu");
  assert.equal(sidoFromText("동성로"), "daegu");
  assert.equal(sidoFromText("부산대 앞"), null);
  assert.equal(sidoFromText("대구 서구"), "daegu");
});

test("region 짐작: 대구대 캠퍼스 → 경북, 새 region 칸이 있으면 그것만", () => {
  assert.equal(regionOf(item({ lv: "campus", school: "대구대", where: "대구대 · 총학생회" })), "gyeongbuk");
  assert.equal(regionOf(item({ lv: "campus", school: "경북대", where: "경북대 · IT대학" })), "daegu");
  assert.equal(regionOf(item({ lv: "region", where: "대구", region: "busan" })), "busan");
  assert.equal(regionOf(item({ lv: "region", where: "", scope: "온라인" })), null);
  assert.equal(regionOf(item({ lv: "nation", school: "경북대" })), null);
});

test("학교를 고르면 시도 조건은 보지 않는다", () => {
  // 학교 소재지 짐작이 틀려도(경북으로 잡혀도) 그 학교 항목은 빠지지 않는다
  const it = item({ lv: "campus", school: "경북대", region: "gyeongbuk", where: "경북대 · IT대학", org: "IT대학" });
  assert.equal(inPath(it, { region: "daegu", school: "경북대", unit: null }), true);
  // 12/11 결정: 대구를 고르면 대구경북 권역(경북 캠퍼스 항목 포함)까지 — 앱 API 와 같은 규칙
  assert.equal(inPath(it, { region: "daegu", school: null, unit: null }), true);
  assert.equal(inPath(it, { region: "seoul", school: null, unit: null }), false);
});

test("대구를 고르면 대구경북 권역 · 전국까지, 다른 권역은 뺀다", () => {
  const daegu = { region: "daegu", school: null, unit: null };
  assert.equal(inPath(item({ lv: "region", region: "daegu", scope_level: "region" }), daegu), true);
  assert.equal(inPath(item({ lv: "region", region: "gyeongbuk", scope_level: "region" }), daegu), true);
  assert.equal(inPath(item({ lv: "nation", scope_level: "national", region: null }), daegu), true);
  assert.equal(inPath(item({ lv: "region", region: "seoul", scope_level: "region" }), daegu), false);
  assert.equal(inPath(item({ lv: "region", region: null, zone: "capital", scope_level: "region" }), daegu), false);
  assert.equal(inPath(item({ lv: "region", region: null, zone: "noncapital", scope_level: "region" }), daegu), true);
});

test("특정 대학 = 그 캠퍼스 + 전국 브랜드 · 공공 + 근방 지역, 다른 학교는 뺀다", () => {
  const p = { region: "daegu", school: "0000005", unit: null };
  assert.equal(inPath(item({ lv: "campus", school_code: "0000005", region: "daegu", scope_level: "campus" }), p), true);
  assert.equal(inPath(item({ lv: "campus", layer: "campus", school_code: "0000068", region: "daegu", scope_level: "campus" }), p), false);
  // 학교 이름이 붙은 상권 글(출처 학생회 아님)은 학교가 아니라 지역으로 — 영대 앞 가게가 경북대에도 보인다
  assert.equal(inPath(item({ lv: "campus", layer: "local", school_code: "0000151", region: "gyeongbuk", scope_level: "campus" }), p), true);
  assert.equal(inPath(item({ lv: "campus", layer: "local", school_code: "0000999", region: "seoul", scope_level: "campus" }), p), false);
  assert.equal(inPath(item({ lv: "campus", layer: "campus", school_code: "0000151", region: "gyeongbuk", scope_level: "campus" }), p), false);
  assert.equal(inPath(item({ lv: "nation", scope_level: "national", region: null }), p), true);
  assert.equal(inPath(item({ lv: "region", region: "daegu", scope_level: "region" }), p), true);
  assert.equal(inPath(item({ lv: "region", region: "seoul", scope_level: "region" }), p), false);
});

test("unit_code 가 있으면 단위는 그 칸 · 이름은 geo.units", () => {
  const a = item({ lv: "dept", school_code: "0000005", unit_code: "0000005.eng", org: "공대 학생회" });
  const b = item({ lv: "dept", school_code: "0000005", unit_code: "0000005.eng", org: "공과대학" });
  const u = units([a, b], "0000005", { units: [{ code: "0000005.eng", school: "0000005", name: "공과대학" }] });
  assert.deepEqual(u, [{ key: "0000005.eng", name: "공과대학", n: 2 }]);
  assert.equal(inPath(a, { region: null, school: "0000005", unit: "0000005.eng" }), true);
});

test("커버리지: 묶음 수로 세고 · 빠른 선택은 코드로 출처를 찾는다", () => {
  const g1 = item({ lv: "campus", school: "경북대", where: "경북대 · IT대학", group_key: "g" });
  const g2 = item({ lv: "campus", school: "경북대", where: "경북대 · IT대학", group_key: "g" });
  const solo = item({ lv: "region", where: "대구" });
  const cov = coverage([g1, g2, solo, item({})], { sources: { school: { "0000068": 3 } } });
  assert.equal(cov.national, 1);
  assert.equal(cov.regions.find((r) => r.code === "daegu")?.n, 2);
  assert.equal(cov.schools.find((s) => s.name === "경북대")?.n, 1);
  const kmu = cov.schools.find((s) => s.name === "계명대");
  assert.equal(kmu?.n, 0);
  assert.equal(kmu?.sources, 3);
  assert.equal(kmu?.pinned, true);
});

test("빈 geo 틀은 없는 것 — counts.sources 로 넘어간다", () => {
  const empty = { schools: [], sources: {} };
  const out = pickGeo(empty, { counts: { sources: { school: { "0000005": 4 } } } });
  assert.equal(out?.schools, undefined);
  assert.deepEqual(out?.sources, { school: { "0000005": 4 } });
  assert.equal(pickGeo(empty, {}), null);
  assert.equal(pickGeo({ schools: [{ code: "1", name: "가" }], sources: {} }, {})?.schools?.length, 1);
});
