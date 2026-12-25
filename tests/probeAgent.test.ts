import { test } from "node:test";
import assert from "node:assert/strict";
import { canUseProbeAgent } from "../src/lib/probe/access";
import { agentId, approvalLine, canCancel, httpsUrl, isOpenApproval, jobLines, kst, payloadFields, readAgentDoc, runnerLine, type AgentApproval, type AgentJob, type AgentRunner } from "../src/lib/probe/agent";
import { PROBE_GROUPS, probeGroups } from "../src/app/dashboard/admin/probe/nav";

/* 자료는 모두 지어낸 값이다 */
const HOST = "satellite.example";
const HASH = "a".repeat(64);
const runner = (over: Partial<AgentRunner>): AgentRunner => ({ status: "ok", last_seen_at: null, limited_until: null, running_job: null, runs_today: 0, app_version: "0", ...over });

/** 라우트가 부르는 cookies() 와 백엔드를 가짜로 바꾸고 부른다. 백엔드로 간 요청을 돌려준다 */
async function call(route: () => Promise<{ POST: (req: Request, ctx: never) => Promise<Response> }>, body: unknown, opt: { headers?: Record<string, string>; params?: Record<string, string>; reply?: { status: number; body: unknown } } = {}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const h = require("next/headers") as { cookies: unknown };
  h.cookies = async () => ({ get: () => ({ value: "보기토큰" }) });
  const sent: { url: string; body: unknown }[] = [];
  const old = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(opt.reply?.body ?? { ok: true }), { status: opt.reply?.status ?? 200 });
  }) as typeof fetch;
  try {
    const { POST } = await route();
    const req = new Request(`https://${HOST}/x`, { method: "POST", headers: { host: HOST, "Content-Type": "application/json", ...opt.headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
    const res = await POST(req, { params: Promise.resolve(opt.params ?? {}) } as never);
    return { status: res.status, json: await res.json(), sent };
  } finally { globalThis.fetch = old; }
}
const jobs = () => import("../src/app/api/probe/agent/jobs/route");
const cancel = () => import("../src/app/api/probe/agent/jobs/[n]/cancel/route");
const decide = () => import("../src/app/api/probe/agent/approvals/[a]/decide/route");
const pause = () => import("../src/app/api/probe/agent/pause/route");
const path = (u: string) => u.slice(u.indexOf("/api/"));

test("정한 한 사람만 쓴다 — 최고 관리자라도 아이디가 다르면 안 된다", () => {
  assert.equal(canUseProbeAgent("minchan"), true);
  assert.equal(canUseProbeAgent(" Minchan "), true);
  for (const u of ["admin", "minchan2", "", null, undefined]) assert.equal(canUseProbeAgent(u), false);
});

test("메뉴 — 홈 묶음 두 번째이고, 권한이 없으면 묶음에서 빠진다", () => {
  assert.deepEqual(PROBE_GROUPS[0].items.map((i) => i.tab), ["probe-home", "probe-agent", "probe-quality"]);
  assert.deepEqual(probeGroups(new Set(["probe-home", "probe-quality"]))[0].items.map((i) => i.tab), ["probe-home", "probe-quality"]);
});

test("다른 Origin 의 POST 는 네 라우트 모두 403 이고 백엔드로 가지 않는다", async () => {
  for (const [route, params] of [[jobs, {}], [cancel, { n: "1" }], [decide, { a: "1" }], [pause, {}]] as const) {
    for (const origin of ["https://evil.example", `https://${HOST}.evil.example`, `https://${HOST}:8443`, "null"]) {
      const r = await call(route as typeof jobs, {}, { headers: { Origin: origin }, params });
      assert.equal(r.status, 403, origin);
      assert.equal(r.json.error, "bad_origin");
      assert.equal(r.sent.length, 0);
    }
  }
});

test("JSON 이 아니거나 깨진 본문은 400 이고 백엔드로 가지 않는다", async () => {
  for (const [body, type] of [["{}", "text/plain"], ["{}", "application/x-www-form-urlencoded"], ["{", "application/json"], ["null", "application/json"], ["[]", "application/json"]]) {
    const r = await call(pause, body, { headers: { "Content-Type": type } });
    assert.equal(r.status, 400, `${type} ${body}`);
    assert.equal(r.json.error, "bad_request");
    assert.equal(r.sent.length, 0);
  }
});

test("같은 Origin 이거나 Origin 이 없으면 정한 칸만 골라 넘긴다", async () => {
  const body = { client_key: "k", kind: "code", repo: "backend", ask: "보기 일", source: "auto", title: "몰래" };
  for (const headers of [{ Origin: `https://${HOST}` }, {}] as Record<string, string>[]) {
    const r = await call(jobs, body, { headers, reply: { status: 201, body: { duplicate: false } } });
    assert.equal(r.status, 201);
    assert.equal(path(r.sent[0].url), "/api/probe/agent/jobs/");
    assert.deepEqual(r.sent[0].body, { client_key: "k", kind: "code", repo: "backend", ask: "보기 일" });
  }
  const p = await call(pause, { paused: true, x: 1 });
  assert.equal(path(p.sent[0].url), "/api/probe/agent/pause/");
  assert.deepEqual(p.sent[0].body, { paused: true });
  const c = await call(cancel, { x: 1 }, { params: { n: "12" } });
  assert.equal(path(c.sent[0].url), "/api/probe/agent/jobs/12/cancel/");
  assert.deepEqual(c.sent[0].body, {});
});

test("승인은 결정과 그 해시를 넘기고, 백엔드의 409 · 410 까닭을 그대로 돌려준다", async () => {
  const ok = await call(decide, { decision: "approve", payload_hash: HASH, payload_json: "{}" }, { params: { a: "7" } });
  assert.equal(path(ok.sent[0].url), "/api/probe/agent/approvals/7/decide/");
  assert.deepEqual(ok.sent[0].body, { decision: "approve", payload_hash: HASH });
  for (const [status, error] of [[409, "hash_mismatch"], [410, "expired"]] as const) {
    const r = await call(decide, { decision: "approve", payload_hash: HASH }, { params: { a: "7" }, reply: { status, body: { error, detail: "까닭" } } });
    assert.equal(r.status, status);
    assert.deepEqual(r.json, { error, detail: "까닭" });
  }
});

test("번호는 숫자 9자리까지만 — 아니면 404 이고 백엔드로 가지 않는다", async () => {
  assert.equal(agentId("123456789"), "123456789");
  for (const v of ["", "1234567890", "1/2", "../1", "1a", "-1", "1\n"]) {
    assert.equal(agentId(v), null, JSON.stringify(v));
    const r = await call(cancel, {}, { params: { n: v } });
    assert.equal(r.status, 404);
    assert.equal(r.sent.length, 0);
  }
});

test("승인 카드 — payload 의 모든 칸, 모르는 칸도 빼지 않는다", () => {
  const p = { repo: "backend", pr: 1, head_sha: "b".repeat(40), base: "main", title: "보기 제목", url: "https://example.com/1", files: 0, additions: 2, deletions: 3, extra: { a: null } };
  const f = payloadFields("merge_pr", JSON.stringify(p))!;
  assert.deepEqual(new Set(f.map((x) => x.key)), new Set(Object.keys(p)));
  assert.equal(f.find((x) => x.key === "head_sha")!.value, "b".repeat(40));
  assert.equal(f.find((x) => x.key === "files")!.value, "0");
  assert.equal(f.find((x) => x.key === "extra")!.value, '{"a":null}');
});

test("승인 카드 — 보낼 글은 줄바꿈까지 전체, 채널은 이름과 ID 둘 다", () => {
  const text = `첫 줄\n\n<b>둘째</b> ${"가".repeat(2400)}\n끝`;
  const f = payloadFields("slack_message", JSON.stringify({ channel: "C0EXAMPLE", channel_name: "보기-채널", thread_ts: null, text }))!;
  assert.equal(f.find((x) => x.key === "text")!.value, text);
  assert.equal(f.find((x) => x.key === "channel")!.value, "C0EXAMPLE");
  assert.equal(f.find((x) => x.key === "channel_name")!.value, "보기-채널");
  assert.equal(f.find((x) => x.key === "thread_ts")!.value, "없음 · 채널에 새 글로");
});

test("풀지 못한 payload 는 null — 화면이 승인을 막는다", () => {
  for (const j of ["", "{", "null", "[]", '"글"']) assert.equal(payloadFields("merge_pr", j), null);
  assert.equal(payloadFields("constructor", '{"a":1}')![0].label, "a");
});

test("꺼짐과 못 읽음은 다르다 — 모양이 다른 응답을 빈 목록으로 보지 않는다", () => {
  assert.deepEqual(readAgentDoc({ enabled: false }), { enabled: false });
  for (const v of [null, {}, "x", { enabled: true }, { enabled: true, runner: runner({}), jobs: [] }]) assert.equal(readAgentDoc(v), null);
  const d = readAgentDoc({ enabled: true, paused: false, runner: runner({}), jobs: [], approvals: [], brief: null });
  assert.equal(d?.enabled, true);
});

test("맥 상태 글 — 상태마다 다르고, 진행 글은 도는 일에서 읽는다", () => {
  const now = Date.parse("2026-01-02T00:00:00Z");
  const list = [{ n: 12, progress: "자료 읽는 중" }] as AgentJob[];
  assert.equal(runnerLine(runner({ status: "running", running_job: 12 }), list, now).text, "#12 하는 중 · 자료 읽는 중");
  assert.equal(runnerLine(runner({ status: "running", running_job: 13 }), list, now).text, "#13 하는 중");
  assert.equal(runnerLine(runner({ status: "limited", limited_until: "2026-01-02T03:30:00Z" }), [], now).text, "Claude 한도 · 12:30 뒤 이어서");
  assert.equal(runnerLine(runner({ status: "asleep" }), [], now).text, "맥이 쉬는 중 · 깨어나면 이어서 해요");
  assert.equal(runnerLine(runner({ status: "새상태" }), [], now).text, "맥 상태를 알 수 없어요");
  const all = ["ok", "asleep", "limited", "login_needed", "overage_stop", "daily_cap", "never"].map((status) => runnerLine(runner({ status }), [], now).text);
  assert.equal(new Set(all).size, all.length);
});

test("시각은 한국 시각으로 — 오늘이면 시각만", () => {
  const now = Date.parse("2026-01-02T00:00:00Z");
  assert.equal(kst("2026-01-01T15:00:00Z", now), "00:00");
  assert.equal(kst("2026-01-01T14:59:00Z", now), "1/1 23:59");
  assert.equal(kst(null, now), "");
  assert.equal(kst("x", now), "");
});

test("취소는 백엔드가 받는 상태에서만", () => {
  for (const state of ["queued", "waiting_limit", "running"] as const) assert.equal(canCancel({ state, cancel_requested: false }), true);
  for (const state of ["awaiting_approval", "done", "blocked", "failed", "canceled"] as const) assert.equal(canCancel({ state, cancel_requested: false }), false);
  assert.equal(canCancel({ state: "running", cancel_requested: true }), false);
});

test("한 일 — 결과가 있어도 막힌 까닭을 빼지 않는다", () => {
  const now = Date.parse("2026-01-01T03:00:00Z");
  const lines = (over: Partial<AgentJob>) => jobLines({ state: "done", result: null, error: null, not_before: null, progress: "", ...over } as AgentJob, now);
  const result = { summary: "보기 결과", detail: "", links: [] };
  const error = { code: "approval_expired", message: "보기 만료 까닭" };
  assert.deepEqual(lines({ state: "blocked", result, error }), { line: "보기 결과", reason: "보기 만료 까닭" });
  assert.deepEqual(lines({ state: "blocked", error }), { line: "보기 만료 까닭", reason: "" });
  assert.deepEqual(lines({ result }), { line: "보기 결과", reason: "" });
  assert.deepEqual(lines({ state: "waiting_limit", not_before: "2026-01-01T04:00:00Z" }), { line: "13:00 뒤 이어서 해요", reason: "" });
  assert.deepEqual(lines({ state: "running", progress: "읽는 중" }), { line: "읽는 중", reason: "" });
  assert.deepEqual(lines({ state: "queued", progress: "읽는 중" }), { line: "", reason: "" });
});

test("승인 상태와 결과 글", () => {
  assert.deepEqual((["pending", "approved", "executing", "executed", "failed", "unknown", "declined", "expired"] as const).filter((state) => isOpenApproval({ state })), ["pending", "approved", "executing"]);
  const a = (over: Partial<AgentApproval>) => approvalLine({ type: "slack_message", state: "pending", result: null, ...over } as AgentApproval);
  assert.equal(a({ state: "executed" }), "보냈어요");
  assert.equal(a({ state: "executed", type: "merge_pr" }), "머지했어요");
  assert.equal(a({ state: "failed", result: { code: "x", message: "채널에 없어요", url: null } }), "하지 못했어요 — 채널에 없어요");
  assert.equal(a({ state: "unknown" }), "갔는지 확인해 주세요");
});

test("링크는 https 만", () => {
  assert.equal(httpsUrl("https://example.com/a"), "https://example.com/a");
  for (const u of ["http://example.com", "javascript:alert(1)", "data:text/html,x", "//example.com", "https://a@evil.example", "", null, 1]) assert.equal(httpsUrl(u), null);
});
