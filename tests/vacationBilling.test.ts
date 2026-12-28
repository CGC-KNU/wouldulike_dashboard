import test from "node:test";
import assert from "node:assert/strict";
import { VACATION, chargeableMonths, isBillingMonth, isUnpaidStore, isVacationMonth, openMonths, planBilling, resumePeriod, vacationLabel, vacationTerms, type StoreRow, type TaxInvoice } from "../src/lib/draft/types";
import { buildBlockers } from "../src/lib/draft/blockers";
import { buildEvents } from "../src/app/dashboard/admin/astro/Calendar";

/** 방학 달을 바꿔 끼우고 시험한 뒤 되돌린다 */
const withMonths = (months: string[], f: () => void) => { const old = VACATION.months; VACATION.months = months; try { f(); } finally { VACATION.months = old; } };
const WINTER = ["01", "02"], SUMMER_TOO = ["01", "02", "07", "08"];

const monthly = { billing_months: null, billing_start_period: "2026-09" };
const quarterly = { billing_months: 3, billing_start_period: "2026-10" };
const store = (ops: object = {}, over: object = {}) => ({
  restaurant_id: 1, name: "가게", tier: "BOOST", is_affiliate: true,
  ops: { billing: "UNKNOWN", pay_cycle: "MONTHLY", monthly_fee: 10000, contract_started_on: "2026-09-01", contract_ends_on: "2027-02-28", ...ops }, ...over,
}) as unknown as StoreRow;
const inv = (over: object = {}) => ({ id: "i", restaurant_id: 1, name: "가게", period: "2027-01", months: 1, total: 10000, status: "PENDING", paid_at: null, requested_at: null, issued_at: null, approved_at: null, ...over }) as unknown as TaxInvoice;
const events = (s: StoreRow[], ym: string, i: TaxInvoice[] = []) => buildEvents(s, [], ym, () => {}, () => {}, i);
const kinds = (s: StoreRow[], ym: string, i: TaxInvoice[] = []) => events(s, ym, i).map((e) => e.kind).filter((k) => ["payment", "vacation", "contract_end"].includes(k));

// 백엔드 astro/tests_bot.py 의 test_months_match_dashboard 와 같은 값이다 — 한쪽을 바꾸면 다른 쪽 시험도 같이 바꾼다
test("운영 값: 2027년부터 1·2월과 7·8월 (백엔드와 같은 달)", () => {
  assert.deepEqual(VACATION, { from: "2027-01", months: SUMMER_TOO });
  assert.deepEqual(["2026-01", "2026-07", "2026-12", "2027-01", "2027-02", "2027-03", "2028-02"].map((p) => isVacationMonth(p)), [false, false, false, true, true, false, true]);
  assert.equal(resumePeriod("2027-01"), "2027-03");
  assert.equal(resumePeriod("2026-12"), "2026-12");
  assert.equal(vacationLabel("2027-02"), "방학, 3월 재개");
});

test("겨울만이면: 여름은 청구하고 재개는 3월 하나", () => withMonths(WINTER, () => {
  assert.equal(isVacationMonth("2027-07"), false);
  assert.deepEqual(vacationTerms(), [{ months: [1, 2], resume: 3 }]);
  assert.equal(chargeableMonths("2027-03", 6), 6);
  assert.ok(isBillingMonth({ billing_months: 3, billing_start_period: "2027-04" }, "2027-07"));
}));

test("여름: 7·8월 0원, 9월 재개", () => {
  assert.deepEqual(["2026-07", "2027-06", "2027-07", "2027-08", "2027-09"].map((p) => isVacationMonth(p)), [false, false, true, true, false]);
  assert.equal(resumePeriod("2027-07"), "2027-09");
  assert.equal(vacationLabel("2027-08"), "방학, 9월 재개");
  assert.deepEqual(vacationTerms(), [{ months: [1, 2], resume: 3 }, { months: [7, 8], resume: 9 }]);
  assert.deepEqual(planBilling(monthly, "2027-07", null), { skip: "vacation" });
  assert.deepEqual(planBilling(monthly, "2027-08", 4), { period: "2027-09", months: 4 });
  assert.equal(chargeableMonths("2027-03", 6), 4);
  assert.equal(isUnpaidStore(store(), [], "2027-08"), false);
  assert.equal(isUnpaidStore(store(), [], "2027-09"), true);
  const april = { billing_months: 3, billing_start_period: "2027-04" };
  assert.deepEqual(["2027-04", "2027-06", "2027-07", "2027-09", "2027-10", "2027-12"].filter((p) => isBillingMonth(april, p)), ["2027-04", "2027-09", "2027-12"]);
});

test("월납: 12월은 그대로, 1·2월은 안 만들고 3월에 다시", () => {
  assert.deepEqual(planBilling(monthly, "2026-12", null), { period: "2026-12", months: 1 });
  assert.deepEqual(planBilling(monthly, "2027-01", null), { skip: "vacation" });
  assert.deepEqual(planBilling(monthly, "2027-02", 1), { skip: "vacation" });
  assert.deepEqual(planBilling(monthly, "2027-03", null), { period: "2027-03", months: 1 });
});

