import test from "node:test";
import assert from "node:assert/strict";
import { dropOthers, lastLabel, mergeLast, readLast, writeLast } from "../src/lib/lastValue";

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const DAY = 86_400_000;

test("새 값이 이기고, 모르는 칸만 지난 값으로 채운다 — 0 은 아는 값이다", () => {
  const s = mem();
  writeLast(s, "a", "x", { wau: 32, rate: 5 }, 1000);
  const r = mergeLast<{ wau?: number; rate?: number; etc?: number }>({ wau: 0, rate: undefined, etc: undefined }, readLast(s, "a", "x", 2000));
  assert.deepEqual(r.value, { wau: 0, rate: 5, etc: undefined });
  assert.deepEqual([...r.stale], ["rate"]);
  assert.equal(r.at, 1000);
});

test("못 읽은 칸의 시각은 다른 칸을 새로 적어도 그대로다", () => {
  const s = mem();
  writeLast(s, "a", "x", { p: 1, q: 1 }, 1000);
  writeLast(s, "a", "x", { p: 2, q: undefined }, 5000);
  const c = readLast(s, "a", "x", 6000);
  assert.equal(c.p.at, 5000); assert.equal(c.q.at, 1000);
});

test("달이 바뀌면 이번 달 값을, 14일이 지나면 모든 값을 버린다", () => {
  const s = mem();
  writeLast(s, "a", "m", { n: 3 }, 0, "2026-12");
  assert.equal(readLast(s, "a", "m", 1, "2026-12").n.v, 3);
  assert.deepEqual(readLast(s, "a", "m", 1, "2027-01"), {});
  assert.deepEqual(readLast(s, "a", "m", 15 * DAY, "2026-12"), {});
});

test("다른 사람 것은 읽지 않고 지운다", () => {
  const s = mem();
  writeLast(s, "a", "x", { n: 1 }, 0); writeLast(s, "ab", "x", { n: 2 }, 0); s.setItem("sat-theme", "dark");
  assert.deepEqual(readLast(s, "b", "x", 1), {});
  dropOthers(s, "a");
  assert.equal(readLast(s, "a", "x", 1).n.v, 1);
  assert.deepEqual(readLast(s, "ab", "x", 1), {});
  assert.equal(s.getItem("sat-theme"), "dark");
});

test("깨진 값이 있어도 멈추지 않는다", () => {
  const s = mem(); s.setItem("sat-last:v1:a:x", "{깨짐");
  assert.deepEqual(readLast(s, "a", "x", 1), {});
});

test("언제 값인지 말한다", () => {
  const now = new Date(2026, 11, 24, 15, 0).getTime();
  assert.equal(lastLabel(new Date(2026, 11, 24, 9, 5).getTime(), now), "오늘 09:05 값");
  assert.equal(lastLabel(new Date(2026, 11, 23, 23, 0).getTime(), now), "어제 값");
  assert.equal(lastLabel(new Date(2026, 11, 20, 9, 0).getTime(), now), "12/20 값");
});
