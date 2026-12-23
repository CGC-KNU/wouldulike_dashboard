import assert from "node:assert/strict";
import { test } from "node:test";
import { issueCsrf, validCsrf, sameOrigin } from "../src/lib/communication/csrf";
import { communicationMethods, communicationQueryKeys } from "../src/lib/communication/routes";
import { ownerRouteMethods } from "../src/lib/owner/routes";

test("CSRF is session-bound, signed and expires", () => {
  const now = 1760000000000, token = issueCsrf("access-a", now);
  assert.equal(validCsrf("access-a", token, now + 1), true);
  assert.equal(validCsrf("access-b", token, now + 1), false);
  assert.equal(validCsrf("access-a", token, now + 3600001), false);
  assert.equal(validCsrf("access-a", token.slice(0, -1) + "z", now + 1), false);
  assert.equal(sameOrigin(new Request("https://app.wouldulike.kr/api/x", { headers: { origin: "https://evil.test" } })), false);
  assert.equal(sameOrigin(new Request("https://app.wouldulike.kr/api/x", { headers: { origin: "https://app.wouldulike.kr" } })), true);
});
test("app route allowlist cannot reach admin or arbitrary backend routes", () => {
  const id = "2e40ebca-14bb-4c6d-a081-f45ec53e92a3";
  assert.deepEqual(ownerRouteMethods(`/api/app/owner/communication/inquiries/${id}/messages`), ["GET", "POST"]);
  assert.equal(ownerRouteMethods("/api/app/owner/communication/admin/notices"), undefined);
  assert.equal(communicationMethods(`inquiries/${id}/review`, "owner"), undefined);
  assert.equal(communicationMethods(`notices/${id}/publish`, "owner"), undefined);
  assert.deepEqual(communicationMethods(`notices/${id}/publish`, "admin"), ["POST"]);
});

test("notice groups and store catalog stay admin-only with explicit methods", () => {
  const id = "2e40ebca-14bb-4c6d-a081-f45ec53e92a3";
  for (const path of ["groups", `groups/${id}`, `groups/${id}/members`, `groups/${id}/delete-preview`, `groups/${id}/delete`, "audience-stores", "audience-summary"]) {
    assert.equal(communicationMethods(path, "owner"), undefined);
    assert.ok(communicationMethods(path, "admin"));
  }
  assert.deepEqual(communicationMethods(`groups/${id}/delete`, "admin"), ["POST"]);
  assert.ok(communicationQueryKeys("audience-stores").includes("unassigned_only"));
  assert.ok(communicationQueryKeys(`groups/${id}/delete-preview`).includes("preview_token"));
  assert.equal(communicationMethods(`groups/${id}/anything`, "admin"), undefined);
});
