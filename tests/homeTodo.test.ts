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
  assert.deepEqual(calls.sort(), ["/api/astro/bulk-notice undefined", "/api/astro/invoices/7?quiet=1 cancel", "/api/astro/invoices/7?quiet=1 unmark-paid", "/api/astro/invoices/8?quiet=1 unmark-paid"]);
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

/* ── 묶음 알림 (1226) ── */
type Call = { url: string; body: Record<string, unknown> };
const recorder = (answer: (c: Call) => Response) => {
  const calls: Call[] = [];
  return { calls, f: async (url: string, i: RequestInit) => { const c = { url, body: JSON.parse(String(i.body)) }; calls.push(c); return c.url.startsWith("/api/astro/bulk-notice") ? reply(200, { sent: true }) : answer(c); }, notices: () => calls.filter((c) => c.url.startsWith("/api/astro/bulk-notice")).map((c) => c.body) };
};
const three = [{ rid: 1, name: "가" }, { rid: 2, name: "나" }, { rid: 3, name: "다" }];

test("알림 — 한 곳이면 지금 그대로(매장 API 가 알린다), 묶음 알림은 없다", async () => {
  const r = recorder(() => reply(200, { paid: 1, invoice_id: "7" }));
  await runBulk("pay", [three[0]], { ...opts, fetcher: r.f });
  assert.deepEqual(r.calls.map((c) => c.url), ["/api/astro/invoices"]);
});

test("알림 — 여러 곳이면 매장별은 끄고 바뀐 곳만 글 하나로", async () => {
  const r = recorder((c) => (c.body.restaurant_id === 2 ? reply(409, { detail: "이미" }) : reply(200, { paid: 1, invoice_id: "7" })));
  const out = await runBulk("pay", three, { ...opts, fetcher: r.f });
  assert.ok(r.calls.filter((c) => c.url.includes("invoices")).every((c) => c.url.endsWith("?quiet=1") && !("quiet" in c.body)));
  assert.deepEqual(r.notices(), [{ kind: "pay", undo: false, paid_on: "2026-12-24", stores: ["가", "다"], unsure: [] }]);
  assert.equal(out.noticeFailed, undefined);
});

test("알림 — 되돌리기도 글 하나, 청구 취소만 실패한 곳도 빠뜨리지 않는다", async () => {
  const r = recorder((c) => (c.body.action === "cancel" ? reply(500, {}) : reply(200, {})));
  await undoBulk("pay", [{ store: three[0], invoiceId: "7", created: true }, { store: three[1], invoiceId: "8" }], { actor: "t", fetcher: r.f });
  assert.deepEqual(r.notices(), [{ kind: "pay", undo: true, stores: ["가", "나"], unsure: [] }]);
});

test("알림 — 전부 안 됐으면 글이 없고, 연결이 끊긴 곳은 확인 필요로, 못 보내면 표시한다", async () => {
  const no = recorder(() => reply(409, {}));
  await runBulk("kit", three, { ...opts, fetcher: no.f });
  assert.equal(no.notices().length, 0);
  const cut = recorder((c) => { if (c.url.includes("/2")) throw new Error("끊김"); return reply(200, {}); });
  await runBulk("kit", three, { ...opts, fetcher: cut.f });
  assert.deepEqual(cut.notices(), [{ kind: "kit", undo: false, stores: ["가", "다"], unsure: ["나"] }]);
  const bad = await runBulk("kit", three, { ...opts, fetcher: async (u) => reply(200, u.includes("bulk-notice") ? { sent: false } : {}) });
  assert.equal(bad.done.length, 3); assert.equal(bad.noticeFailed, true);
});

test("알림 — 도중에 창을 닫으면 그때까지 한 것을 알리고, 이어서 끝나도 두 번 적지 않는다", async () => {
  const g = globalThis as { window?: unknown }; const old = g.window; const win = new EventTarget(); g.window = win;
  try {
    let n = 0;
    const r = recorder(() => { if (++n === 2) win.dispatchEvent(new Event("pagehide")); return reply(200, {}); });
    await runBulk("kit", three, { ...opts, fetcher: r.f });
    const all = r.notices().flatMap((x) => [...(x.stores as string[]), ...(x.unsure as string[])]);
    assert.equal(r.notices().length, 2); assert.deepEqual(all.sort(), ["가", "나", "다"]);
  } finally { g.window = old; }
});

test("알림 — 떠나며 보낸 글의 응답만 끊기면 다시 보내지 않고, 확실히 실패했으면 다시 적는다", async () => {
  const g = globalThis as { window?: unknown }; const old = g.window;
  try {
    for (const [lost, want] of [[true, 1], [false, 2]] as const) {
      const win = new EventTarget(); g.window = win; let n = 0, notices = 0;
      await runBulk("kit", three.slice(0, 2), { ...opts, fetcher: async (u) => {
        if (u.includes("bulk-notice")) { if (++notices === 1) { if (lost) throw new Error("끊김"); return reply(200, { sent: false }); } return reply(200, { sent: true }); }
        if (++n === 2) { win.dispatchEvent(new Event("pagehide")); await new Promise((r) => setTimeout(r, 5)); }
        return reply(200, {});
      } });
      assert.equal(notices, want);
    }
  } finally { g.window = old; }
});
