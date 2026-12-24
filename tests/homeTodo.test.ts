import test from "node:test";
import assert from "node:assert/strict";
import { groupTodos, runBulk, undoBulk } from "../src/lib/draft/homeTodo";
import type { Blocker } from "../src/lib/draft/blockers";

const b = (id: string, kind: Blocker["kind"], rank = 1): Blocker => ({ id, kind, rank, name: `매장${id.split(":")[1]}`, why: "", action: { label: "", go: "" }, note: "경북대" });
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const opts = { period: "2026-12", paidOn: "2026-12-24", actor: "테스트" };

test("묶기 — 바로 찍을 수 있는 입금만 입금으로, 빈 값은 그 밖으로, 후보는 빼기", () => {
  const g = groupTodos([b("fee:1", "money", 0), b("start:2", "money", 0), b("bill:3", "money"), b("pay:4", "money", 2), b("noreply:4", "money", 2), b("kit:3", "kit", 5), b("due:9", "lead", 2)]);
  assert.deepEqual(g.pay.map((s) => s.rid), [3, 4]);
  assert.deepEqual(g.kit.map((s) => s.rid), [3]);
  assert.deepEqual(g.other.map((x) => x.id), ["fee:1", "start:2", "noreply:4"]);
});

test("입금 한 번에 — 한 곳이 실패해도 나머지는 가고, 이유를 매장별로 돌려준다", async () => {
  const bodies: Record<string, unknown>[] = [];
  const r = await runBulk("pay", [{ rid: 1, name: "가" }, { rid: 2, name: "나" }, { rid: 3, name: "다" }], { ...opts, fetcher: async (_u, i) => {
    const x = JSON.parse(String(i.body)); bodies.push(x);
    if (x.restaurant_id === 2) return reply(409, { detail: "이미 입금 확인된 건입니다." });
    if (x.restaurant_id === 3) return reply(200, { ok: true, created: 0, paid: 0, skipped: ["다 (일시납)"] });
    return reply(200, { ok: true, created: 1, paid: 1, invoice_id: "77" });
  } });
  assert.deepEqual(r.done, [{ store: { rid: 1, name: "가" }, invoiceId: "77", created: true }]);
  assert.deepEqual(r.failed.map((x) => x.why).sort(), ["다 (일시납)", "이미 입금 확인된 건입니다."]);
  assert.deepEqual(bodies.find((x) => x.restaurant_id === 1), { period: "2026-12", requested_by: "테스트", restaurant_id: 1, paid_on: "2026-12-24" });
});

test("되돌리기 — 있던 청구는 입금만, 새로 만든 청구는 취소까지", async () => {
  const calls: string[] = [];
  const f = async (u: string, i: RequestInit) => { calls.push(`${u} ${JSON.parse(String(i.body)).action}`); return reply(200, {}); };
  const r = await undoBulk("pay", [{ store: { rid: 1, name: "가" }, invoiceId: "7", created: true }, { store: { rid: 2, name: "나" }, invoiceId: "8", created: false }], { actor: "테스트", fetcher: f });
  assert.equal(r.done.length, 2);
  assert.deepEqual(calls.sort(), ["/api/astro/invoices/7 cancel", "/api/astro/invoices/7 unmark-paid", "/api/astro/invoices/8 unmark-paid"]);
});

test("되돌리기 — 입금을 못 되돌리면 청구를 취소하지 않는다", async () => {
  const calls: string[] = [];
  const r = await undoBulk("pay", [{ store: { rid: 1, name: "가" }, invoiceId: "7", created: true }], { actor: "테스트", fetcher: async (_u, i) => { calls.push(JSON.parse(String(i.body)).action); return reply(500, { detail: "오류" }); } });
  assert.deepEqual(calls, ["unmark-paid"]);
  assert.equal(r.failed[0].why, "오류");
});

test("전달 — 매장 저장 API 를 쓰고 되돌리면 false", async () => {
  const seen: unknown[] = [];
  const f = async (u: string, i: RequestInit) => { seen.push([i.method, u, JSON.parse(String(i.body)).kit_delivered]); return reply(200, { ops: {} }); };
  const r = await runBulk("kit", [{ rid: 5, name: "마" }], { ...opts, fetcher: f });
  await undoBulk("kit", r.done, { actor: "테스트", fetcher: f });
  assert.deepEqual(seen, [["PATCH", "/api/astro/stores/5", true], ["PATCH", "/api/astro/stores/5", false]]);
});

test("동시에 둘까지만 보낸다", async () => {
  let now = 0, max = 0;
  await runBulk("kit", Array.from({ length: 7 }, (_, i) => ({ rid: i, name: String(i) })), { ...opts, fetcher: async () => { max = Math.max(max, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return reply(200, {}); } });
  assert.equal(max, 2);
});
