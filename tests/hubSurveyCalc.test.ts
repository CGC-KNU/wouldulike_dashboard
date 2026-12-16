import { test } from "node:test";
import assert from "node:assert/strict";
import { atText, byCount, cellText, dayText, dropPoints, ladderCumulative, ladderMedian, minutesText, pct, pctText } from "../src/app/dashboard/admin/hub/surveyCalc";

/** 허브 「설문 통계」(1215) — 화면이 쓰는 셈. 수는 지어낸 것이다 */

test("백분율 — 분모가 0 이면 비워 둔다", () => {
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(0, 0), null);
  assert.equal(pctText(9, 10), "90%");
  assert.equal(pctText(0, 0), "-");
});

test("가린 칸(1~2명)은 「3명 미만」 — 0 과 다르게 적고, 보이는 칸 뒤에 놓는다", () => {
  assert.equal(cellText(null), "3명 미만");
  assert.equal(cellText(0), "0명");
  assert.equal(cellText(12), "12명");
  assert.deepEqual(byCount([{ n: null }, { n: 0 }, { n: 7 }, { n: 3 }]).map((x) => x.n), [7, 3, null, 0]);
  // 이름째 가려 묶은 칸(기타)은 수가 커도 이름 있는 칸 뒤에
  assert.deepEqual(byCount([{ label: "기타(3명 미만 4개 묶음)", n: 6, merged: 4 }, { label: "공과대학", n: 4 }, { label: "인문대학", n: 3 }]).map((x) => x.label), ["공과대학", "인문대학", "기타(3명 미만 4개 묶음)"]);
});

test("걸린 시간 · 날짜 · 갱신 시각", () => {
  assert.equal(minutesText(6.5), "6분 30초");
  assert.equal(minutesText(7), "7분");
  assert.equal(minutesText(null), "-");
  assert.equal(dayText("2026-12-05"), "12.05");
  assert.equal(atText("2026-12-15T13:40:10.000Z"), "12.15 22:40");
  assert.equal(atText("2026-12-31T15:05:00.000Z"), "1.01 00:05"); // 한국 시각으로 해가 넘어간다
});

test("이탈 — 앞 문항보다 줄어든 곳을 많이 줄어든 순으로, 자유 글은 세지 않는다", () => {
  const step = (i: number, n: number, optional = false) => ({ i, sec: "묶음", label: `문항 ${i}`, optional, n });
  const drop = [step(1, 18), step(2, 18), step(3, 12), step(4, 11), step(5, 2, true)];
  assert.deepEqual(dropPoints(drop, 20).map((p) => [p.i, p.lost, p.before]), [[3, 6, 18], [1, 2, 20], [4, 1, 12]]);
  assert.deepEqual(dropPoints(drop, 20, 1).map((p) => p.i), [3]);
  assert.deepEqual(dropPoints([step(1, 5), step(2, 5)], 5), []);
  assert.deepEqual(dropPoints([], 0), []);
});

test("전환점 — 누적 비율과 절반이 갈아타는 단계", () => {
  const steps = ["20%", "30%", "40%", "50%", "끝까지 아는 브랜드"];
  assert.deepEqual(ladderCumulative([10, 6, 7, 3, 11]), [27, 43, 62, 70]);
  assert.equal(ladderMedian(steps, [10, 6, 7, 3, 11]), "40%");
  assert.equal(ladderMedian(steps, [0, 0, 0, 1, 5]), "끝까지 아는 브랜드");
  assert.equal(ladderMedian(steps, [0, 0, 0, 0, 0]), null);
  assert.deepEqual(ladderCumulative([0, 0, 0, 0, 0]), [0, 0, 0, 0]);
});
