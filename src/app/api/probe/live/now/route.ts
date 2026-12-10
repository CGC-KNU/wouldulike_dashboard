import { NextResponse } from "next/server";
import { requireTool } from "@/lib/draft/guard";
import { cachedGa4Now } from "@/lib/probe/liveCaches";

/**
 * Probe · 실시간 지표의 「지금」 칸 — GA4 실시간 API, 최근 30분을 5분 칸으로(민찬 1109).
 *
 * 24시간 칸(/api/probe/live, BigQuery · 5분 캐시)과 따로 둔다 — 이쪽은 1분마다 새로 본다.
 * 1분 캐시로 여러 사람이 탭을 열어도 GA4 토큰(프로젝트 시간당 한도)을 한 번만 쓴다. 성공만 캐시된다.
 * 캐시는 슬랙 봇 크론과 같이 쓴다(lib/probe/liveCaches.ts).
 */

export async function GET() {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const now = await cachedGa4Now().catch((e) => {
    console.error("[probe/live/now] GA4 실시간 조회 실패", e);
    return null;
  });
  return NextResponse.json({ now, generated_at: new Date().toISOString() });
}
