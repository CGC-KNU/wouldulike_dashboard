import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { REOPEN_SCRIPT } from "../src/lib/reopen";

function open(store: Map<string, string>, at = 1000, broken = false, got: { name: string; responseStatus?: number }[] = []) {
  let fire: (e: unknown) => void = () => {};
  const waits: number[] = [];
  vm.runInNewContext(REOPEN_SCRIPT, {
    addEventListener: (_n: string, f: typeof fire) => { fire = f; },
    performance: { now: () => at, getEntriesByType: () => got },
    sessionStorage: { getItem: (k: string) => { if (broken) throw new Error("막힘"); return store.get(k) ?? null; }, setItem: (k: string, v: string) => store.set(k, v) },
    setTimeout: (_f: () => void, ms: number) => waits.push(ms),
    location: { reload() {} },
  });
  return { waits, fail: (src: string, tagName = "SCRIPT") => fire({ target: { tagName, src } }) };
}
const FILE = "https://x/_next/static/chunks/1.js";

test("화면 파일을 못 받으면 다시 연다 — 한 화면에 한 번, 1분에 세 번까지", () => {
  const s = new Map<string, string>();
  for (const want of [[2000], [4000], [6000], []]) { const p = open(s); p.fail(FILE); p.fail(FILE); assert.deepEqual(p.waits, want); }
});

test("쓰던 화면, 다른 파일, 저장소를 못 쓰는 곳에서는 다시 열지 않는다", () => {
  const late = open(new Map(), 15001); late.fail(FILE); assert.deepEqual(late.waits, []);
  const other = open(new Map()); other.fail("https://cdn/x.js"); other.fail(FILE, "IMG"); assert.deepEqual(other.waits, []);
  const shut = open(new Map(), 1000, true); shut.fail(FILE); assert.deepEqual(shut.waits, []);
});

test("이 글이 돌기 전에 이미 실패한 파일도 찾는다. 받은 파일과 상태를 모르는 브라우저는 그냥 둔다", () => {
  const css = FILE.replace(".js", ".css");
  for (const [name, responseStatus, want] of [[FILE, 404, [2000]], [FILE, 0, [2000]], [FILE, 200, []], [FILE, undefined, []], [css, 404, []]] as const)
    assert.deepEqual(open(new Map(), 1000, false, [{ name, responseStatus }]).waits, want, `${name} ${responseStatus}`);
});
