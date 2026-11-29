import test from "node:test";
import assert from "node:assert/strict";
import { buildStoreMonthlyData, storeMissing, type PartnerMonth } from "../src/lib/draft/storeMonthly";
import {
  monthlyAutoMessage, monthlyDraft, monthlyFinalizeProblems, monthlyReportId, monthlyRowState, monthlyTitle,
} from "../src/lib/draft/storeMonthlyRecord";
import { planMonthlyBatch, type MonthlyCandidate } from "../src/lib/draft/storeMonthlyPlan";
import { isMonthlyReport, monthlyFilename, monthlyPageHtml } from "../src/lib/draft/monthlyPage";
import { memoActivityReader } from "../src/lib/draft/storeMonthlyReport";
import type { MonthlyStoreReport } from "../src/lib/draft/types";

/**
 * 가게 월간 보고서를 **매장 리포트 저장소에 싣는 것**(1129) — 승인하면 사장님 앱·웹에 보인다.
 *
 * 여기서 잡아야 하는 것:
 *   ① 매장·달당 한 칸(id)이라 자동이 여러 번 돌아도 겹치지 않는가.
 *   ② 사장님께 보이기 전(초안)과 뒤(보냄), 되돌린 것을 화면이 헷갈리지 않는가.
 *   ③ 슬랙 알림·Probe 화면에 매장 숫자가 나란히 서지 않는가(동종 매장 비교 금지).
 *   ④ 자동이 묶음(15곳)으로 끝까지 가고, 같은 매장을 두 번 만들지 않는가.
 *   ⑤ 사장님 링크는 굳힌 양식을 그리고, 담당자 띠·주의는 사장님께 안 나가는가.
 * 숫자는 지어낸 것이다(공개 저장소 — 실제 매장 숫자를 넣지 않는다).
 */

const db: PartnerMonth = {
  store: { restaurant_id: 7, name: "테스트가게", is_affiliate: true, hidden_from_app: false, stamp_enabled: true },
  period: "2026-10",
  complete: true,
  stats: { coupon_used: 5, stamp: 12, revisit: 3 },
  prev: { period: "2026-09", coupon_used: 2, stamp: 15, revisit: 0 },
  loyal_total: 4,
  wishlist_total: 7,
};
const data = buildStoreMonthlyData({ period: "2026-10", db, viewers: 42, viewersPrev: 30, today: "2026-11-02" });

const draft = (o: Partial<MonthlyStoreReport> = {}): MonthlyStoreReport => ({
  ...monthlyDraft({ rid: 7, storeName: "테스트가게", period: "2026-10", data, warnings: ["GA4 주의"], actor: "Probe 자동", now: "2026-11-02T01:00:00.000Z" }),
  ...o,
});

test("① id 는 매장·달로 정해진다 — 자동이 몇 번 돌아도 같은 칸", () => {
  assert.equal(monthlyReportId(7, "2026-10"), "mon-7-202610");
  assert.equal(monthlyReportId(123, "2027-01"), "mon-123-202701");
  assert.match(monthlyReportId(999999, "2026-12"), /^[A-Za-z0-9_-]{1,40}$/); // 백엔드 ID_RE
});

test("초안 — 게시물 리포트와 같은 저장소 꼴(kind=monthly · plan_id 0 · DRAFT), 양식 JSON 을 굳힌다", () => {
  const r = draft();
  assert.equal(r.kind, "monthly");
  assert.equal(r.plan_id, 0);
  assert.equal(r.status, "DRAFT");
  assert.equal(r.token, null);
  assert.equal(r.title, "테스트가게 10월 가게 월간 보고서");
  assert.equal(r.snapshot.store.name, "테스트가게"); // 백엔드가 매장 이름을 여기서 읽는다(협찬 판정 · 슬랙 큐)
  assert.equal(r.snapshot.period, "2026-10");
  assert.equal(r.snapshot.data, data);
  assert.deepEqual(r.snapshot.warnings, ["GA4 주의"]);
  assert.equal(r.summary, data.summary);
  assert.ok(monthlyTitle("가".repeat(200), "2026-10").length <= 120);
});

