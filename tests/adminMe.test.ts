import test from "node:test";
import assert from "node:assert/strict";
import { _resetAdminMe, adminMeDenied, fetchAdminMe } from "../src/lib/adminMe";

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
