import { test } from "node:test";
import assert from "node:assert/strict";
import { diffStore, dropKept, isActionable, keepBody, keepKey, parseKeep, type Folded, type LedgerRow } from "../src/lib/onboard/reconcile";

/** 1208: 값이 다른 칸만 남은 매장은 승인 대상이 아니다 — 배너 수와 일괄 승인 수가 어긋나던 버그 */

const row = (o: Partial<LedgerRow>): LedgerRow => ({
  at: "2026-12-01T03:00:00Z", kind: "complete", short_id: "x", rid: 7, lid: "", name: "가게", campus: "경북대", plan: "FREE", fee: 0,
  owner_name: "김파트너", biz_no: "", phone: "", phone_verified: "N", email: "", kakao_id: "", signature: "",
  terms_version: "", terms_hash: "", checks: "", ip: "", ua: "", stamp_ok: "", kit_address: "", starts_on: "", ...o,
});
const folded = (o: Partial<LedgerRow>): Folded => ({ rid: 7, name: "가게", consent: null, done: row(o) });

test("충돌만 있으면 actionable 이 아니다", () => {
  const d = diffStore(folded({}), { owner_name: "이대표", contract_signed_on: "2026-12-01" }, "FREE", true)!;
  assert.ok(d, "충돌이 있으면 항목은 남는다");
  assert.equal(d.conflicts.length, 1);
  assert.equal(isActionable(d), false);
});

test("빈 칸이 있으면 actionable", () => {
  const d = diffStore(folded({}), { contract_signed_on: "2026-12-01" }, "FREE", true)!;
  assert.equal(isActionable(d), true);
});

test("지금 값 유지 — 같은 온보딩 값이면 다시 묻지 않고, 값이 바뀌면 다시 묻는다", () => {
  const d = diffStore(folded({}), { owner_name: "이대표", contract_signed_on: "2026-12-01" }, "FREE", true)!;
  const c = d.conflicts[0];
  const k = parseKeep(7, keepBody(c));
  assert.equal(k, keepKey(7, "owner_name", "김파트너"));
  assert.equal(dropKept(d, new Set([k!])).conflicts.length, 0);

  const d2 = diffStore(folded({ owner_name: "김새이름" }), { owner_name: "이대표", contract_signed_on: "2026-12-01" }, "FREE", true)!;
  assert.equal(dropKept(d2, new Set([k!])).conflicts.length, 1);
});

test("본문 첫 줄에 괄호가 있어도 마지막 줄 JSON 만 읽는다", () => {
  const body = keepBody({ field: "kit_note", label: "홍보물 수령", ours: "{매장}", theirs: "대구 {1층}" });
  assert.equal(parseKeep(3, body), keepKey(3, "kit_note", "{매장}"));
  assert.equal(parseKeep(3, "그냥 메모"), null);
});
