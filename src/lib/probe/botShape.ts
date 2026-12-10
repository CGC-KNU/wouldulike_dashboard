import type { Ga4Live } from "@/lib/bigquery/liveShape";
import type { Ga4Now } from "@/lib/ga4/realtimeShape";
import type { WebMetrics } from "@/lib/ga4/webMetrics";

/**
 * 슬랙 봇(백엔드 probe/slack_brain.py)에 넘길 만큼만 — 화면용 값은 칸별 막대·일별 줄까지 있어 길다(1210).
 * 봇은 이 값을 OpenAI 에 그대로 넘기므로 짧을수록 싸고 덜 헷갈린다. 목록은 TOP 줄까지만.
 * 이 파일은 Next·GA4 에 기대지 않는다(tests/probeBotShape.test.ts).
 */
export const TOP = 8;

/** 「지금」 — 최근 30분. 5분 칸은 사용자 수만, 이벤트는 손으로 보낸 것만 */
export function botNow(n: Ga4Now) {
  return {
    window: "최근 30분(GA4 실시간)",
    total: n.total,
    users_by_5min: [...n.buckets].sort((a, b) => a.index - b.index).map((b) => b.users),
    events: n.events.filter((e) => !e.auto).slice(0, TOP).map((e) => ({ name: e.name, count: e.total })),
    screens: n.screens.slice(0, TOP),
    generated_at: n.generated_at,
  };
}

/** 지금부터 24시간의 GA4 칸 — 정시 막대는 빼고 합계 · 4주 평균 · 신선도만 */
export function botLive(l: Ga4Live) {
  return {
    since: l.since,
    until: l.until,
    counts: l.counts,
    baseline_4w: l.baseline,
    tables: l.days,
    last_event_at: l.last_event_at,
    last_loaded_at: l.last_loaded_at,
  };
}

/** 웹 지표 — 최근 7일·앞 7일(한국만), 유입, 입점 신청 흐름. 일별 줄·페이지별 클릭은 뺀다 */
export function botWeb(w: WebMetrics) {
  return {
    week: w.week,
    prev_week: w.prevWeek,
    abroad_excluded: w.abroad,
    channels: w.channels.slice(0, TOP),
    sources: w.sources.slice(0, TOP).map(({ label, sessions }) => ({ label, sessions })),
    pages: w.pages.slice(0, TOP).map(({ label, users, views }) => ({ label, users, views })),
    funnel: w.funnel,
    leads: w.leads.rows.slice(0, TOP),
    app_store_clicks: { ios: w.stores.ios, android: w.stores.android },
    generated_at: w.generated_at,
  };
}
