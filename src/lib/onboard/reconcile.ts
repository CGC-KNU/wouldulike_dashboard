import { sheetRead } from "./records";

/**
 * 온보딩 결과 → **매장 파이프라인 반영.**
 *
 * ## 왜 점주 쪽에서 못 하나
 * 백엔드 `astro/*` 는 읽기를 빼고 전부 `_is_admin` 이다 (wouldulike_backend astro/views.py).
 * 점주 JWT 에는 그 클레임이 없으므로, 완료 라우트가 아무리 PATCH 를 보내도 403 이다.
 * 거기서 쓰는 코드는 재민이 경로를 열어 줄 때까지 헛것이다.
 *
 * ## 그래서 관리자 쪽에서 맞춘다
 * 완료 기록은 우리가 통제하는 시트(`온보딩기록`)에 이미 남는다. 담당자가 세틀라이트를 열고 있을 때
 * 그 원장을 읽어 매장 운영 행과 대조하고, 비어 있는 칸을 채운다. 백엔드가 열리면 이 경로는
 * 그냥 할 일이 없어질 뿐 — 지워야 할 코드가 되지 않는다.
 *
 * ## 덮어쓰지 않는다
 * 사람이 이미 적어 둔 값은 건드리지 않는다. 다르면 **다르다고 말만 한다**(`conflicts`).
 * 온보딩이 맞고 손으로 적은 게 틀린 경우도, 그 반대도 있다 — 기계가 고를 일이 아니다.
 * 이 원칙은 매장 패널의 `Mismatch` 와 같다.
 */

/** 시트 한 줄 → 우리가 쓰는 모양. 열 순서는 records.ts 의 sheetAppend 와 1:1 이다. */
export interface LedgerRow {
  at: string; kind: string; short_id: string; rid: number; lid: string;
  name: string; campus: string; plan: string; fee: number;
  owner_name: string; biz_no: string; phone: string; phone_verified: string;
  email: string; kakao_id: string; signature: string;
  terms_version: string; terms_hash: string; checks: string; ip: string; ua: string;
  stamp_ok: string; kit_address: string; starts_on: string;
}

const COLS = ["at", "kind", "short_id", "rid", "lid", "name", "campus", "plan", "fee", "owner_name", "biz_no", "phone", "phone_verified", "email", "kakao_id", "signature", "terms_version", "terms_hash", "checks", "ip", "ua", "stamp_ok", "kit_address", "starts_on"] as const;

