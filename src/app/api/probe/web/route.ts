import { NextResponse } from "next/server";
import { requireTool } from "@/lib/draft/guard";
import { cachedWebMetrics } from "@/lib/probe/liveCaches";

/**
 * Probe · 웹 지표 — 우주라이크 홈(wouldulike.kr) 방문·유입·행동. GA4 Data API(lib/ga4/webMetrics.ts).
 * 캐시는 슬랙 봇 크론과 같이 쓴다(lib/probe/liveCaches.ts). 성공만 캐시된다 — 실패는 throw 로 빠져나가 캐시에 남지 않는다. 방문이 아직 적어 신선도가 값보다 중요해 1시간만 캐시한다.
 */

export async function GET() {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  try {
    return NextResponse.json({ ok: true, ...(await cachedWebMetrics()) });
  } catch (e) {
    console.error("[probe/web] 웹 지표 조회 실패", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "error" }, { status: 502 });
  }
}
