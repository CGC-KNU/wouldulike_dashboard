import { NextResponse } from "next/server";
import { checkCronToken, plausibleCronToken } from "@/lib/draft/cronAuth";
import { botLive, botNow, botWeb } from "@/lib/probe/botShape";
import { cachedGa4Live, cachedGa4Now, cachedWebMetrics } from "@/lib/probe/liveCaches";

/**
 * 슬랙에서 Probe 에게 실시간 · 웹 지표를 물을 때 — **크론 전용**(X-CRON-TOKEN, 1210).
 *
 * 백엔드 probe/slack_brain.py 가 부른다. GA4 는 대시보드에만 있어서(실시간 API · BigQuery · Data API) 화면과 같은 캐시
 * (lib/probe/liveCaches.ts)를 읽고 봇에 필요한 만큼만 줄여 내린다(lib/probe/botShape.ts). DB 칸(앱 원장 24시간)은
 * 백엔드가 스스로 센다.
 *
 * GET /api/probe/bot/cron?kind=now    최근 30분(GA4 실시간)
 * GET /api/probe/bot/cron?kind=live   지금부터 24시간 GA4 칸 + 4주 평균
 * GET /api/probe/bot/cron?kind=web    홈페이지 최근 7일 · 앞 7일 · 유입 · 입점 신청 흐름
 *
 * 못 읽으면 502 와 detail — 봇은 그 칸을 「못 읽음」으로 답한다(0 으로 지어내지 않게).
 */

export const maxDuration = 60;

const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

const READ = {
  now: async () => botNow(await cachedGa4Now()),
  live: async () => botLive(await cachedGa4Live()),
  web: async () => botWeb(await cachedWebMetrics()),
} as const;

export async function GET(req: Request) {
  const token = req.headers.get("x-cron-token");
  if (!plausibleCronToken(token)) return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  const check = await checkCronToken(process.env.NEXT_PUBLIC_API_URL, token, todayKst());
  if (check === "denied") return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  if (check === "unreachable") return NextResponse.json({ detail: "백엔드에 토큰을 확인하지 못했습니다 — 백엔드가 떠 있는지 보세요." }, { status: 502 });

  const kind = new URL(req.url).searchParams.get("kind") ?? "";
  if (!(kind in READ)) return NextResponse.json({ detail: 'kind 는 "now" · "live" · "web" 입니다.' }, { status: 400 });
  try {
    const data = await READ[kind as keyof typeof READ]();
    return NextResponse.json({ kind, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(`[probe/bot/cron] ${kind} 읽기 실패`, e);
    return NextResponse.json({ detail: e instanceof Error ? e.message.slice(0, 200) : "읽지 못했습니다." }, { status: 502 });
  }
}
