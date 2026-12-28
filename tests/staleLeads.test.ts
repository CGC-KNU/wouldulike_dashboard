import test from "node:test";
import assert from "node:assert/strict";
import { buildBlockers } from "../src/lib/draft/blockers";
import { moodOf } from "../src/app/dashboard/admin/_shared/Satty";
import { navBadges, type SatelliteStatus } from "../src/app/dashboard/admin/_shared/useSatelliteStatus";
import type { Lead, StoreRow } from "../src/lib/draft/types";

// 민열님 1228: 멈춘 후보를 챙기라는 말을 더 내지 않는다. 미입금은 그대로 띄운다.
const old = "2026-01-01T00:00:00Z", noon = new Date("2026-12-28T12:00:00");
const lead = (o: object) => ({ id: "l1", name: "후보", stage: "컨택 중", owner: "가온", contacted_at: old, last_touch_at: old, due: null, meeting_at: null, campus: null, next_action: null, ...o }) as unknown as Lead;
const st = (unpaid: number, due = 0) => ({ leads: { active: 60, meetings: 0, funnel: [], side: 0 }, billing: { unpaid, pendingApprove: 0, paid: 0 }, probe: { high: 0, due, held: 0 } }) as unknown as SatelliteStatus;

test("오래 기록이 없는 후보는 「지금 막힌 것」에 서지 않는다", () => {
  assert.deepEqual(buildBlockers([], [lead({})], [], "2026-12", "2026-12-28"), []);
});

test("담당자가 비어 있는 후보도 서지 않는다", () => {
  assert.deepEqual(buildBlockers([], [lead({ owner: null }), lead({ id: "l2", owner: "" })], [], "2026-12", "2026-12-28"), []);
});

test("기한이 지났거나 날짜 없는 미팅은 그대로 선다", () => {
  const ids = buildBlockers([], [lead({ id: "a", due: "2026-12-01", owner: null }), lead({ id: "b", stage: "미팅 예정" })], [], "2026-12", "2026-12-28").map((b) => b.id);
  assert.deepEqual(ids, ["due:a", "meet:b"]);
});

test("입금 안 된 유료 매장은 그대로 선다", () => {
  const s = { restaurant_id: 1, name: "가게", tier: "BOOST", is_affiliate: true, ops: { billing: "UNKNOWN", pay_cycle: "MONTHLY", monthly_fee: 10000, contract_started_on: "2026-09-01", billing_months: null, billing_start_period: "2026-09" } } as unknown as StoreRow;
  assert.equal(buildBlockers([s], [lead({})], [], "2026-12", "2026-12-28")[0]?.kind, "money");
});

test("세티와 메뉴 배지는 후보로 재촉하지 않고 미입금은 말한다", () => {
  assert.equal(moodOf(st(0), 0, noon).mood, "idle");
  assert.equal(moodOf(st(3), 0, noon).go, "astro-billing");
  assert.equal(moodOf(st(0, 5), 0, noon).go, "probe-reports");
  assert.deepEqual(navBadges(st(2)), { "astro-billing": 2 });
});
