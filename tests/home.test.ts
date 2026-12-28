import test from "node:test";
import assert from "node:assert/strict";
import { billsToSend, campNow, headline, magLine, magPosts, monthUse, myTurns, notBilled, ownedBy, splitTodos, topUse, usualReach } from "../src/lib/home";
import { sampleRoad } from "../src/lib/teamroadSample";
import { dropLast, readLast, writeLast } from "../src/lib/lastValue";
import type { Blocker } from "../src/lib/draft/blockers";
import type { StoreMetric, StoreRow, TaxInvoice } from "../src/lib/draft/types";

const T = "2026-12-28"; // 월요일
const store = (id: number, owner: string | null = null, more: Partial<StoreRow> = {}) => ({ restaurant_id: id, name: `매장${id}`, tier: "BOOST", is_affiliate: true, ops: { sheet_owner: owner }, ...more }) as unknown as StoreRow;
const use = (id: number, c: number, s: number, more: Partial<StoreMetric> = {}) => ({ restaurant_id: id, name: `매장${id}`, tier: null, is_affiliate: true, revisit_this_month: 0, loyal_total: 0, coupon_redeemed_this_month: c, stamp_earned_this_month: s, ...more }) as StoreMetric;
const b = (id: string, kind: Blocker["kind"] = "money"): Blocker => ({ id, kind, rank: 1, name: id, why: "", action: { label: "", go: "" } });

test("담당 — 성을 붙여 적어도, 둘이 적혀 있어도 찾고 남의 이름에 걸리지 않는다", () => {
  for (const o of ["나라", "김나라", "다솜, 나라", "나라님", "다솜/김나라"]) assert.ok(ownedBy(o, "나라"), o);
  for (const o of ["", null, undefined, "다솜", "나라사랑", "우리나라네"]) assert.ok(!ownedBy(o, "나라"), String(o));
  assert.ok(!ownedBy("나라", ""));
});

test("매장 할 일 — 내 것과 담당 없는 것만, 후보는 빼고, 남의 것은 어디에도 넣지 않는다", () => {
  const r = splitTodos([b("bill:1"), b("kit:2", "kit"), b("pay:3"), b("due:9", "lead")], [store(1, "나라"), store(2, " "), store(3, "다솜")], "나라");
  assert.deepEqual(r.mine.map((x) => x.id), ["bill:1"]);
  assert.deepEqual(r.free.map((x) => x.id), ["kit:2"]);
});

test("내 차례 — 이번 주, 날짜 정할 일, 그 뒤 순서. 끝난 일과 남의 일은 없다", () => {
  const road = sampleRoad(T);
  road.me = { name: "성수", boss: false };
  const t = myTurns(road, T);
  assert.deepEqual(t.map((x) => [x.x.id, x.rank]), [["fab-03", 1], ["fab-02", 2]]);
  road.me.name = "민찬";
  const m = myTurns(road, T);
  assert.deepEqual([m[0].x.id, m[0].when, m[0].hot, m[0].rank], ["fab-01", "오늘까지", true, 0]);
  road.items[7].e = "2026-12-20";
  assert.equal(myTurns(road, T)[0].when, "12/20까지였습니다");
  road.me.name = "수연";
  assert.match(myTurns(road, T)[0].when, /^막힘, 1\/7까지 예상$/);
});

test("인사 한마디", () => {
  assert.equal(headline({ now: 2, ask: 1, road: true }), "이번 주에 끝낼 일이 2건입니다");
  assert.equal(headline({ now: 0, ask: 1, road: true }), "날짜를 정할 일이 1건 있습니다");
  assert.equal(headline({ now: 0, ask: 0, road: true }), "이번 주에 급한 일은 없습니다");
  assert.equal(headline({ now: 0, ask: 0, road: false }), null); // 로드맵을 못 읽었으면 없다고 말하지 않는다
});

test("이번 달 사용 — 테스트 매장과 못 읽은 매장은 빼고, 뺀 수를 알린다", () => {
  const stores = [store(1), store(2), store(3), store(4, null, { ops: { is_test: true } } as never), store(5, null, { is_affiliate: false })];
  const same = { coupon_redeemed: 1, stamp_earned: 2, voucher_redeemed: 0 };
  assert.deepEqual(monthUse([use(1, 3, 4, { prev_same: same }), use(2, 0, 1, { prev_same: same }), use(3, 0, 0, { unavailable: true }), use(4, 99, 99), use(5, 99, 99)], stores), { coupon: 3, stamp: 5, missing: 1, prev: { coupon: 2, stamp: 4 } });
  assert.equal(monthUse([use(1, 3, 4)], stores)?.prev, null);
  assert.equal(monthUse([use(1, 0, 0, { unavailable: true })], stores), undefined);
  assert.deepEqual(topUse([use(1, 1, 1), use(2, 5, 0), use(3, 0, 0), use(4, 99, 0)], stores).map((x) => [x.id, x.n]), [[2, 5], [1, 2]]);
});

