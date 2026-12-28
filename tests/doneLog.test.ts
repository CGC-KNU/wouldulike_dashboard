import test from "node:test";
import assert from "node:assert/strict";
import { DONE_KIND, UNDO_KIND, doneNotes, doneToday, sharesStoreTodos, type DoneRow } from "../src/lib/draft/doneLog";
import { emptyStoreOps } from "../src/lib/draft/types";

const row = (target_id: string, kind: string, author: string, created_at: string): DoneRow => ({ target_type: "store", target_id, kind, author, created_at });

test("종류 이름은 백엔드 칸(여섯 자)을 넘지 않는다", () => {
  for (const k of [...Object.values(DONE_KIND), ...Object.values(UNDO_KIND)]) assert.ok(k.length <= 6, k);
});

test("오늘 끝낸 일 — 사람과 종류로 묶고, 되돌린 것은 빼고, 다시 끝낸 사람으로 적는다", () => {
  const day = "2026-12-28";
  const rows = [
    row("1", "입금확인", "서지", "2026-12-28T01:00:00Z"), row("2", "입금확인", "김서지", "2026-12-28T01:01:00Z"),
    row("3", "전달완료", "준영", "2026-12-28T02:00:00Z"), row("3", "전달취소", "수연", "2026-12-28T02:10:00Z"),
    row("4", "입금확인", "준영", "2026-12-28T03:00:00Z"), row("4", "입금취소", "준영", "2026-12-28T03:01:00Z"), row("4", "입금확인", "수연", "2026-12-28T03:02:00Z"),
    row("5", "입금확인", "수연", "2026-12-27T14:59:00Z"), // 한국 23:59, 어제
    row("1", "입금확인", "준영", "2026-12-28T01:00:01Z"), // 거의 동시에 누른 두 번째 사람
    { ...row("7", "빈칸채움", "서지", "2026-12-28T04:00:00Z"), body: "가" }, { ...row("7", "빈칸채움", "준영", "2026-12-28T04:01:00Z"), body: "나" }, { ...row("7", "빈칸채움", "준영", "2026-12-28T04:02:00Z"), body: "다" },
    row("6", "전화", "수연", "2026-12-28T03:00:00Z"),
  ];
  const want = [{ who: "서지", label: "입금 확인", n: 2 }, { who: "수연", label: "입금 확인", n: 1 }, { who: "서지", label: "빈 칸 채우기", n: 1 }, { who: "준영", label: "빈 칸 채우기", n: 1 }];
  assert.deepEqual(doneToday(rows, day), want);
  assert.deepEqual(doneToday([...rows].reverse(), day), want, "백엔드는 새 것부터 준다");
});

test("매장 값을 고친 것 — 끝난 할 일만 남기고 금액은 적지 않는다", () => {
  const e = emptyStoreOps(1);
  assert.deepEqual(doneNotes(e, { ...e, kit_delivered: true }, { kit_delivered: true }).map((n) => n.kind), ["전달완료"]);
  assert.deepEqual(doneNotes({ ...e, kit_delivered: true }, { ...e, kit_delivered: true }, { kit_delivered: true }), [], "두 사람이 눌러도 한 번");
  assert.deepEqual(doneNotes({ ...e, kit_delivered: true }, e, { kit_delivered: false }).map((n) => n.kind), ["전달취소"]);
  assert.deepEqual(doneNotes({ ...e, billing: "PAID" }, { ...e, billing: "PENDING" }, { billing: "PENDING" }).map((n) => n.kind), ["입금취소"]);
  const fee = doneNotes(e, { ...e, monthly_fee: 12345 }, { monthly_fee: 12345 });
  assert.deepEqual(fee.map((n) => n.kind), ["빈칸채움"]);
  assert.ok(!fee[0].body.includes("12345"));
  assert.deepEqual(doneNotes({ ...e, monthly_fee: 1 }, { ...e, monthly_fee: 2, memo: "가" }, { monthly_fee: 2, memo: "가" }), []);
});

test("함께 보는 사람은 세일즈팀 셋뿐", () => {
  assert.deepEqual(["서지", "준영", "수연"].map(sharesStoreTodos), [true, true, true]);
  assert.deepEqual(["민열", "아윤", "민찬", ""].map(sharesStoreTodos), [false, false, false, false]);
});
