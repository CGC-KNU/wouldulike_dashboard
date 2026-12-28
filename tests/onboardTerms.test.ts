import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { CHECKS, TERMS_V4, TERMS_VERSION, articles, checksOf, contractHtml, partyLines, scheduleFrom, startsOnAfter, termsHash, termsVersionOf, vacationNotice, type PartyValues } from "../src/lib/onboard/contract";
import { OWNER_GUIDE, boldParts } from "../src/lib/onboard/termsShape";
import { VACATION_RULE, isFreeMonth, type VacationRule } from "../src/lib/onboard/vacation";
import { isVacationMonth } from "../src/lib/draft/types";

const RULES: VacationRule[] = [false, true].flatMap((SUMMER_FREE) => [false, true].map((PROMISE_IN_VACATION) => ({ SUMMER_FREE, PROMISE_IN_VACATION })));
const WINTER: VacationRule = { SUMMER_FREE: false, PROMISE_IN_VACATION: false };
const SUMMER: VacationRule = { SUMMER_FREE: true, PROMISE_IN_VACATION: true };
const party = (o: Partial<PartyValues> = {}): PartyValues => ({
  name: "시험 매장", campus: "경북대", plan: "BOOST", fee: 30000, owner_name: "홍길동", biz_no: "000-00-00000", phone: "010-0000-0000", email: "",
  starts_on: "2026-12-01", signed_at: "2026-11-20 03:00:00 (UTC)", signature: "홍길동", ...o,
});
const body = (r: VacationRule) => articles(TERMS_VERSION, r).flatMap((a) => a.body).join("\n");
const art = (no: string, r: VacationRule) => articles(TERMS_VERSION, r).find((a) => a.no === no)!.body;

test("v4 로 동의한 매장의 사본은 v5 를 올리기 전과 한 글자도 다르지 않다", () => {
  const checks = Object.fromEntries(checksOf(TERMS_V4).map((c) => [c.id, "2026-11-20T03:00:00.000Z"]));
  const sha = (v: PartyValues) => createHash("sha256").update(contractHtml(v, checks, termsVersionOf(TERMS_V4))).digest("hex");
  // main ca60f0d 의 contractHtml · termsHash 로 뜬 값
  assert.equal(termsHash(TERMS_V4), "0c91864b636b9484d8d444fa34073cd816a80f708da3d9a3901ccdb2025c77aa");
  assert.equal(sha(party({ plan: "FREE", fee: 0 })), "375d50bb8abd8c9101565005111bd8983651935af993f1485b99571f286b7e57");
  assert.equal(sha(party()), "ec2000f31314ad9b466b9de57a14b43760cc2c20f51b74fcd4569275badf3276");
});

test("버전이 비었거나 더 옛 기록도 지금처럼 v4 로 그린다", () => {
  for (const v of [undefined, "", "wouldulike.partner.terms.v3", TERMS_V4]) assert.equal(termsVersionOf(v), TERMS_V4);
  assert.equal(termsVersionOf(TERMS_VERSION), TERMS_VERSION);
  assert.notEqual(termsHash(), termsHash(TERMS_V4));
});

test("약관의 방학 달은 청구 규칙과 같다 — 어긋나면 0원이라 적고 청구가 나간다", () => {
  for (let m = 1; m <= 12; m++) assert.equal(isFreeMonth(m), isVacationMonth(`2027-${String(m).padStart(2, "0")}`), `${m}월 — vacation.ts VACATION_RULE 과 draft/types.ts 를 같이 맞추세요`);
});

test("확정값(12/28): 여름도 0원, 배너와 캠페인은 방학에도 지킨다", () => {
  assert.deepEqual(VACATION_RULE, { SUMMER_FREE: true, PROMISE_IN_VACATION: true });
  assert.equal(startsOnAfter("2026-12-28", "BOOST"), "2027-03-01");
  assert.equal(startsOnAfter("2027-06-20", "BOOST"), "2027-09-01");
  assert.equal(scheduleFrom("2026-12-01").campaign_due, "2027-01-30");
  assert.match(vacationNotice("BOOST")!, /1·2월과 7·8월은 이용료가 0원이고 3월과 9월에 자동으로/);
});

test("개시일: 유료는 방학에 시작하지 않고, 무료와 v4 는 다음 달 1일 그대로", () => {
  const at = (d: string, r = WINTER) => startsOnAfter(d, "BOOST", TERMS_VERSION, r);
  assert.deepEqual(["2026-11-30", "2026-12-28", "2027-01-15", "2027-02-10", "2027-03-02"].map((d) => at(d)), ["2026-12-01", "2027-03-01", "2027-03-01", "2027-03-01", "2027-04-01"]);
  assert.equal(at("2027-06-20"), "2027-07-01");
  assert.deepEqual(["2027-06-20", "2027-07-20", "2027-08-20"].map((d) => at(d, SUMMER)), ["2027-09-01", "2027-09-01", "2027-09-01"]);
  assert.equal(startsOnAfter("2026-12-28", "FREE"), "2027-01-01");
  assert.equal(startsOnAfter("2026-12-28", "BOOST", TERMS_V4), "2027-01-01");
});

test("캠페인 기한: 방학을 빼고 세면 12/1 개시는 3/30, 세면 1/30", () => {
  assert.equal(scheduleFrom("2026-12-01", TERMS_VERSION, WINTER).campaign_due, "2027-03-30");
  assert.equal(scheduleFrom("2026-12-01", TERMS_VERSION, SUMMER).campaign_due, "2027-01-30");
  assert.equal(scheduleFrom("2026-12-01", TERMS_V4, WINTER).campaign_due, "2027-01-30");
  assert.equal(scheduleFrom("2027-03-01", TERMS_VERSION, WINTER).campaign_due, "2027-04-30");
});

