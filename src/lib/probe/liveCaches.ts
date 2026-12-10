import { freshCache } from "@/lib/draft/freshCache";
import { readGa4Live, type Ga4Live } from "@/lib/bigquery/liveMetrics";
import { readGa4Now } from "@/lib/ga4/realtime";
import type { Ga4Now } from "@/lib/ga4/realtimeShape";
import { readWebMetrics, type WebMetrics } from "@/lib/ga4/webMetrics";

/**
 * Probe 실시간 · 웹 지표의 GA4 읽기 캐시 — 화면 라우트(/api/probe/live · live/now · web)와
 * 슬랙 봇 크론(/api/probe/bot/cron)이 **같은 캐시**를 쓴다(1210). 따로 두면 GA4 실시간 토큰(시간당 한도)과
 * BigQuery 를 두 번씩 쓴다. 성공만 캐시된다(실패는 throw).
 */

/** 「지금」 칸 — GA4 실시간 API, 최근 30분을 5분 칸으로. 1분 */
export const cachedGa4Now = freshCache(
  async (): Promise<Ga4Now> => {
    const r = await readGa4Now();
    if (!r.ok) throw new Error(r.detail ?? r.reason);
    return r.data;
  },
  ["probe-live-now-v1"],
  { revalidate: 60 }
);

/** 지금부터 24시간의 GA4 칸 — BigQuery 당일분. 앱 SDK 가 묶어 보내 수 분~1시간 늦게 붙어 5분 */
export const cachedGa4Live = freshCache(
  async (): Promise<Ga4Live> => {
    const r = await readGa4Live();
    if (!r.ok) throw new Error(r.detail ?? r.reason);
    return r.data;
  },
  ["probe-live-ga4-v1"],
  { revalidate: 5 * 60 }
);

/** 웹 지표 — 방문이 아직 적어 신선도가 값보다 중요해 1시간 */
export const cachedWebMetrics = freshCache(
  async (): Promise<WebMetrics> => {
    const r = await readWebMetrics();
    if (!r.ok) throw new Error(r.detail ?? r.reason);
    return r.data;
  },
  ["probe-web-v5"],
  { revalidate: 60 * 60 }
);
