import assert from "node:assert/strict";
import { test } from "node:test";
import { activityText } from "../src/lib/draft/activityText";

test("온보딩 원본 JSON 은 사람 말로 바꾸고 개인정보를 내보내지 않는다", () => {
  const body = JSON.stringify({ kind: "complete", name: "가게", plan: "FREE", phone: "01000000000", ip: "192.0.2.1", owner_name: "홍길동" });
  const out = activityText({ kind: "온보딩완료", body });
  assert.equal(out, "가게 · 파트너가 등록을 마쳤습니다 · 무료");
  assert.doesNotMatch(out, /0100|192\.0|홍길동/);
});
test("링크 발급은 이름이 없어도 읽힌다", () => {
  assert.equal(activityText({ kind: "링크발급", body: '{"short_id":"1-a","plan":"PREMIUM","fee":0}' }), "온보딩 링크를 냈습니다 · Premium");
});
test("모르는 종류의 JSON 도 원문을 보이지 않고, 잘린 온보딩 기록도 가린다", () => {
  assert.equal(activityText({ kind: "기타", body: '{"phone":"010"}' }), "시스템 기록");
  assert.equal(activityText({ kind: "계약동의", body: '{"phone":"010' }), "파트너가 계약에 동의했습니다");
});
test("사람이 쓴 메모는 그대로", () => {
  assert.equal(activityText({ kind: "메모", body: "9월 말 재확인" }), "9월 말 재확인");
  assert.equal(activityText({ kind: "메모", body: "{급함} 전화 주세요" }), "{급함} 전화 주세요");
});
test("값 유지 기록은 사람이 읽는 줄만 남긴다", () => {
  assert.equal(activityText({ kind: "온보딩값유지", body: '지금 값 유지 — 연락처: 지금 「가」 · 온보딩 「나」\n{"field":"x","ours":"나"}' }), "지금 값 유지 — 연락처: 지금 「가」 · 온보딩 「나」");
});
