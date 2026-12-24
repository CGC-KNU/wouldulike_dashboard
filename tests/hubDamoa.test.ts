import { test } from "node:test";
import assert from "node:assert/strict";
import { withBadge } from "../src/app/dashboard/admin/hub/hubApi";
import { atShort, dayShort, openCount, sortNotes, splitUrls, type DamoaNote } from "../src/app/dashboard/admin/hub/damoaCalc";
import { frameDoc, heightOf, packHtml, unpackHtml } from "../src/app/dashboard/admin/hub/damoaMock";

/** 허브 「다모아」 — 메모(1218) · 목업 파일(1224) */

const note = (o: Partial<DamoaNote>): DamoaNote => ({ id: "n", sec: "check", title: "t", body: "", status: "open", decision: "", source: "", url: "", where: "", by: "human", author: "", created: "2026-12-18", updated: "2026-12-18", ...o });

test("메모 — 열린 것 먼저 · 최근에 고친 것 먼저, 근거는 올린 순서", () => {
  const notes = [note({ id: "a", status: "decided", updated: "2026-12-20" }), note({ id: "b", updated: "2026-12-18" }), note({ id: "c", updated: "2026-12-19" }),
    note({ id: "z", sec: "basis" }), note({ id: "y", sec: "basis" }), note({ id: "t", sec: "think" })];
  assert.deepEqual(sortNotes(notes, "check").map((n) => n.id), ["c", "b", "a"]);
  assert.deepEqual(sortNotes(notes, "basis").map((n) => n.id), ["z", "y"]);
  assert.equal(openCount(notes), 3);
  assert.equal(dayShort("2026-12-08"), "12/8");
  assert.equal(atShort("2026-12-18T05:30:00+00:00"), "12/18 14:30");
  assert.equal(atShort(null), "");
  assert.deepEqual(splitUrls("다모아로 (자동 · 근거 https://x.slack.com/archives/C1/p1)").map((p) => p.url), [false, true, false]);
});

test("목업 파일 — 줄였다 풀어도 그대로, 문서 끝에 높이 알림을 붙인다", async () => {
  const html = `<!DOCTYPE html><html><body><p>다모아 🍜</p><script>var a = "</body>"</script>${"가나다".repeat(40_000)}</body></html>`;
  assert.equal(await unpackHtml(await packHtml(html)), html);
  const f = frameDoc(html);
  assert.ok(f.startsWith(html.slice(0, html.lastIndexOf("</body>"))) && f.endsWith("</script></body></html>"));
  assert.deepEqual([heightOf({ type: "damoa:height", h: 2100 }), heightOf({ type: "damoa:height", h: 9e9 }), heightOf({ type: "damoa:height", h: 0 }), heightOf({ type: "x", h: 5 }), heightOf(null)], [2100, 30_000, 0, null, null]);
});

test("백엔드가 고친 배지가 있으면 그것을 쓴다(12/20)", () => {
  const [a, b, c] = withBadge([({ sl: "4만원", badge: "20%" }), ({ sl: "1+1", badge: "1+1" }), ({ sl: "30%" })] as { sl: string; badge?: string | null }[]);
  assert.deepEqual([a.sl, b.sl, c.sl], ["20%", "1+1", "30%"]);
});
