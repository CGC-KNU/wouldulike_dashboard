import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { listMonthlyReports, ReportStoreError } from "@/lib/draft/reportStore";
import { lastCompleteMonth } from "@/lib/draft/appReport";
import { makeMonthlyDrafts } from "@/lib/draft/storeMonthlyDrafts";

/**
 * Probe · 가게 월간 보고서 저장소 — 담당자용.
 *
 * GET  /api/probe/monthly-reports?period=YYYY-MM   그 달 보고서 상태(초안 · 보냄 · 되돌림). 숫자는 싣지 않는다 —
 *      Probe 월간 탭에 매장 숫자가 나란히 서면 캡처 한 장이 동종 매장 비교 자료가 된다(MonthlyReports.tsx).
 * POST /api/probe/monthly-reports  { period, rids?, after?, redo? }   초안 만들기(지금 숫자를 굳힌다).
 *      rids 가 없으면 앱에 보이는 제휴 매장 전부를 매장 번호 순으로 한 묶음(15곳)씩 — 응답의 next_after 로 이어 부른다.
 *      redo 는 되돌린 보고서를 새 숫자로 다시 만든다(고른 매장일 때만).
 */
export const maxDuration = 60;

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const period = req.nextUrl.searchParams.get("period") ?? lastCompleteMonth();
  if (!PERIOD.test(period)) return NextResponse.json({ detail: "period 는 YYYY-MM 입니다." }, { status: 400 });
  try {
    const rows = await listMonthlyReports(period);
    return NextResponse.json({
      period,
      reports: rows.map((r) => ({
        id: r.id, restaurant_id: r.restaurant_id, status: r.status, title: r.title,
        created_by: r.created_by, created_at: r.created_at, approved_by: r.approved_by, sent_at: r.sent_at,
        revoked_at: r.revoked_at, views: r.views,
      })),
    });
  } catch (e) {
    return NextResponse.json({ detail: e instanceof ReportStoreError ? e.message : "보고서 목록을 읽지 못했습니다." }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const body = (await req.json().catch(() => ({}))) as { period?: string; rids?: unknown; after?: unknown; redo?: boolean };
  const period = body.period ?? lastCompleteMonth();
  if (!PERIOD.test(period)) return NextResponse.json({ detail: "period 는 YYYY-MM 입니다." }, { status: 400 });
  if (period > lastCompleteMonth()) {
    return NextResponse.json({ detail: `${period} 은 아직 끝나지 않은 달입니다. 끝난 달만 만듭니다.` }, { status: 409 });
  }
  const rids = Array.isArray(body.rids) ? body.rids.filter((x): x is number => Number.isSafeInteger(x) && (x as number) > 0) : undefined;
  const after = Number.isSafeInteger(body.after) ? (body.after as number) : undefined;
  try {
    const out = await makeMonthlyDrafts({
      period, rids, after, redoRevoked: Boolean(body.redo && rids?.length),
      actor: (await actorName()) ?? "unknown",
    });
    return NextResponse.json(out, { status: out.failed.length ? 207 : 200 });
  } catch (e) {
    return NextResponse.json({ detail: e instanceof Error ? e.message : "초안을 만들지 못했습니다." }, { status: 502 });
  }
}
