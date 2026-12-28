import test from "node:test";
import assert from "node:assert/strict";
import { quotePay, quotePeriod, quoteStart } from "../src/lib/quote/quote";
import { planBilling } from "../src/lib/draft/types";

/** 견적서와 청구가 같은 방학 규칙을 쓰는지 (민열님 12/28) */
test("개시일: 유료는 방학이면 개강 달로, 무료와 학기 중은 그대로", () => {
  assert.equal(quoteStart("2027-01-01", "BOOST"), "2027-03-01");
  assert.equal(quoteStart("2027-08-01", "PREMIUM"), "2027-09-01");
  assert.equal(quoteStart("2027-01-01", "FREE"), "2027-01-01");
  assert.equal(quoteStart("2027-04-01", "BOOST"), "2027-04-01");
});

test("선결제: 방학 앞에서 자르고 방학에 시작하면 개강 달부터", () => {
  assert.deepEqual(quotePeriod({ starts_on: "2026-12-01", months: 3 }), { months: 1, from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(quotePeriod({ starts_on: "2027-01-01", months: 3 }), { months: 3, from: "2027-03-01", to: "2027-05-31" });
  assert.deepEqual(quotePeriod({ starts_on: "2027-03-01", months: 12 }), { months: 4, from: "2027-03-01", to: "2027-06-30" });
  assert.equal(quotePay({ fee: 30000, vat: true, months: 6, starts_on: "2027-03-01" }), 132000);
});

test("견적서의 개월 수와 첫 달은 언제나 청구와 같다", () => {
  for (const y of ["2026", "2027", "2028"]) for (let m = 1; m <= 12; m++) for (let n = 2; n <= 12; n++) {
    const p = `${y}-${String(m).padStart(2, "0")}`;
    const q = quotePeriod({ starts_on: `${p}-01`, months: n });
    assert.deepEqual({ period: q.from.slice(0, 7), months: q.months }, planBilling(null, p, n), `${p} ${n}개월`);
  }
});
