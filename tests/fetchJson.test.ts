import test from "node:test";
import assert from "node:assert/strict";
import { fetchJson, rememberJson } from "../src/app/dashboard/admin/_shared/fetchJson";

/**
 * 매장 리포트는 만든 뒤 `?fresh=1` 로 다시 읽고, 그 값을 `/api/probe/insights` 의 기억으로도 둔다(1027).
 * 안 그러면 30초 안에 탭을 옮겼다 오면 만들기 전 값을 받아 「만들기」가 다시 보인다.
 */
test("rememberJson 으로 둔 값은 다시 부르지 않고 그 값을 준다 · 못 읽은 값(null)은 두지 않는다", async () => {
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => { calls++; return new Response('{"v":"old"}', { status: 200 }); }) as typeof fetch;
  try {
    rememberJson("/t/a", { v: "new" });
    assert.deepEqual(await fetchJson("/t/a"), { v: "new" });
    assert.equal(calls, 0);
    rememberJson("/t/b", null);
    assert.deepEqual(await fetchJson("/t/b"), { v: "old" });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = orig;
  }
});

/**
 * 1210 — 배지 · 할 일(background)이 먼저 줄을 서도, 화면이 부른 요청이 먼저 나간다.
 * 운영에서 매장 지표의 요청이 배지 요청 열 개 남짓 뒤에서 6~7초를 기다렸다.
 */
test("자리가 나면 보통 요청이 뒤에서 부른 요청보다 먼저 나간다 · 같은 주소를 화면이 부르면 앞으로", async () => {
  const orig = globalThis.fetch;
  const started: string[] = [];
  const open = new Map<string, () => void>();
  globalThis.fetch = ((u: string) => {
    started.push(u);
    return new Promise<Response>((res) => open.set(u, () => res(new Response("{}", { status: 200 }))));
  }) as typeof fetch;
  const finish = async (u: string) => { open.get(u)!(); await new Promise((r) => setTimeout(r, 0)); };
  try {
    const all = [
      fetchJson("/q/busy1"), fetchJson("/q/busy2"), fetchJson("/q/busy3"), // 세 자리를 채운다
      fetchJson("/q/badge1", { background: true }), fetchJson("/q/badge2", { background: true }),
      fetchJson("/q/screen"),
    ];
    await new Promise((r) => setTimeout(r, 0)); // fetch 는 자리를 받은 다음 순간에 나간다
    assert.deepEqual(started, ["/q/busy1", "/q/busy2", "/q/busy3"]);
    await finish("/q/busy1");
    assert.equal(started[3], "/q/screen", "늦게 왔어도 화면 요청이 먼저");
    // 화면이 배지와 같은 주소를 부르면 그 요청이 앞으로 — 새로 보내지 않고 같이 기다린다
    all.push(fetchJson("/q/badge2"));
    await finish("/q/busy2");
    assert.equal(started[4], "/q/badge2");
    await finish("/q/busy3");
    assert.equal(started[5], "/q/badge1");
    for (const u of ["/q/screen", "/q/badge2", "/q/badge1"]) await finish(u);
    await Promise.all(all);
    assert.equal(started.length, 6);
  } finally {
    globalThis.fetch = orig;
  }
});

test("뒤에서 부른 요청은 한 자리만 쓴다 — 나중에 붙은 화면 요청이 바로 나간다", async () => {
  const orig = globalThis.fetch;
  const started: string[] = [];
  const open = new Map<string, () => void>();
  globalThis.fetch = ((u: string) => {
    started.push(u);
    return new Promise<Response>((res) => open.set(u, () => res(new Response("{}", { status: 200 }))));
  }) as typeof fetch;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  try {
    const all = [1, 2, 3].map((i) => fetchJson(`/c/badge${i}`, { background: true }));
    await tick();
    assert.deepEqual(started, ["/c/badge1"], "배지는 하나씩");
    all.push(fetchJson("/c/overview"), fetchJson("/c/activity"));
    await tick();
    assert.deepEqual(started, ["/c/badge1", "/c/overview", "/c/activity"], "화면 요청은 기다리지 않는다");
    open.get("/c/badge1")!(); await tick();
    assert.equal(started[3], "/c/badge2");
    for (const u of ["/c/overview", "/c/activity", "/c/badge2"]) { open.get(u)!(); await tick(); }
    open.get("/c/badge3")!();
    await Promise.all(all);
    assert.equal(started.length, 5);
  } finally {
    globalThis.fetch = orig;
  }
});