test("두 값을 어떻게 두어도 문장끼리 맞는다", () => {
  for (const r of RULES) {
    const all = [body(r), ...checksOf(TERMS_VERSION, r).map((c) => c.text(scheduleFrom("2027-03-01", TERMS_VERSION, r))), vacationNotice("BOOST", TERMS_VERSION, r)].join("\n");
    assert.equal(/7월·8월|7·8월|9월 1일|9월분|9월에|8월 말일/.test(all), r.SUMMER_FREE, JSON.stringify(r));
    assert.equal(all.includes("60일과 월 1회의 계산에 넣지 아니한다"), !r.PROMISE_IN_VACATION);
    assert.equal(all.includes("횟수와 기한을 지키는 범위에서"), r.PROMISE_IN_VACATION);
    assert.equal(all.includes("방학은 빼고 세어"), !r.PROMISE_IN_VACATION);
    assert.doesNotMatch(all, /undefined|\$\{/);
  }
});

test("환급은 v4 그대로 — 선납 환급 제한과 학기 콘텐츠 조항은 아직 넣지 않는다", () => {
  const v4 = articles(TERMS_V4);
  assert.equal(art("제8조", VACATION_RULE)[3], v4.find((a) => a.no === "제8조")!.body[3]);
  assert.equal(CHECKS.find((c) => c.id === "fee_refund")!.text(scheduleFrom("2027-03-01")), checksOf(TERMS_V4).find((c) => c.id === "fee_refund")!.text(scheduleFrom("2027-03-01")));
  assert.equal(art("제3조", VACATION_RULE).length, 6);
  assert.equal(art("제4조", VACATION_RULE).length, 4);
  assert.doesNotMatch(body(VACATION_RULE), /환급하지 아니한다|콘텐츠를 게재한다/);
});

test("방학 안내 한 줄은 유료 플랜에만, 계약기간 줄은 v5 에만", () => {
  assert.equal(vacationNotice("FREE"), null);
  assert.equal(vacationNotice("BOOST", TERMS_V4), null);
  assert.match(vacationNotice("PREMIUM")!, /이용료가 0원이고/);
  const period = (v: typeof TERMS_V4 | typeof TERMS_VERSION) => partyLines(party(), v).find((l) => l.label === "계약기간")!.value;
  assert.equal(period(TERMS_V4), "기간의 정함 없음 — 해지 시까지 월 단위로 계속");
  assert.match(period(TERMS_VERSION), /이용료 0원, .* 자동 재개\(유료 플랜\)$/);
});

test("완료 기록은 동의한 판과 개시일을 따른다", async () => {
  const { agreedTerms, agreedValue } = await import("../src/lib/onboard/agreed");
  const v5 = agreedValue("nonce", TERMS_VERSION, "2027-03-01");
  // 12월에 동의하고 1월에 완료해도 개시일이 바뀌지 않는다
  assert.deepEqual(agreedTerms("nonce", v5, "BOOST", "2027-03-05"), { version: TERMS_VERSION, starts_on: "2027-03-01" });
  // v5 배포 전에 동의한 매장: 쿠키가 없다 → v4 규칙
  assert.deepEqual(agreedTerms("nonce", undefined, "BOOST", "2026-12-28"), { version: TERMS_V4, starts_on: "2027-01-01" });
  // 손댄 값은 믿지 않는다
  assert.equal(agreedTerms("nonce", v5.replace("2027-03-01", "2028-03-01"), "BOOST", "2026-12-28").version, TERMS_V4);
  assert.equal(agreedTerms("other", v5, "BOOST", "2026-12-28").version, TERMS_V4);
});

test("화면은 ** 표시만 떼고 약관 문장은 한 글자도 바꾸지 않는다", () => {
  // 표시를 손보기 전(7d25454)의 v5 본문 해시. 본문을 고칠 때만 바꾼다
  assert.equal(termsHash(TERMS_VERSION), "1afa6ce73907a9c5ba71696bd7a5e96ee4b8f92f4f85b67d2cdd4c8e897b6132");
  for (const v of [TERMS_V4, TERMS_VERSION] as const) for (const b of articles(v).flatMap((a) => a.body)) {
    const parts = boldParts(b);
    assert.equal(parts.length % 2, 1, b); // 여닫는 짝이 맞다
    assert.equal(parts.map((t, i) => (i % 2 ? `**${t}**` : t)).join(""), b);
    assert.equal(parts.join("").includes("*"), false, b);
  }
});

test("자동 계속 확인 칸은 유료 플랜의 방학이라고 밝힌다", () => {
  assert.equal(CHECKS.find((c) => c.id === "auto_continue")!.text(scheduleFrom("2027-03-01")),
    "이 계약은 종료일이 정해져 있지 않고, 해지하실 때까지 매월 자동으로 이어집니다. 유료 플랜은 방학인 1·2월과 7·8월에 이용료가 0원이고, 3월과 9월에 자동으로 다시 시작합니다. 원하지 않으시면 2월 말일이나 8월 말일까지 말씀해 주세요. 계속한다는 이유로 이용료가 오르지 않습니다.");
});

test("점주 안내문은 지금 약관 판의 것이고 파일이 있다 — 약관을 올릴 때 안내문을 빠뜨리지 않게", () => {
  assert.equal(OWNER_GUIDE.terms, TERMS_VERSION);
  assert.ok(existsSync(`public${OWNER_GUIDE.href}`));
});
