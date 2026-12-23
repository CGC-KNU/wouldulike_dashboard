import { test } from "node:test";
import assert from "node:assert/strict";
import { perReach, spotMissing, spotNumbers, spotReportHtml, spotText, watchText } from "../src/lib/draft/spotReport";
import type { ReportData, ReportManual, ReportSnapshot, StoreReport } from "../src/lib/draft/types";

/**
 * 스팟 릴스 리포트(1210) — Rev.4 견본(스팟릴스_보고서_수정안_초안_1102.html)의 예시 숫자를 넣으면 견본 문장이 나와야 한다.
 * 견본: 도달 4,140 · 조회 5,240 · 반응 153 · 공유 38 · 저장 14 · 좋아요 96 · 댓글 5 · 팔로워 1,800 · 1일 조회 2,610.
 */

const D7: Record<string, number> = { views: 5240, reach: 4140, likes: 96, saved: 14, shares: 38, comments: 5, total_interactions: 153, avg_watch_ms: 6800, total_watch_ms: (9 * 60 + 53) * 60000 };
const D14: Record<string, number> = { views: 6180, reach: 4870, likes: 112, saved: 19, shares: 46, comments: 6, total_interactions: 183, avg_watch_ms: 6600, total_watch_ms: (11 * 60 + 19) * 60000 };

function snap(day: 7 | 14, manual: ReportManual | null, opts: { followers?: number | null; d7?: { followers: number | null; manual: ReportManual | null } | null } = {}): ReportSnapshot {
  const rd: ReportData = {
    available: true, day, window: `D${day}`, measured_at: day === 7 ? "2026-11-17" : "2026-11-24",
    post: { posted_at: "2026-11-10", permalink: "https://www.instagram.com/reel/x/", format: "reel", thumb_url: "", caption: "캡션", card_count: 0 },
    metrics: day === 7 ? D7 : D14,
    series: [
      { day: 1, measured_at: "2026-11-11", views: 2610, likes: 50, saved: 5, shares: 14, comments: 2 },
      { day: 7, measured_at: "2026-11-17", ...D7 },
      ...(day === 14 ? [{ day: 14, measured_at: "2026-11-24", ...D14 }] : []),
    ],
    previous: day === 14 ? { day: 7, measured_at: "2026-11-17", ...D7 } : null,
  };
  const f = opts.followers === undefined ? (day === 7 ? 1800 : 1810) : opts.followers;
  return {
    store: { name: "○○식당", campus: null, in_app: false },
    post: { plan_id: 1, topic: "○○식당 스팟", posted_at: "2026-11-10", permalink: null, format: "reel", caption: null, cover_url: null, owner_name: null, co_stores: 1 },
    as_of: "2026-11-17T09:00:00Z", basis: day === 7 ? "D7" : "D14", age_days: day, collecting: false, metrics: [], cohort_note: null, app: null,
    report_data: rd, manual,
    spot: {
      job_id: "3", day, product: "REELS",
      followers: f === null ? null : { followers: f, on: rd.measured_at! },
      d7: day === 14 ? (opts.d7 === undefined ? { followers: { followers: 1800, on: "2026-11-17" }, manual: { non_follower_pct: 72, age: { p18_24: 50, p25_34: 28 } } } : opts.d7 && { followers: opts.d7.followers === null ? null : { followers: opts.d7.followers, on: "2026-11-17" }, manual: opts.d7.manual }) : null,
    },
  };
}
const M7: ReportManual = { non_follower_pct: 72, age: { p18_24: 50, p25_34: 28 } };
const strip = (s: string) => s.replace(/<[^>]+>/g, "");