/** rid 를 주면 그 매장 기록만 읽는다 — 점주 토큰은 자기 매장만 읽을 수 있다(계약서 사본 화면). */
export async function readLedger(rid?: number): Promise<LedgerRow[]> {
  const [values, fromBackend] = await Promise.all([sheetRead(`A2:X10000`).catch(() => []), readBackendLedger(rid).catch(() => [])]);
  const out: LedgerRow[] = [];
  const seen = new Set<string>();
  for (const r of values) {
    const o = {} as Record<string, unknown>;
    COLS.forEach((c, i) => (o[c] = r[i] ?? ""));
    const rid = Number(o.rid);
    if (!rid || !o.at) continue;
    o.rid = rid; o.fee = Number(o.fee) || 0;
    o.starts_on = kstDate(String(o.starts_on ?? ""));
    seen.add(`${o.kind}|${o.short_id}|${o.at}`);
    out.push(o as unknown as LedgerRow);
  }
  // 시트에 없는 기록은 백엔드 사본으로 채운다 (0929). 같은 기록이 둘 다 있으면 시트 것을 쓴다.
  for (const r of fromBackend) if (!seen.has(`${r.kind}|${r.short_id}|${r.at}`)) out.push(r);
  out.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/**
 * 백엔드 활동기록(astro Activity, target_type=store) 에서 동의·완료 기록을 읽는다 (0929).
 *
 * 0929 실측: 시트 원장 쓰기가 "문서 접근 권한 없음", 드라이브가 "일일 한도 초과"로 죽어 있었다.
 * 세 사본 중 백엔드만 살아 있었는데, 현황판은 시트만 읽어서 사장님이 동의·완료를 해도 화면이 몰랐다.
 * 백엔드 사본은 records.ts persistRecord 가 ConsentRecord 전체를 JSON 으로 body 에 넣는다 —
 * 그걸 시트 한 줄과 같은 모양(LedgerRow)으로 펴서 합친다. 시트가 살아 있으면 그쪽이 우선이다.
 */
const KIND_OF: Record<string, string> = { 계약동의: "consent", 온보딩완료: "complete", 온보딩수정: "revise" };
async function readBackendLedger(rid?: number): Promise<LedgerRow[]> {
  const { remoteGet } = await import("@/lib/draft/remote");
  const r = await remoteGet<{ activities: { target_type: string; target_id: string; kind: string; body: string; created_at: string }[] }>("/api/astro/activities/", rid ? `target_type=store&target_id=${rid}` : undefined);
  if (!r.handled || !r.ok) return [];
  const out: LedgerRow[] = [];
  for (const a of r.data?.activities ?? []) {
    const kind = KIND_OF[a.kind];
    if (!kind || a.target_type !== "store") continue;
    let rec: Record<string, unknown>;
    try { rec = JSON.parse(a.body) as Record<string, unknown>; } catch { continue; }
    const rid = Number(rec.rid ?? a.target_id);
    if (!rid) continue;
    const s = (k: string) => (rec[k] == null ? "" : String(rec[k]));
    out.push({
      at: s("at") || a.created_at, kind, short_id: s("short_id"), rid, lid: s("lid"),
      name: s("name"), campus: s("campus"), plan: s("plan"), fee: Number(rec.fee) || 0,
      owner_name: s("owner_name"), biz_no: s("biz_no"), phone: s("phone"), phone_verified: rec.phone_verified ? "Y" : "N",
      email: s("email"), kakao_id: s("kakao_id"), signature: s("signature"),
      terms_version: s("terms_version"), terms_hash: s("terms_hash"), checks: typeof rec.checks === "string" ? rec.checks : JSON.stringify(rec.checks ?? {}),
      ip: s("ip"), ua: s("ua"), stamp_ok: rec.stamp_ok === undefined ? "" : rec.stamp_ok ? "Y" : "N",
      kit_address: s("kit_address"), starts_on: kstDate(s("starts_on")),
    });
  }
  return out;
}

/** 매장별로 접는다 — 마지막 consent 와 마지막 complete/revise 가 현재 상태다. */
export interface Folded { rid: number; name: string; consent: LedgerRow | null; done: LedgerRow | null }
export function foldByStore(rows: LedgerRow[]): Folded[] {
  const m = new Map<number, Folded>();
  for (const r of rows) {
    const f = m.get(r.rid) ?? { rid: r.rid, name: r.name, consent: null, done: null };
    if (r.kind === "consent") f.consent = r;
    else if (r.kind === "complete" || r.kind === "revise") f.done = r;
    f.name = r.name || f.name;
    m.set(r.rid, f);
  }
  return [...m.values()];
}

/* ── 대조 ───────────────────────────────────────────────────────── */

export interface OpsLike {
  owner_name?: string | null; owner_phone?: string | null; owner_email?: string | null; biz_no?: string | null;
  monthly_fee?: number | null; pay_cycle?: string | null;
  contract_started_on?: string | null; contract_signed_on?: string | null; billing_start_period?: string | null;
  kit_note?: string | null;
}

export interface Diff {
  rid: number; name: string;
  /** 비어 있어서 채울 값 */
  fill: Record<string, string | number>;
  /** 이미 다른 값이 있어 건드리지 않은 것 — 사람이 판단한다 */
  conflicts: { field: string; label: string; ours: string; theirs: string }[];
  /** 후보 단계를 옮겨야 하는가 */
  lead: { lid: string; to: string } | null;
  /** 매장 본체(제휴·플랜) */
  store: { tier?: string; is_affiliate?: boolean };
}

const LABEL: Record<string, string> = {
  owner_name: "대표자", owner_phone: "대표자 연락처", owner_email: "세금계산서 이메일", biz_no: "사업자등록번호",
  monthly_fee: "월 이용료", pay_cycle: "납부 방식",
  contract_started_on: "계약 시작일", contract_signed_on: "계약일", billing_start_period: "청구 시작 월",
  kit_note: "홍보물 수령",
};

const digits = (s: string) => (s ?? "").replace(/\D/g, "");

/**
 * ISO(UTC) → 한국 날짜. 그냥 `slice(0,10)` 하면 **하루 어긋난다** —
 * 밤 9시 이후 동의는 UTC 로 전날이다. 계약일은 법적 날짜라 어긋나면 안 된다. (0921 검토)
 */
function kstDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return (iso ?? "").slice(0, 10);
  return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 한 매장의 온보딩 기록과 현재 운영 행을 대조한다.
 * 비교는 **정규화해서** 한다 — 시트에는 하이픈이 들어간 문자열이, 툴에는 숫자만 있을 수 있다.
 */
/** leadStage: 이어진 후보의 지금 단계. 이미 "계약 완료"면 후보는 할 일이 아니다(0929 — 안 그러면 영원히 반영대기). */
export function diffStore(f: Folded, ops: OpsLike | null, tier: string | null, is_affiliate: boolean, leadStage?: string | null): Diff | null {
  const done = f.done;
  if (!done) return null; // 아직 완료하지 않은 매장 — 반영할 것이 없다

  const want: Record<string, string | number> = {};
  const add = (k: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== "") want[k] = v; };

  add("owner_name", done.owner_name);
  add("owner_phone", done.phone);
  add("owner_email", done.email);
  add("biz_no", done.biz_no);
  add("contract_started_on", done.starts_on);
  add("contract_signed_on", kstDate(f.consent?.at ?? done.at));
  add("kit_note", done.kit_address);
  if (done.fee > 0) { add("monthly_fee", done.fee); add("pay_cycle", "MONTHLY"); }
  if (done.fee > 0 && done.starts_on) add("billing_start_period", done.starts_on.slice(0, 7));

  const fill: Diff["fill"] = {};
  const conflicts: Diff["conflicts"] = [];
  for (const [k, v] of Object.entries(want)) {
    const cur = (ops as Record<string, unknown> | null)?.[k];
    const curStr = cur === null || cur === undefined ? "" : String(cur);
    if (!curStr) { fill[k] = v; continue; }
    const same = k === "biz_no" || k === "owner_phone"
      ? digits(curStr) === digits(String(v))
      : curStr === String(v);
    if (!same) conflicts.push({ field: k, label: LABEL[k] ?? k, ours: String(v), theirs: curStr });
  }

  // 후보 단계 — 계약을 마쳤으면 파이프라인에서도 끝난 자리에 있어야 한다
  const lead = done.lid && leadStage !== "계약 완료" ? { lid: done.lid, to: "계약 완료" } : null;

  // 매장 본체 — 제휴 켜기 + 플랜 맞추기. FREE 도 제휴 매장이다(앱에 나간다).
  const wantTier = done.plan === "BOOST" ? "BOOST" : done.plan === "PREMIUM" ? "CONTENT" : "FREE";
  const store: Diff["store"] = {};
  if (!is_affiliate) store.is_affiliate = true;
  if ((tier ?? "") !== wantTier) store.tier = wantTier;

  if (!Object.keys(fill).length && !conflicts.length && !lead && !Object.keys(store).length) return null;
  return { rid: f.rid, name: f.name, fill, conflicts, lead, store };
}

