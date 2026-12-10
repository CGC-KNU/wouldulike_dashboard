import test from "node:test";
import assert from "node:assert/strict";
import { storeCampus } from "../src/lib/draft/reportCreate";

/** 리포트 스냅샷 대학가는 앱 칸이 먼저, 비면 Astro 운영 칸(1210). 둘 다 없으면 null — 빈 문자열이 아니다. */
test("앱 칸이 먼저 · 비었을 때만 Astro · 둘 다 없으면 null", () => {
  assert.equal(storeCampus({ campus: "영남대" }, { campus: "경북대" }), "영남대");
  assert.equal(storeCampus({ campus: "  " }, { campus: "경북대" }), "경북대");
  assert.equal(storeCampus({ campus: "" }, null), null);
  assert.equal(storeCampus(null, undefined), null);
  assert.equal(storeCampus({}, { campus: null }), null);
});