test("숫자 — 팔로워 대비 도달 · 공유율 · 첫날 비중", () => {
  const x = spotNumbers(snap(7, M7));
  assert.equal(x.interactions, 153);              // 96 + 14 + 38 + 5
  assert.equal(x.reach_ratio, 2.3);               // 4,140 ÷ 1,800
  assert.equal(x.share_rate, 0.9);                // 38 ÷ 4,140
  assert.equal(x.first_day_pct, 49.8);            // 2,610 ÷ 5,240
  assert.equal(x.age_18_34, 78);
  assert.equal(x.avg_watch_sec, 6.8);
  assert.deepEqual(x.series.map((p) => p.day), [1, 7]);
});

test("7일차 문장 — 견본과 같다", () => {
  const t = spotText(snap(7, M7));
  assert.equal(strip(t.watch), "4,140명에게 닿아 5,240번 재생됐습니다. 한 번 볼 때 평균 6.8초, 모두 합치면 9시간 53분을 봤습니다.");
  assert.equal(strip(t.who!), "조회 10번 중 7번은 우주라이크를 팔로우하지 않는 사람에게서 나왔습니다. 원래 우주라이크를 보던 사람 밖으로 퍼졌다는 뜻입니다. 도달한 사람의 78.0%는 18~34세였습니다.");
  assert.equal(strip(t.spread), "우주라이크 팔로워 수의 2.3배에 닿았습니다. 공유 38회는 영상을 본 사람이 다른 사람에게 직접 보낸 횟수로, 도달 100명당 1번꼴입니다. 나중에 다시 보려고 담아 둔 저장은 14회였습니다.");
  assert.equal(strip(t.timing!), "7일 조회수의 49.8%가 첫날 나왔고, 나머지 2,630회는 2~7일에 쌓였습니다. 첫날 뒤 6일 동안에도 첫날만큼의 조회가 더 붙었습니다.");
  assert.equal(strip(t.headline), "팔로워의 2.3배, 4,140명에게 닿았습니다");
  assert.deepEqual(t.story.map(strip), [
    "○○식당만 담은 단독 릴스의 게시 7일차 성과입니다.",
    "7일 동안 4,140명에게 닿아 5,240번 재생됐습니다. 닿은 사람 수가 우주라이크 팔로워 1,800명의 2.3배입니다.",
    "그만큼 팔로워 밖으로 나갔습니다. 조회의 72.0%가 우주라이크를 팔로우하지 않는 사람에게서 나왔고, 도달한 사람의 78.0%는 18~34세였습니다.",
    "보는 데서 끝나지 않은 경우도 있었습니다. 공유 38회, 저장 14회, 댓글 5회가 남았고, 공유율은 0.9%로 도달 100명당 1번꼴입니다.",
    "조회의 절반은 첫날에, 나머지 절반은 그 뒤 6일 동안 나왔습니다.",
  ]);
  assert.equal(t.next.length, 3);
});

test("14일차 — 7일차 값과 나란히", () => {
  const x = spotNumbers(snap(14, { non_follower_pct: 73.4, age: { p18_24: 50, p25_34: 29.1 } }));
  assert.equal(x.reach_ratio, 2.7);               // 4,870 ÷ 1,810
  assert.equal(x.first_week_pct, 84.8);           // 5,240 ÷ 6,180
  assert.equal(x.d7?.reach_ratio, 2.3);
  assert.equal(x.d7?.non_follower_pct, 72);
  const t = spotText(snap(14, { non_follower_pct: 73.4, age: { p18_24: 50, p25_34: 29.1 } }));
  assert.equal(strip(t.change!), "조회의 대부분(84.8%)은 첫 주에 나왔습니다. 2주차에는 속도가 줄었지만 멈추지 않고 940회가 더 붙었습니다.");
  assert.equal(strip(t.who!), "두 비중 모두 7일차와 거의 같습니다. 2주가 지나도 팔로워가 아닌 사람과 18~34세가 중심이라는 점은 바뀌지 않았습니다.");
  assert.equal(strip(t.spread), "우주라이크 팔로워 수의 2.7배에 닿았습니다. 공유는 46회로 7일차보다 8회 늘었고, 공유율은 0.9%로 그대로입니다. 저장은 19회였습니다.");
  assert.equal(strip(t.headline), "2주 동안 팔로워의 2.7배, 4,870명에게 닿았습니다");
  assert.ok(t.story.map(strip).includes("2주 동안 4,870명에게 닿아 6,180번 재생됐습니다. 팔로워 대비 도달은 7일차 2.3배에서 2.7배로 올랐습니다."));
  assert.ok(t.story.map(strip).includes("조회의 84.8%는 첫 주에 나왔습니다. 2주차에는 조회 940회, 도달 730명이 더해졌습니다."));
  assert.equal(strip(t.story.at(-1)!), "이번 릴스의 성과 보고는 이 리포트로 마칩니다.");
  assert.equal(t.next.length, 0);
});

