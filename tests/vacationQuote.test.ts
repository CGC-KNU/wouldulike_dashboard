import test from "node:test";
import assert from "node:assert/strict";
import { minTermTo, quotePay, quotePeriod, quoteStart, quoteTotal, resumeText, vacationNote } from "../src/lib/quote/quote";
import { VACATION, addPeriod, invoiceAmounts, planBilling } from "../src/lib/draft/types";

/** 견적서의 금액과 기간이 청구와 같은지 (민열님 12/28). 방학 달은 VACATION.months 한 곳, 여름을 넣은 경우도 같이 본다. */
const withMonths = (months: string[], f: () => void) => { const old = VACATION.months; VACATION.months = months; try { f(); } finally { VACATION.months = old; } };
const WINTER = ["01", "02"], SUMMER_TOO = ["01", "02", "07", "08"];

/** 견적서 한 장이 말하는 것 */
const quote = (starts: string, months: number) => {
  const v = { fee: 30000, vat: true, months, starts_on: quoteStart(starts, "BOOST") };
  const p = quotePeriod(v);
  return { from: p.from, to: p.to, months: p.months, pay: quotePay(v) };
};
/** 같은 매장에 청구(세금계산서)가 만드는 것 — 매장 월 이용료는 부가세 포함 금액이다 */
const bill = (starts: string, months: number) => {
  let p = starts.slice(0, 7);
  let plan = planBilling(null, p, months > 1 ? months : null);
  while ("skip" in plan) { p = addPeriod(p, 1); plan = planBilling(null, p, months > 1 ? months : null); } // 월납은 다음 청구 달이 첫 달이다
  return { from: `${plan.period}-01`, to: minTermTo(`${plan.period}-01`, plan.months), months: plan.months, pay: invoiceAmounts(quoteTotal({ fee: 30000, vat: true }), plan.months).total };
};

test("12월·1월·2월·3월 개시 3개월 선결제와 월납: 견적과 청구의 금액과 기간이 같다", () => {
  const want: [string, number, object][] = [
    ["2026-12-01", 3, { from: "2026-12-01", to: "2026-12-31", months: 1, pay: 33000 }],
    ["2027-01-01", 3, { from: "2027-03-01", to: "2027-05-31", months: 3, pay: 99000 }],
    ["2027-02-01", 3, { from: "2027-03-01", to: "2027-05-31", months: 3, pay: 99000 }],
    ["2027-03-01", 3, { from: "2027-03-01", to: "2027-05-31", months: 3, pay: 99000 }],
    ["2026-12-01", 1, { from: "2026-12-01", to: "2026-12-31", months: 1, pay: 33000 }],
    ["2027-01-01", 1, { from: "2027-03-01", to: "2027-03-31", months: 1, pay: 33000 }],
    ["2027-02-01", 1, { from: "2027-03-01", to: "2027-03-31", months: 1, pay: 33000 }],
    ["2027-03-01", 1, { from: "2027-03-01", to: "2027-03-31", months: 1, pay: 33000 }],
  ];
  for (const months of [WINTER, SUMMER_TOO]) withMonths(months, () => {
    for (const [s, n, w] of want) { assert.deepEqual(quote(s, n), w, `견적 ${s} ${n}개월`); assert.deepEqual(bill(s, n), w, `청구 ${s} ${n}개월`); }
  });
});

test("모든 개시 달과 1~12개월에서 견적 = 청구 (겨울만 · 여름까지)", () => {
  for (const months of [WINTER, SUMMER_TOO]) withMonths(months, () => {
    for (const y of [2026, 2027, 2028]) for (let m = 1; m <= 12; m++) for (let n = 1; n <= 12; n++) {
      const s = `${y}-${String(m).padStart(2, "0")}-01`;
      assert.deepEqual(quote(s, n), bill(s, n), `${s} ${n}개월, 방학 ${months}`);
    }
  });
});

test("개시일: 유료는 방학이면 개강 달로, 무료와 학기 중은 그대로", () => {
  assert.equal(quoteStart("2027-01-01", "BOOST"), "2027-03-01");
  assert.equal(quoteStart("2027-01-01", "FREE"), "2027-01-01");
  assert.equal(quoteStart("2027-04-01", "BOOST"), "2027-04-01");
  assert.equal(quoteStart("2027-08-01", "PREMIUM"), "2027-08-01");
  withMonths(SUMMER_TOO, () => assert.equal(quoteStart("2027-08-01", "PREMIUM"), "2027-09-01"));
});

test("견적서 문구의 달은 방학 값에서 나온다", () => {
  assert.equal(vacationNote(), "방학인 1·2월은 0원");
  assert.equal(resumeText("월분", "과 "), "3월분");
  withMonths(SUMMER_TOO, () => {
    assert.equal(vacationNote(), "방학인 1·2월과 7·8월은 0원");
    assert.equal(resumeText("월분", "과 "), "3월분과 9월분");
  });
});
