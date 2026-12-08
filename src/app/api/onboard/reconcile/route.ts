import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { proxyBody } from "@/lib/apiProxy";
import { fetchBackendJson } from "@/lib/draft/toolProxy";
import { remoteGet } from "@/lib/draft/remote";
import type { BackendRestaurant, StoreOps } from "@/lib/draft/types";
import { notifyAstro } from "@/lib/slack";
import { describe, diffStore, dropKept, foldByStore, isActionable, keepBody, KEEP_KIND, parseKeep, readLedger, type Diff, type OpsLike } from "@/lib/onboard/reconcile";

/**
 * 온보딩 결과를 매장 파이프라인에 반영한다 — **담당자 권한으로.**
 *
 *   GET   무엇이 반영되지 않았는지만 본다 (아무것도 쓰지 않는다)
 *   POST  실제로 반영한다. `rids` 를 주면 그 매장만.
 *         `{ action: "keep", rid, field, label, ours, theirs }` 면 그 칸을 「지금 값 유지」로 닫는다.
 *
 * 점주 세션으로는 astro 쓰기가 전부 403 이라 완료 라우트에서 할 수 없다 (lib/onboard/reconcile.ts 머리말).
 * 그래서 우리가 통제하는 원장(시트)을 읽어 여기서 맞춘다.
 */

/**
 * 매장 두 조각을 읽는다 — **`/api/astro/stores` 와 같은 소스**를 쓴다.
 * 운영 행(StoreOps)은 astro 앱, 플랜·제휴는 식당 목록에 있다. 화면이 보는 것과 다른 곳을 보면
 * "반영했다는데 화면은 그대로"가 된다.
 */
async function loadStores(): Promise<Map<number, { tier: string | null; is_affiliate: boolean; ops: OpsLike | null }>> {
  const [backend, remote] = await Promise.all([
    fetchBackendJson<{ restaurants?: BackendRestaurant[] }>("/api/dashboard/restaurants/", "include_inactive=1", true),
    remoteGet<{ ops: StoreOps[] }>("/api/astro/stores/ops/"),
  ]);
  const ops = new Map<number, StoreOps>();
  if (remote.handled && remote.ok) for (const o of remote.data?.ops ?? []) ops.set(o.id, o); // ops_json 은 restaurant_id 를 `id` 로 내려준다

  const m = new Map<number, { tier: string | null; is_affiliate: boolean; ops: OpsLike | null }>();
  for (const r of backend?.restaurants ?? []) {
    m.set(r.restaurant_id, { tier: r.tier ?? null, is_affiliate: Boolean(r.is_affiliate), ops: ops.get(r.restaurant_id) ?? null });
  }
  // 0929: 운영 행만 있고 매장 본체가 없는 건 **지운 매장**이다(목록은 include_inactive=1 이라 비제휴도 이미 들어 있다).
  // 전에는 이것도 반영 대상으로 넣어 일괄 반영이 "매장 본체 404" 를 냈다.
  if (!backend?.restaurants) for (const [rid, o] of ops) if (!m.has(rid)) m.set(rid, { tier: null, is_affiliate: false, ops: o });
  return m;
}

async function collect(): Promise<Diff[]> {
  const [ledger, stores, leadsRes] = await Promise.all([readLedger(), loadStores(), remoteGet<{ leads: { id: string; stage: string }[] }>("/api/astro/leads/")]);
  const leadStage = new Map<string, string>();
  if (leadsRes.handled && leadsRes.ok) for (const l of leadsRes.data?.leads ?? []) leadStage.set(String(l.id), l.stage);
  const out: Diff[] = [];
  for (const f of foldByStore(ledger)) {
    const s = stores.get(f.rid);
    if (!s) continue; // 지운 매장(테스트 등) — 반영할 곳이 없다 (0929: "매장 본체 404")
    const d = diffStore(f, s.ops ?? null, s.tier ?? null, s.is_affiliate ?? false, f.done?.lid ? leadStage.get(String(f.done.lid)) ?? null : null);
    if (d) out.push(d);
  }
  // 「지금 값 유지」로 닫은 칸은 뺀다 — 값이 다른 칸이 있는 매장만 묻는다(보통 몇 곳)
  const kept = new Set<string>();
  await Promise.all(out.filter((d) => d.conflicts.length).map(async (d) => {
    const r = await remoteGet<{ activities: { kind: string; body: string }[] }>("/api/astro/activities/", `target_type=store&target_id=${d.rid}`);
    if (r.handled && r.ok) for (const a of r.data?.activities ?? []) {
      if (a.kind !== KEEP_KIND) continue;
      const k = parseKeep(d.rid, a.body);
      if (k) kept.add(k);
    }
  }));
  return out.map((d) => dropKept(d, kept)).filter((d) => isActionable(d) || d.conflicts.length);
}