test("손 입력이 없으면 「누구에게 닿았나」 카드와 칸이 빠진다", () => {
  const s = snap(7, null);
  assert.equal(spotText(s).who, null);
  const html = spotReportHtml({ snapshot: s } as StoreReport);
  assert.ok(!html.includes('id="s-who"'));
  assert.ok(!html.includes("팔로워 아님"));
  assert.ok(html.includes('id="s-time"'));
});

test("팔로워 기록이 없으면 배수 없이 도달로 결론", () => {
  const s = snap(7, M7, { followers: null });
  const t = spotText(s);
  assert.equal(strip(t.headline), "4,140명에게 닿았습니다");
  assert.ok(!strip(t.spread).includes("배"));
  assert.ok(!t.story.map(strip).some((l) => l.startsWith("그만큼")));
});

test("팔로워보다 적게 닿으면 「배」 대신 규모로", () => {
  const s = snap(7, null, { followers: 9000 });
  assert.equal(strip(spotText(s).spread).split(". ")[0], "도달 4,140명은 우주라이크 팔로워 수(9,000명)의 46% 규모입니다");
  assert.equal(strip(spotText(s).headline), "4,140명에게 닿았습니다");
});

test("작은 숫자도 그대로 쓴다 — 공유 0 · 댓글 0", () => {
  const s = snap(7, null);
  s.report_data!.metrics = { ...D7, shares: 0, saved: 0, comments: 0, likes: 3 };
  const t = spotText(s);
  assert.ok(strip(t.spread).includes("공유는 아직 없었습니다."));
  assert.ok(strip(t.spread).includes("저장은 0회였습니다."));
  assert.ok(t.story.map(strip).includes("공유 · 저장 · 댓글은 아직 남지 않았습니다."));
});

test("문장 도우미", () => {
  assert.equal(watchText(35_000), "35초");
  assert.equal(watchText(42 * 60000), "42분");
  assert.equal(watchText(120 * 60000), "2시간");
  assert.equal(perReach(4, 1000), "도달 1,000명당 4번꼴");
  assert.equal(perReach(0, 1000), null);
});

test("승인 전 필수 값 — 그날 숫자가 아니면 막는다", () => {
  assert.deepEqual(spotMissing({ snapshot: snap(7, null) }), []);
  const wrong = snap(14, null);
  wrong.report_data!.day = 7;
  assert.equal(spotMissing({ snapshot: wrong }).length, 1);
  const none = snap(7, null);
  none.report_data = { available: false, reason: "x" };
  assert.deepEqual(spotMissing({ snapshot: none }), ["게시 7일차 인스타그램 수치"]);
});

test("HTML — 이름은 이스케이프, 장 구획 id 가 있다", () => {
  const s = snap(14, M7);
  s.store.name = "<b>가게</b>";
  const html = spotReportHtml({ snapshot: s } as StoreReport);
  assert.ok(!html.includes("<b>가게</b>"));
  for (const id of ["s-head", "s-post", "s-watch", "s-change", "s-who", "s-spread", "s-all", "s-pitch", "s-foot"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!html.includes('id="s-time"'));       // 14일차는 「언제 쌓였나」 대신 「7일차 이후 달라진 것」
  assert.ok(html.includes("+940"));
});
