import { NextRequest, NextResponse } from "next/server";
import { freshCache } from "@/lib/draft/freshCache";
import { requireTool } from "@/lib/draft/guard";
import { readAppErrors } from "@/lib/bigquery/appErrors";

/**
 * Probe · 앱 에러 — 앱이 사용자에게 보인 에러(GA4 `app_error`, lib/bigquery/appErrors.ts).
 *
 * GET ?start=YYYY-MM-DD&end=YYYY-MM-DD → 확정이 없는 날(오늘 · 어제)은 당일분으로 잠정 집계.
 * 당일분이 수 분~1시간 늦게 붙으므로 5분 캐시한다. 실패는 캐시하지 않고 502 로 내린다(0 이 아니라 모름).
 */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 62;

const cached = freshCache(
  async (start: string, end: string) => ({ ...(await readAppErrors(process.env, { start, end })), as_of: new Date().toISOString() }),
  ["probe-app-errors-v1"],
  { revalidate: 5 * 60 },
);

export async function GET(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const start = req.nextUrl.searchParams.get("start") ?? "";
  const end = req.nextUrl.searchParams.get("end") ?? "";
  if (!DAY_RE.test(start) || !DAY_RE.test(end)) return NextResponse.json({ detail: "start · end 는 YYYY-MM-DD 입니다." }, { status: 400 });
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1;
  if (!(days >= 1 && days <= MAX_DAYS)) return NextResponse.json({ detail: `기간은 1~${MAX_DAYS}일입니다.` }, { status: 400 });
  try {
    return NextResponse.json(await cached(start, end));
  } catch (e) {
    console.error("[probe/app-errors] GA4 조회 실패", e);
    return NextResponse.json({ detail: "GA4 에서 앱 에러를 읽지 못했습니다." }, { status: 502 });
  }
}
