import { test } from "node:test";
import assert from "node:assert/strict";
import { botLive, botNow, botWeb, TOP } from "../src/lib/probe/botShape";
import type { Ga4Now } from "../src/lib/ga4/realtimeShape";
import type { Ga4Live } from "../src/lib/bigquery/liveShape";
import type { WebMetrics } from "../src/lib/ga4/webMetrics";

/** 슬랙 봇에 넘기는 실시간 · 웹 지표 — 화면 값에서 봇에 필요한 만큼만 남기는 규칙. 숫자는 지어낸 값이다. */

test("지금: 5분 칸은 지금부터 순서대로 사용자 수만, 자동 이벤트는 뺀다", () => {
  const n: Ga4Now = {
    buckets: [2, 0, 1].map((index) => ({ index, users: 10 - index, events: 99 })),
    total: { users: 12, ios: 5, android: 7 },
    events: [
      { name: "screen_view", total: 50, perBucket: [], auto: true },
      ...Array.from({ length: TOP + 3 }, (_, i) => ({ name: `ev${i}`, total: 20 - i, perBucket: [1, 2], auto: false })),
    ],
    screens: Array.from({ length: TOP + 2 }, (_, i) => ({ name: `s${i}`, users: i })),
    generated_at: "2026-12-10T10:00:00Z",
  };
  const out = botNow(n);
  assert.deepEqual(out.users_by_5min, [10, 9, 8]);
  assert.equal(out.events.length, TOP);
  assert.deepEqual(out.events[0], { name: "ev0", count: 20 });
  assert.ok(!out.events.some((e) => e.name === "screen_view"));
  assert.equal(out.screens.length, TOP);
  assert.deepEqual(out.total, n.total);
});

test("24시간: 정시 막대는 빼고 합계 · 4주 평균 · 신선도", () => {
  const l: Ga4Live = {
    since: "a", until: "b",
    counts: { active: 3, active_ios: 1, active_android: 2, new_devices: 1, sessions: 4, steps: {}, failures: {} },
    hourly: [{ hour: "2026-12-10T09", active: 1, views: 2 }],
    baseline: null,
    days: [{ date: "2026-12-10", table: "provisional" }],
    last_event_at: null, last_loaded_at: null,
  };
  const out = botLive(l);
  assert.ok(!("hourly" in out));
  assert.equal(out.baseline_4w, null);
  assert.equal(out.counts.active, 3);
});

test("웹: 일별 줄 · 페이지별 클릭 · 키는 빼고 목록은 TOP 까지", () => {
  const win = { from: "x", to: "y", users: 1, sessions: 2, engaged: 1 };
  const splits = { rows: Array.from({ length: TOP + 1 }, (_, i) => ({ value: `v${i}`, label: `L${i}`, count: i, users: i })), unset: { count: 0, users: 0 } };
  const w = {
    week: win, prevWeek: win, abroad: { week: 3, d28: 9 },
    days: [{ date: "d", users: 1, sessions: 1 }],
    channels: Array.from({ length: TOP + 1 }, (_, i) => ({ channel: `c${i}`, sessions: i })),
    sources: [{ key: "k", label: "kakao / qr", sessions: 4 }],
    events: [], pages: [{ key: "/", label: "홈", users: 3, views: 5 }],
    funnel: { home: 3, join: 1, step: 0 },
    stores: { ios: 1, android: 2, byPage: [{ key: "/", label: "홈", ios: 1, android: 2 }] },
    cta: splits, ctaLocation: splits, sections: splits, steps: splits, leads: splits, plans: splits,
    generated_at: "g",
  } as unknown as WebMetrics;
  const out = botWeb(w);
  assert.ok(!("days" in out));
  assert.equal(out.channels.length, TOP);
  assert.deepEqual(out.sources, [{ label: "kakao / qr", sessions: 4 }]);
  assert.deepEqual(out.pages, [{ label: "홈", users: 3, views: 5 }]);
  assert.deepEqual(out.app_store_clicks, { ios: 1, android: 2 });
  assert.equal(out.leads.length, TOP);
});