/** 사람이 읽을 한 줄 — 화면과 슬랙이 같은 문장을 쓴다. */
export function describe(d: Diff): string {
  const bits: string[] = [];
  const n = Object.keys(d.fill).length;
  if (n) bits.push(`${Object.keys(d.fill).map((k) => LABEL[k] ?? k).join(" · ")} 채움`);
  if (d.store.is_affiliate) bits.push("제휴 켜기");
  if (d.store.tier) bits.push(`플랜 ${d.store.tier}`);
  if (d.lead) bits.push("후보 → 계약 완료");
  if (d.conflicts.length) bits.push(`값이 다른 칸 ${d.conflicts.length}개(그대로 둠)`);
  return bits.join(" · ");
}

/**
 * 쓸 것이 있는가 — 빈 칸 채우기 · 매장 본체 · 후보 단계 중 하나라도.
 * 값이 다른 칸(conflicts)만 있는 매장은 **승인할 것이 없다** — 사람이 칸마다 고른다(1208: 배너는 2곳이라는데
 * 일괄 승인은 1곳만 하고 나머지 하나가 영원히 남던 버그. 충돌만 있는 매장을 세면서 POST 는 건너뛰었다).
 */
export function isActionable(d: Pick<Diff, "fill" | "store" | "lead">): boolean {
  return Boolean(Object.keys(d.fill).length || Object.keys(d.store).length || d.lead);
}

/**
 * 「지금 값 유지」 기록 — 백엔드 활동기록(astro Activity, target_type=store)에 남긴다.
 * 온보딩 원장의 백엔드 사본과 같은 자리라 표·마이그레이션이 따로 없고, 매장 활동 기록에도 그대로 보인다.
 * 열쇠는 **매장 + 칸 + 온보딩 값** — 파트너가 나중에 다른 값으로 고치면 다시 묻는다.
 * (Activity.kind 는 6자까지)
 */
export const KEEP_KIND = "온보딩값유지";

export function keepKey(rid: number, field: string, ours: string | number): string {
  return `${rid}|${field}|${String(ours)}`;
}

/** 기록 본문 — 사람이 읽는 한 줄 + 기계가 읽는 JSON 한 줄 */
export function keepBody(c: { field: string; label: string; ours: string; theirs: string }): string {
  return `지금 값 유지 — ${c.label}: 지금 「${c.theirs}」 · 온보딩 「${c.ours}」\n${JSON.stringify({ field: c.field, ours: c.ours })}`;
}

/** keepBody 를 다시 열쇠로. 첫 줄의 값에 `{` 가 있어도 되게 **마지막 줄**만 읽는다. */
export function parseKeep(rid: number, body: string): string | null {
  const last = body.slice(body.lastIndexOf("\n") + 1);
  try {
    const j = JSON.parse(last) as { field?: unknown; ours?: unknown };
    if (typeof j.field !== "string" || j.ours === undefined || j.ours === null) return null;
    return keepKey(rid, j.field, String(j.ours));
  } catch { return null; }
}

/** 이미 「지금 값 유지」로 닫은 칸을 뺀다 */
export function dropKept(d: Diff, kept: Set<string>): Diff {
  return { ...d, conflicts: d.conflicts.filter((c) => !kept.has(keepKey(d.rid, c.field, c.ours))) };
}