test("계산서 — 이번 달을 덮는 것 중 발행 전만, 매장으로 센다", () => {
  const i = (rid: number, status: string, period = "2026-12", months = 1) => ({ id: `${rid}${status}`, restaurant_id: rid, status, period, months }) as unknown as TaxInvoice;
  assert.equal(billsToSend([i(1, "PENDING"), i(1, "APPROVED"), i(2, "ISSUED"), i(3, "CANCELED"), i(4, "FAILED", "2026-11", 2), i(5, "PENDING", "2026-11")], "2026-12"), 2);
});

test("청구 전인 곳 — 취소한 계산서는 없는 것으로, 여러 달치는 덮은 것으로, 일시납은 세지 않는다", () => {
  const i = (id: number, status: string, period = "2026-12", months = 1) => ({ restaurant_id: id, status, period, months }) as TaxInvoice;
  const lump = store(4, null, { ops: { pay_cycle: "LUMP" } as StoreRow["ops"] });
  assert.equal(notBilled([store(1), store(2), store(3), lump, store(5)], [i(1, "ISSUED"), i(2, "CANCELED"), i(3, "ISSUED", "2026-10", 3)], "2026-12"), 2);
});

test("매거진 — 주소로 도달을 잇고, 덜 찬 글을 못했다고 말하지 않는다", () => {
  const own = (n: number, age: number) => ({ posted_at: `2026-12-${String(28 - age).padStart(2, "0")}T10:00:00+09:00`, topic: `글${n}`, permalink: `https://www.instagram.com/p/A${n}/`, saved: 1, age_days: age });
  const pt = (n: number, reach: number | null, basis = "pending") => ({ permalink: `https://instagram.com/p/A${n}?x=1`, reach, saved: 7, basis });
  const posts = magPosts([own(1, 9), own(2, 4), own(3, 2), own(4, 1)], [pt(4, 100), pt(3, null), pt(2, 900)]);
  assert.deepEqual(posts.map((p) => [p.title, p.reach, p.saved]), [["글4", 100, 7], ["글3", undefined, 7], ["글2", 900, 7]]);
  assert.equal(usualReach([1, 2, 3, 4].map((n) => pt(n, 5, "timely"))), undefined);
  assert.equal(usualReach([100, 200, 300, 400, 500].map((r, n) => pt(n, r, "timely"))), 300);
  assert.equal(magLine(posts, 300), "평소 한 편의 도달은 300입니다. 「글2」가 그보다 많이 퍼졌습니다.");
  assert.match(magLine(posts, 5000)!, /쌓이는 중/);
  assert.match(magLine(posts.map((p) => ({ ...p, age: 20 })), 5000)!, /적게 퍼졌습니다/);
  assert.equal(magLine(magPosts([own(1, 3)], undefined), 300), null);
});

test("캠페인 — 지금 하는 것과 남은 날, 없으면 다음 것", () => {
  const c = (name: string, start: string, end: string, more = {}) => ({ name, start, end, concept: "", ...more });
  const r = campNow([c("가", "2026-12-01", "2027-01-01", { concept: "첫 줄\n둘째" }), c("나", "2026-12-20", "2026-12-28"), c("다", "2026-12-01", "2027-02-01", { stageOverride: "종료" }), c("라", "2026-12-01", "2027-02-01", { deleted: true })], T);
  assert.deepEqual(r.live, [{ name: "나", left: "오늘 끝", about: "12/28까지" }, { name: "가", left: "4일 남음", about: "1/1까지. 첫 줄" }]);
  assert.deepEqual(campNow([c("마", "2027-03-01", "2027-03-10"), c("바", "2027-01-05", "2027-01-10"), c("사", "", "")], T), { live: [], next: { name: "바", start: "2027-01-05" } });
});

test("지난 값 — 볼 권한이 없어진 계정의 것은 지운다", () => {
  const box = new Map<string, string>();
  const ls = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k), key: (i: number) => [...box.keys()][i] ?? null, get length() { return box.size; } };
  writeLast(ls, "u", "home", { total: 3 }, 1000);
  writeLast(ls, "u", "goals-now", { paid: 1 }, 1000);
  dropLast(ls, "u", "home");
  assert.deepEqual(readLast(ls, "u", "home", 1000), {});
  assert.equal(readLast(ls, "u", "goals-now", 1000).paid.v, 1);
});