test("② 상태 — 초안 · 보냄, 되돌린 것은 「없음」(다시 만들 수 있다)", () => {
  assert.equal(monthlyRowState(undefined), "none");
  assert.equal(monthlyRowState(null), "none");
  assert.equal(monthlyRowState({ status: "DRAFT" }), "draft");
  assert.equal(monthlyRowState({ status: "SENT" }), "sent");
  assert.equal(monthlyRowState({ status: "LINKED" }), "sent");
  assert.equal(monthlyRowState({ status: "REVOKED" }), "none");
});

test("승인 검사 — 초안만, 그 달 이야기가 없는 양식은 막는다", () => {
  assert.deepEqual(monthlyFinalizeProblems(draft(), storeMissing), []);
  assert.deepEqual(monthlyFinalizeProblems(draft({ status: "SENT" }), storeMissing), ["초안만 승인할 수 있습니다."]);
  const empty = buildStoreMonthlyData({
    period: "2026-10", db: { ...db, stats: { coupon_used: 0, stamp: 0, revisit: 0 } }, viewers: 0, viewersPrev: 0, today: "2026-11-02",
  });
  const problems = monthlyFinalizeProblems(draft({ snapshot: { ...draft().snapshot, data: empty } }), storeMissing);
  assert.ok(problems.some((p) => p.includes("빈 종이")), problems.join(" / "));
});

test("③ 슬랙 알림 — 매장 이름만, 숫자는 싣지 않는다 · 승인 화면 링크 · 부를 사람", () => {
  const text = monthlyAutoMessage({
    period: "2026-10",
    created: [{ id: "mon-7-202610", name: "테스트가게" }, { id: "mon-8-202610", name: "다른가게" }],
    skippedEmpty: 3,
    origin: "https://app.wouldulike.kr",
    mentions: "<@U123>",
  });
  assert.match(text, /10월 가게 월간 보고서 초안\* — 2곳/);
  assert.match(text, /테스트가게 · 다른가게/);
  assert.match(text, /<@U123> — \*Probe 에서 확인하고 승인해 주세요\.\*/);
  assert.match(text, /https:\/\/app\.wouldulike\.kr\/dashboard\/admin\?tab=probe-reports&rtab=monthly\|/);
  assert.match(text, /앱 기록이 없어 만들지 않은 매장 3곳/);
  assert.doesNotMatch(text, /쿠폰|스탬프|\b42\b|\b12\b/); // 매장 숫자 없음
});

test("슬랙 알림 — 매장이 많으면 서른 곳까지 적고 나머지는 「외 N곳」", () => {
  const created = Array.from({ length: 34 }, (_, i) => ({ id: `mon-${i}-202610`, name: `가게${i}` }));
  const text = monthlyAutoMessage({ period: "2026-10", created, skippedEmpty: 0, origin: "https://x", mentions: "" });
  assert.match(text, /— 34곳/);
  assert.match(text, /외 4곳/);
  assert.doesNotMatch(text, /가게33/);
  assert.doesNotMatch(text, /만들지 않은 매장/);
  assert.match(text, /\n\*Probe 에서 확인/); // 부를 사람이 없으면 줄 앞에 아무것도 없다
});

const cand = (rid: number, o: Partial<MonthlyCandidate> = {}): MonthlyCandidate => ({ rid, name: `가게${rid}`, visible: true, record: null, ...o });

