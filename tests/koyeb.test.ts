import test from "node:test";
import assert from "node:assert/strict";
import { koyebFetch, koyebRead, isKoyebWaking, KOYEB_TRIES } from "../src/lib/draft/koyeb";

/**
 * 잠든 Koyeb 지역의 「almost ready」 503 만 다시 보낸다(1015).
 * 1015 `/r/store` 가 로그인 확인에서 이 503 을 받아 「로그인이 필요합니다」를 띄웠다 — guard.ts 가 이 함수를 거친다.
 */

const WAKING = "<html><body>Your service is almost ready!</body></html>";

/** 정해 둔 응답을 차례로 돌려주는 가짜 fetch */
function fake(...replies: [number, string][]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const [status, body] = replies[Math.min(calls.length - 1, replies.length - 1)];
    return new Response(body, { status, headers: { "X-Test": String(calls.length) } });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test("깨우는 중 503 은 기다렸다 다시 — 깬 쪽에 닿으면 그 답을 준다", async () => {
  const f = fake([503, WAKING], [503, WAKING], [200, '{"is_admin":true}']);
  const res = await koyebFetch("https://b/api/dashboard/admin/me/", { headers: { Authorization: "Bearer t" } }, { waitMs: 0, fetchFn: f.fn });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { is_admin: true });
  assert.equal(f.calls.length, 3);
  assert.deepEqual(f.calls[2].init, { headers: { Authorization: "Bearer t" } }, "다시 보낼 때도 같은 헤더");
});

test("앱이 낸 503 은 다시 보내지 않고, 본문을 그대로 읽을 수 있게 돌려준다", async () => {
  const f = fake([503, '{"detail":"점검 중"}']);
  const res = await koyebFetch("https://b/x", undefined, { waitMs: 0, fetchFn: f.fn });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { detail: "점검 중" }, "판정하느라 읽은 본문을 잃지 않는다");
  assert.equal(res.headers.get("X-Test"), "1");
  assert.equal(f.calls.length, 1);
});

test("끝까지 잠들어 있으면 정해 둔 횟수만 — 마지막 503 을 그대로 준다", async () => {
  const f = fake([503, WAKING]);
  const res = await koyebFetch("https://b/x", undefined, { waitMs: 0, fetchFn: f.fn });
  assert.equal(res.status, 503);
  assert.equal(f.calls.length, KOYEB_TRIES);
  assert.ok(isKoyebWaking(503, await res.text()));
});

test("401·200 같은 백엔드의 답은 한 번에", async () => {
  for (const status of [200, 401, 403, 404, 500]) {
    const f = fake([status, "{}"]);
    const res = await koyebFetch("https://b/x", undefined, { waitMs: 0, fetchFn: f.fn });
    assert.equal(res.status, status);
    assert.equal(f.calls.length, 1, `${status} 는 다시 보내지 않는다`);
  }
});

test("깨우는 중 판정은 503 + 「almost ready」 둘 다", () => {
  assert.equal(isKoyebWaking(503, WAKING), true);
  assert.equal(isKoyebWaking(502, WAKING), false);
  assert.equal(isKoyebWaking(503, '{"detail":"x"}'), false);
});

test("프록시(apiProxy)는 끝내 못 깨운 503 을 Koyeb 영어 제목 대신 한국어로 알린다", async () => {
  // 1015 세틀라이트 사진 올리기: 업로드 URL 발급이 이 503 을 받아 「Your service is almost ready!」 창만 띄웠다
  const { passthrough } = await import("../src/lib/apiProxy");
  const page = "<html><head><title>Your service is almost ready!</title></head><body>Your service is almost ready!</body></html>";
  const res = await passthrough(new Response(page, { status: 503 }));
  assert.equal(res.status, 503);
  const d = await res.json();
  assert.match(d.detail, /깨어나는 중/);
  assert.doesNotMatch(d.detail, /almost ready/);

  const app = await passthrough(new Response('{"detail":"점검 중"}', { status: 503 }));
  assert.deepEqual(await app.json(), { detail: "점검 중" }, "앱이 낸 503 은 그대로");
});

test("koyebRead — 답이 없으면 끊고 새로 한 번만 더 묻는다", async () => {
  let n = 0;
  const hang = (_u: string, init?: RequestInit) => new Promise<Response>((_, no) => {
    const keep = setTimeout(() => {}, 5000);
    init!.signal!.addEventListener("abort", () => { clearTimeout(keep); no(init!.signal!.reason); });
  });
  const fn = ((u: string, i?: RequestInit) => (++n === 1 ? hang(u, i) : Promise.resolve(new Response("{}", { status: 200 })))) as unknown as typeof fetch;
  const init = { headers: { Authorization: "Bearer t" } };
  assert.equal((await koyebRead("https://b/me", init, { timeoutMs: 20, fetchFn: fn })).status, 200);
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(koyebRead("https://b/me", init, { timeoutMs: 20, fetchFn: ((u: string, i?: RequestInit) => (n++, hang(u, i))) as unknown as typeof fetch }));
  assert.equal(n, 2);
});

test("koyebRead — 머리말만 오고 본문이 멈춰도 다시 묻는다", async () => {
  let n = 0;
  const fn = (async (_u: string, i?: RequestInit) => {
    if (++n > 1) return new Response('{"a":1}', { status: 200 });
    return new Response(new ReadableStream({ start(c) { const keep = setTimeout(() => {}, 5000); i!.signal!.addEventListener("abort", () => { clearTimeout(keep); c.error(i!.signal!.reason); }); } }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await (await koyebRead("https://b/me", undefined, { timeoutMs: 20, fetchFn: fn })).json(), { a: 1 });
  assert.equal(n, 2);
});

test("koyebRead — 거부(401)는 답이다. 다시 묻지 않는다", async () => {
  const f = fake([401, "{}"]);
  assert.equal((await koyebRead("https://b/me", undefined, { waitMs: 0, fetchFn: f.fn })).status, 401);
  assert.equal(f.calls.length, 1);
});

test("koyebRead — 물을 때마다 결과를 남긴다. 토큰과 주소는 남기지 않는다", async () => {
  const trace: string[] = [];
  const f = fake([503, WAKING]);
  await koyebRead("https://b/me", { headers: { Authorization: "Bearer secret" } }, { waitMs: 0, fetchFn: f.fn, trace });
  assert.equal(trace.length, 5);
  assert.match(trace[0], /^503 \d+ms$/);
  assert.equal(trace[4], "깨우는 중");
  const t2: string[] = [];
  const hang = ((_u: string, i?: RequestInit) => new Promise((_r, no) => { const keep = setTimeout(() => {}, 5000); i!.signal!.addEventListener("abort", () => { clearTimeout(keep); no(i!.signal!.reason); }); })) as unknown as typeof fetch;
  await assert.rejects(koyebRead("https://b/me", undefined, { timeoutMs: 10, fetchFn: hang, trace: t2 }));
  assert.equal(t2.length, 2);
  assert.match(t2[0], /^TimeoutError \d+ms$/);
  assert.doesNotMatch([...trace, ...t2].join(), /secret|https/);
});