export async function GET() {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  if (!process.env.ONBOARD_GSHEET_URL) return NextResponse.json({ items: [], reason: "원장(시트)이 설정되지 않았습니다." });
  const items = await collect();
  return NextResponse.json({ items: items.map((d) => ({ ...d, actionable: isActionable(d), summary: describe(d) })) });
}

export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const b = (await req.json().catch(() => ({}))) as { rids?: number[]; action?: string; rid?: number; field?: string; label?: string; ours?: string | number; theirs?: string | number };
  const who = (await actorName()) ?? "unknown";

  // 「지금 값 유지」 — 그 칸을 닫는다. 값은 건드리지 않는다.
  if (b.action === "keep") {
    const rid = Number(b.rid);
    if (!rid || !b.field || b.ours === undefined || b.ours === null) return NextResponse.json({ detail: "rid · field · ours 가 필요합니다." }, { status: 400 });
    const c = { field: b.field, label: b.label || b.field, ours: String(b.ours), theirs: String(b.theirs ?? "") };
    const r = await proxyBody("POST", "/api/astro/activities/", { target_type: "store", target_id: String(rid), kind: KEEP_KIND, body: keepBody(c), author: who });
    if (!r.ok) return NextResponse.json({ detail: `기록하지 못했습니다 (${r.status})` }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  const only = Array.isArray(b.rids) && b.rids.length ? new Set(b.rids.map(Number)) : null;
  const items = (await collect()).filter((d) => !only || only.has(d.rid));
  const applied: { rid: number; name: string; summary: string }[] = [];
  const failed: { rid: number; name: string; detail: string }[] = [];
  /** 승인하지 않은 매장 — 말없이 빠지면 안 된다(1208). 이유와 같이 돌려준다. */
  const skipped: { rid: number; name: string; detail: string }[] = [];
  if (only) for (const rid of only) if (!items.some((d) => d.rid === rid)) skipped.push({ rid, name: `매장 #${rid}`, detail: "이미 반영됐거나 반영할 것이 없습니다" });

  for (const d of items) {
    // 충돌만 있고 쓸 것이 없는 매장 — 아무것도 안 하면서 "반영했다"고 말하면 안 된다 (0921 검토)
    if (!isActionable(d)) { skipped.push({ rid: d.rid, name: d.name, detail: `값이 다른 칸 ${d.conflicts.length}개만 남아 칸마다 골라야 합니다` }); continue; }
    const errs: string[] = [];
    // 1) 운영 행 — 비어 있던 칸만 채운다 (충돌은 건드리지 않는다)
    if (Object.keys(d.fill).length) {
      const r = await proxyBody("PATCH", `/api/astro/stores/${d.rid}/`, { ...d.fill, updated_by: `온보딩 반영 · ${who}` });
      if (!r.ok) errs.push(`운영 값 ${r.status}`);
    }
    // 2) 매장 본체 — 제휴·플랜
    if (Object.keys(d.store).length) {
      const r = await proxyBody("PATCH", `/api/dashboard/admin/restaurants/${d.rid}/`, d.store);
      if (!r.ok) errs.push(`매장 본체 ${r.status}`);
    }
    // 3) 후보 단계
    if (d.lead) {
      const r = await proxyBody("PATCH", `/api/astro/leads/${encodeURIComponent(d.lead.lid)}/`, { stage: d.lead.to });
      if (!r.ok) errs.push(`후보 단계 ${r.status}`);
    }
    if (errs.length) failed.push({ rid: d.rid, name: d.name, detail: errs.join(" · ") });
    else applied.push({ rid: d.rid, name: d.name, summary: describe(d) });
  }

  if (applied.length) {
    await notifyAstro(
      `:arrows_counterclockwise: 온보딩 결과를 매장에 반영했습니다 — ${applied.length}곳 · ${who}\n` +
      applied.map((a) => `• *${a.name}* (${a.rid}) — ${a.summary}`).join("\n") +
      (failed.length ? `\n:warning: 실패 ${failed.length}곳 — ${failed.map((f) => `${f.name}(${f.detail})`).join(", ")}` : "")
    );
  }
  return NextResponse.json({ applied, failed, skipped });
}
