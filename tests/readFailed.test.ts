import test from "node:test";
import assert from "node:assert/strict";
import { readFailed } from "../src/lib/draft/remote";

test("원본을 못 읽었으면 쓰지 않는다 — 아직 없는 것(404)과 구별", () => {
  assert.equal(readFailed({ handled: true, ok: true }), false);
  assert.equal(readFailed({ handled: false, ok: false }), false, "백엔드가 아직 없음 → 초안으로 이어 간다");
  assert.equal(readFailed({ handled: false, ok: false, reason: "backend-503" }), true);
  assert.equal(readFailed({ handled: false, ok: false, reason: "unreachable" }), true);
  assert.equal(readFailed({ handled: true, ok: false }), true, "401 · 403");
});
