import test from "node:test";
import assert from "node:assert/strict";
import { _resetAdminMe, adminMeDenied, askAdminMe, fetchAdminMe } from "../src/lib/adminMe";

/** 첫 진입에 런처 · AdminHeader 가 같이 불러도 me 요청은 한 번(1210). 못 읽은 값은 기억하지 않는다. */
test("동시에 부르면 한 번만 나가고 같은 값을 받는다 · 잠깐 기억한다", async () => {
  _resetAdminMe();
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => { calls++; return new Response('{"username":"a"}', { status: 200 }); }) as typeof fetch;
  try {
    const [a, b] = await Promise.all([fetchAdminMe(), fetchAdminMe()]);
    assert.deepEqual(a, { username: "a" });
    assert.equal(a, b);
    assert.equal(calls, 1);
    await fetchAdminMe();
    assert.equal(calls, 1, "방금 읽은 값은 다시 부르지 않는다");
  } finally {
    globalThis.fetch = orig;
    _resetAdminMe();
  }
});

test("못 읽으면(401 · 네트워크) null 이고 다음 호출이 다시 시도한다", async () => {
  _resetAdminMe();
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => {
    calls++;
    if (calls === 1) return new Response('{"detail":"no"}', { status: 401 });
    if (calls === 2) throw new Error("offline");
    return new Response('{"username":"b"}', { status: 200 });
  }) as typeof fetch;
  try {
    assert.equal(await fetchAdminMe(), null);
    assert.equal(adminMeDenied(), true, "거부는 거부로");
    assert.equal(await fetchAdminMe(), null);
    assert.equal(adminMeDenied(), false, "연결 문제를 거부로 읽지 않는다");
    assert.deepEqual(await fetchAdminMe(), { username: "b" });
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = orig;
    _resetAdminMe();
  }
});

test("요청 제한(429)과 시간 초과(408)는 거부가 아니다", async () => {
  const orig = globalThis.fetch;
  try {
    for (const [status, want] of [[403, true], [429, false], [408, false], [502, false]] as const) {
      _resetAdminMe();
      globalThis.fetch = (async () => new Response("{}", { status })) as typeof fetch;
      assert.equal(await fetchAdminMe(), null);
      assert.equal(adminMeDenied(), want, String(status));
    }
  } finally {
    globalThis.fetch = orig;
    _resetAdminMe();
  }
});

test("못 읽으면 저절로 다시 묻고, 읽히면 멈춘다 · 거부는 다시 묻지 않는다 · 정한 만큼만 묻는다", async () => {
  const orig = globalThis.fetch;
  const run = (replies: number[], waits: number[]) => new Promise<{ calls: number; downs: boolean[]; got?: unknown }>((done) => {
    _resetAdminMe();
    let calls = 0;
    const downs: boolean[] = [];
    globalThis.fetch = (async () => { const s = replies[Math.min(calls++, replies.length - 1)]; return new Response('{"username":"c"}', { status: s }); }) as typeof fetch;
    askAdminMe((got) => setTimeout(() => done({ calls, downs, got }), 20), (again) => { downs.push(again); if (!again) setTimeout(() => done({ calls, downs }), 20); }, waits);
  });
  try {
    assert.deepEqual(await run([502, 502, 200], [1, 1, 1]), { calls: 3, downs: [true, true], got: { username: "c" } });
    assert.deepEqual(await run([502, 401], [1, 1]), { calls: 2, downs: [true], got: null });
    assert.deepEqual(await run([502], [1, 1]), { calls: 3, downs: [true, true, false] });
  } finally {
    globalThis.fetch = orig;
    _resetAdminMe();
  }
});

test("화면이 닫히면 더 묻지 않는다", async () => {
  _resetAdminMe();
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("{}", { status: 502 }); }) as typeof fetch;
  try {
    const stop = askAdminMe(() => assert.fail("받을 것이 없다"), () => setTimeout(() => stop(), 0), [15]);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = orig;
    _resetAdminMe();
  }
});