test("④ 묶음 — 앱에 보이는 매장만, 매장 번호 순, 15곳씩 next_after 로 이어 간다", () => {
  const all = [cand(30), cand(10), cand(20, { visible: false }), ...Array.from({ length: 20 }, (_, i) => cand(100 + i))];
  const first = planMonthlyBatch(all);
  assert.equal(first.eligible, 22);
  assert.deepEqual(first.todo.map((c) => c.rid).slice(0, 3), [10, 30, 100]);
  assert.equal(first.todo.length, 15);
  assert.equal(first.next_after, first.todo[14].rid);
  const second = planMonthlyBatch(all, { after: first.next_after! });
  assert.equal(second.todo.length, 7);
  assert.equal(second.next_after, null);
  // 두 묶음이 겹치지 않고 빠짐도 없다
  const seen = [...first.todo, ...second.todo].map((c) => c.rid);
  assert.equal(new Set(seen).size, 22);
});

test("묶음 — 이미 초안·보낸 매장은 건너뛰고, 되돌린 것은 사람이 다시 만들 때만", () => {
  const all = [
    cand(1, { record: { id: "mon-1-202610", status: "DRAFT" } }),
    cand(2, { record: { id: "mon-2-202610", status: "SENT" } }),
    cand(3, { record: { id: "mon-3-202610", status: "REVOKED" } }),
    cand(4),
  ];
  const auto = planMonthlyBatch(all);
  assert.deepEqual(auto.todo.map((c) => c.rid), [4]);
  assert.equal(auto.had, 3);
  const redo = planMonthlyBatch(all, { rids: [3], redoRevoked: true });
  assert.deepEqual(redo.todo.map((c) => c.rid), [3]);
  assert.equal(redo.eligible, 1);
  // 고른 매장이 숨김 매장이면 아무것도 안 만든다
  assert.deepEqual(planMonthlyBatch([cand(5, { visible: false })], { rids: [5] }).todo, []);
});

test("⑤ 사장님 링크 — 굳힌 양식 · 열람 비콘, 담당자 띠와 주의는 안 나간다", () => {
  const r = draft({ status: "SENT", title: "테스트가게 10월 가게 월간 보고서" });
  const token = "a".repeat(40);
  const html = monthlyPageHtml(r, { site: "https://app.wouldulike.kr", preview: false, beaconToken: token });
  assert.ok(html.includes(`/api/r/${token}/view`));
  assert.ok(!html.includes("data-preview-bar"));
  assert.ok(!html.includes("GA4 주의"));
  assert.ok(html.includes('property="og:title" content="테스트가게 10월 가게 월간 보고서"'));
  assert.ok(html.includes('"name": "테스트가게"')); // 양식 JSON 이 들어갔다
  // 토큰 꼴이 아니면 비콘을 넣지 않는다
  assert.ok(!monthlyPageHtml(r, { site: "https://x", preview: false, beaconToken: "nope" }).includes("/view"));
});

test("담당자 미리보기 — 파일 받기 띠 · 주의 · 상태, 비콘은 없다(열람으로 세지 않는다)", () => {
  const html = monthlyPageHtml(draft(), { site: "https://app.wouldulike.kr", preview: true, beaconToken: "a".repeat(40) });
  assert.ok(html.includes("data-preview-bar"));
  assert.ok(html.includes("승인 전"));
  assert.ok(html.includes("GA4 주의"));
  assert.ok(!html.includes("/api/r/"));
  assert.equal(monthlyFilename(draft()), "우주라이크_테스트가게_2026-10");
  assert.equal(isMonthlyReport({ kind: "monthly" }), true);
  assert.equal(isMonthlyReport({ kind: "post" }), false);
  assert.equal(isMonthlyReport(null), false);
});

test("GA4 매장 활동은 같은 창을 한 번만 읽는다 — 수십 곳을 만들어도 BigQuery 는 달마다 한 번", async () => {
  let calls = 0;
  const read = memoActivityReader(async () => { calls++; return { ok: true, data: { stores: {} } } as never; });
  await Promise.all([read({ start: "20261001", end: "20261031" }), read({ start: "20261001", end: "20261031" }), read({ start: "20260901", end: "20260930" })]);
  await read({ start: "20261001", end: "20261031" });
  assert.equal(calls, 2);
});