test("여러 달치: 3월부터 간격을 다시 세고 방학 앞에서 자른다", () => {
  const on = ["2026-10", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-06", "2027-09", "2027-12", "2028-03"].filter((p) => isBillingMonth(quarterly, p));
  assert.deepEqual(on, ["2026-10", "2027-03", "2027-06", "2027-09", "2027-12", "2028-03"]);
  assert.deepEqual(planBilling(quarterly, "2027-12", null), { period: "2027-12", months: 1 });
  assert.equal(chargeableMonths("2027-09", 6), 4);
  assert.equal(chargeableMonths("2027-03", 6), 4);
  // 3월 뒤에 시작한 매장은 자기 시작 월 기준, 여름이 지나면 9월부터 다시 센다
  assert.ok(!isBillingMonth({ billing_months: 3, billing_start_period: "2027-04" }, "2027-06"));
});

test("학기 선납은 막지 않는다: 방학에 고른 묶음은 3월부터 전액", () => {
  assert.deepEqual(planBilling(monthly, "2027-01", 4), { period: "2027-03", months: 4 });
  assert.deepEqual(planBilling(monthly, "2026-09", 4), { period: "2026-09", months: 4 });
});

test("입금 미확인: 방학에 계산서가 없으면 빼고, 이미 만든 건 그대로 센다", () => {
  const s = store();
  assert.equal(isUnpaidStore(s, [], "2026-12"), true);
  assert.equal(isUnpaidStore(s, [], "2027-01"), false);
  assert.equal(isUnpaidStore(s, [inv()], "2027-01"), true);
  assert.equal(isUnpaidStore(s, [inv({ paid_at: "2027-01-02" })], "2027-01"), false);
  assert.equal(isUnpaidStore(s, [inv({ status: "CANCELED" })], "2027-01"), false);
  assert.equal(isUnpaidStore(s, [], "2027-03"), true);
  assert.equal(isUnpaidStore(store({ pay_cycle: "LUMP" }), [], "2027-01"), true);
});

test("할 일: 방학에는 청구·입금 독촉이 없고 3월에 돌아온다", () => {
  const ids = (p: string, i: TaxInvoice[] = []) => buildBlockers([store()], [], i, p, `${p}-05`).map((b) => b.id).filter((x) => /^(bill|pay):/.test(x));
  assert.deepEqual(ids("2026-12"), ["bill:1"]);
  assert.deepEqual(ids("2027-01"), []);
  assert.deepEqual(ids("2027-02"), []);
  assert.deepEqual(ids("2027-03"), ["bill:1"]);
  assert.deepEqual(ids("2027-01", [inv()]), ["pay:1"]);
});

test("일정: 방학은 입금 예정·2월 종료 대신 한 줄, 3월은 입금 예정", () => {
  assert.deepEqual(kinds([store()], "2026-12").filter((k) => k !== "contract_end"), ["payment"]);
  const feb = events([store(), store({}, { restaurant_id: 2 })], "2027-02").filter((e) => e.kind === "vacation");
  assert.equal(feb.length, 1);
  assert.equal(feb[0].label, "방학, 3월 재개");
  assert.match(feb[0].sub ?? "", /유료 2곳/);
  assert.deepEqual(kinds([store()], "2027-02"), ["vacation"]);
  assert.deepEqual(kinds([store()], "2027-03"), ["payment"]);
  // 무료 매장의 종료일과 1월에 따로 적은 종료일은 남는다
  assert.deepEqual(kinds([store({}, { tier: "FREE" })], "2027-02"), ["contract_end"]);
  assert.ok(kinds([store({ contract_ends_on: "2027-01-20" })], "2027-01").includes("contract_end"));
  // 이미 만든 계산서가 있으면 입금 예정으로 남는다
  assert.deepEqual(kinds([store()], "2027-01", [inv()]), ["payment"]);
});

test("겹치는 계산서: 뒤쪽 달만 덮였으면 3월은 살린다, 고른 묶음은 겹치면 안 만든다", () => {
  const april = [{ period: "2027-04", months: 1 }];
  assert.equal(openMonths(april, "2027-03", 3, false), 1);
  assert.equal(openMonths(april, "2027-03", 3, true), 0);
  assert.equal(openMonths([{ period: "2027-03", months: 4 }], "2027-03", 1, false), 0);
  assert.equal(openMonths([], "2027-03", 4, true), 4);
});

test("일정: 이미 만든 계산서가 있으면 그 금액을 보인다", () => {
  const e = events([store()], "2026-12", [inv({ period: "2026-12", months: 4, total: 40000 })]).find((x) => x.kind === "payment");
  assert.match(e?.sub ?? "", /^40,000원 \(4개월분\)$/);
});
