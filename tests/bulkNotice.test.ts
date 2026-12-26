import test from "node:test";
import assert from "node:assert/strict";
import { bulkNoticeText, parseBulkNotice } from "../src/lib/draft/bulkNotice";

test("글 하나 — 종류 · 사람 · 매장 이름", () => {
  assert.equal(bulkNoticeText({ kind: "pay", undo: false, paid_on: "2026-12-26", stores: ["가", "나"], unsure: [] }, "담당"), ":moneybag: *입금 확인 2곳* — 2026-12-26 · 담당\n· 가\n· 나");
  assert.equal(bulkNoticeText({ kind: "kit", undo: true, stores: ["가", "나"], unsure: ["다"] }, "담당"), ":leftwards_arrow_with_hook: *포스터와 스티커 전달 취소 2곳* — 담당\n· 가\n· 나\n:warning: 도중에 끊겨 확인이 필요한 곳: 다");
});
test("이름에 든 슬랙 부르기는 글자로만 나간다", () => {
  assert.ok(bulkNoticeText({ kind: "kit", undo: false, stores: ["<!channel>\n가"], unsure: [] }, "담당").endsWith("· &lt;!channel&gt; 가"));
});
test("모양이 다르면 받지 않는다", () => {
  for (const b of [null, {}, { kind: "x", stores: ["가"] }, { kind: "pay", stores: [] }, { kind: "pay", stores: [1] }, { kind: "pay", stores: ["가"], paid_on: "어제" }]) assert.equal(parseBulkNotice(b), null);
  assert.ok(parseBulkNotice({ kind: "pay", stores: ["가"], paid_on: "2026-12-26" }));
});
