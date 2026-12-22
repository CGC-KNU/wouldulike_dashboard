import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignPrefill, campaignWindow, pickableCampaigns, type PrefillStore } from "../src/lib/coupons/campaignPrefill";
import type { BoardCampaign, BoardStore } from "../src/app/dashboard/admin/campaign/campaignApi";

const camp = (over: Partial<BoardCampaign>): BoardCampaign => ({
  id: "c1", name: "겨울 방학 캠페인", start: "2026-12-24", end: "2026-12-31", concept: "", guide: "", status: "", links: [], ...over,
});
const bs = (id: string, name: string, area = "경북대"): BoardStore => ({ id, name, area, location: "", category: "한식" });
const app = (rid: number, name: string, usual: string | null = null, campus = "경북대"): PrefillStore => ({
  restaurant_id: rid, name, campus, usual: usual ? { benefit: usual } : null,
});

test("캠페인명은 쿠폰 이름, 매장 쿠폰 혜택 · 사용 조건은 전용 혜택의 혜택 · 비고", () => {
  const c = camp({ links: [{ storeId: "b1", coupon: " 음료 무료 ", conditions: "포장 제외" }] });
  const p = campaignPrefill(c, [bs("b1", "가게 경대점")], [app(10, "가게 경대점")], 50);
  assert.equal(p.title, "겨울 방학 캠페인");
  assert.equal(p.titleCut, false);
  assert.deepEqual(p.custom, [{ restaurant_id: 10, title: "음료 무료", subtitle: "포장 제외" }]);
});

test("혜택 칸이 비면 평소 한정쿠폰 매장은 대상으로, 없는 매장은 알린다 · 못 찾은 매장도 알린다", () => {
  const c = camp({ links: [{ storeId: "b1", coupon: "" }, { storeId: "b2" }, { storeId: "b3", coupon: "1천원 할인" }] });
  const p = campaignPrefill(c, [bs("b1", "한정있음"), bs("b2", "한정없음"), bs("b3", "앱에없는곳")], [app(1, "한정있음", "사이드 무료"), app(2, "한정없음")], 50);
  assert.deepEqual(p.picked, [1]);
  assert.deepEqual(p.noBenefit, ["한정없음"]);
  assert.deepEqual(p.missing, ["앱에없는곳"]);
  assert.equal(p.custom.length, 0);
});

test("지점 꼬리는 캠퍼스가 같을 때만 짝 — 계대점을 경대 매장으로 넣지 않는다", () => {
  const c = camp({ links: [{ storeId: "b1", coupon: "할인" }] });
  const p = campaignPrefill(c, [bs("b1", "가게 계대점", "계명대")], [app(10, "가게 경대점", null, "경북대")], 50);
  assert.deepEqual(p.missing, ["가게 계대점"]);
});

test("같은 앱 매장에 두 보드 매장이 걸리면 처음 것만, 긴 캠페인명은 자른다", () => {
  const c = camp({ name: "가".repeat(60), links: [{ storeId: "b1", coupon: "A" }, { storeId: "b2", coupon: "B" }] });
  const p = campaignPrefill(c, [bs("b1", "가게"), bs("b2", "가게 (본점)")], [app(10, "가게")], 50);
  assert.equal(p.title.length, 50);
  assert.equal(p.titleCut, true);
  assert.deepEqual(p.custom.map((x) => x.title), ["A"]);
});

test("불러올 캠페인 — 끝난 것 · 지운 것 · 매장 없는 것은 빼고 시작 순", () => {
  const l = [{ storeId: "b1" }];
  const list = pickableCampaigns([
    camp({ id: "late", start: "2027-01-05", end: "2027-01-10", links: l }),
    camp({ id: "ended", start: "2026-12-01", end: "2026-12-10", links: l }),
    camp({ id: "empty", links: [] }),
    camp({ id: "gone", links: l, deleted: true }),
    camp({ id: "now", start: "2026-12-20", end: "2026-12-28", links: l }),
  ], "2026-12-22");
  assert.deepEqual(list.map((c) => c.id), ["now", "late"]);
});

test("입력 기간 — 시작일 00:00 ~ 종료일 23:59, 이미 시작했으면 지금부터, 끝났거나 날짜가 이상하면 null", () => {
  assert.deepEqual(campaignWindow({ start: "2026-12-24", end: "2026-12-31" }, "2026-12-22T13:05"), { start: "2026-12-24T00:00", end: "2026-12-31T23:59", fromNow: false });
  assert.deepEqual(campaignWindow({ start: "2026-12-20", end: "2026-12-31" }, "2026-12-22T13:05"), { start: "2026-12-22T13:05", end: "2026-12-31T23:59", fromNow: true });
  assert.equal(campaignWindow({ start: "2026-12-01", end: "2026-12-10" }, "2026-12-22T13:05"), null);
  assert.equal(campaignWindow({ start: "", end: "2026-12-31" }, "2026-12-22T13:05"), null);
});
