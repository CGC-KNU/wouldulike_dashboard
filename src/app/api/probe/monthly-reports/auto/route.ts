import { NextResponse } from "next/server";
import { readLastEventDate } from "@/lib/bigquery/appMetrics";
import { lastCompleteMonth, monthWindow } from "@/lib/draft/appReport";
import { checkCronToken, plausibleCronToken } from "@/lib/draft/cronAuth";
import { reporterMentions } from "@/lib/draft/reportAutoMessage";
import { originOf } from "@/lib/draft/reportPage";
import { listMonthlyReports } from "@/lib/draft/reportStore";
import { mintServiceToken, withServiceToken } from "@/lib/draft/serviceAuth";
import { makeMonthlyDrafts } from "@/lib/draft/storeMonthlyDrafts";
import { monthlyAutoMessage } from "@/lib/draft/storeMonthlyRecord";

/**
 * 매달 **가게 월간 보고서 초안**을 사람 없이 만든다 — **크론 전용**(probe-monthly-report.yml).
 *
 * POST /api/probe/monthly-reports/auto[?after=<매장번호>][&since=<ISO>][&dry=1]   Header: X-CRON-TOKEN
 *
 * 게시물 리포트 14일차 자동(/api/probe/reports/auto)과 같은 길이다: 크론 토큰 확인(백엔드) → 15분짜리 서비스 토큰으로
 * 지난달(마지막으로 다 끝난 달) 초안을 만들고 → #ops-partner 에 올릴 메시지를 돌려준다. 슬랙에 올리는 건 워크플로가 한다.
 * 승인은 사람이 Probe 월간 탭에서 한다 — 승인하면 사장님 앱(파트너 모드) · 웹 점주 리포트에 바로 보인다.
 *
 *  · 그 달 GA4 확정 테이블이 말일까지 들어오기 전에는 만들지 않는다(`waiting`) — 가게 화면 열람이 며칠 빠진 숫자로 굳으면
 *    「한 달 동안」이 거짓이 된다. 워크플로가 매달 2~7일에 하루 몇 번 다시 부른다.
 *  · 한 번에 15곳 — 서버 함수 60초 안에 끝낸다. `next_after` 가 null 이 될 때까지 워크플로가 이어 부른다.
 *  · 이미 초안·보낸 것이 있는 매장, 되돌린 매장(사람이 다룬 것)은 건너뛴다. 그 달 앱 기록이 없는 매장은 만들지 않는다.
 *  · 마지막 묶음(next_after = null)에서 `since` 이후 이번 실행이 만든 초안을 모아 메시지 하나를 돌려준다.
 */
export const maxDuration = 60;

const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

export async function POST(req: Request) {
  const token = req.headers.get("x-cron-token");
  if (!plausibleCronToken(token)) return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  const base = process.env.NEXT_PUBLIC_API_URL;
  const check = await checkCronToken(base, token, todayKst());
  if (check === "denied") return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  if (check === "unreachable") return NextResponse.json({ detail: "백엔드에 토큰을 확인하지 못했습니다 — 백엔드가 떠 있는지 보세요." }, { status: 502 });
  const svc = await mintServiceToken(base, token);
  if (!svc) return NextResponse.json({ detail: "백엔드가 자동 초안용 토큰을 내주지 않았습니다." }, { status: 502 });

  const url = new URL(req.url);
  const dry = url.searchParams.get("dry") === "1";
  const afterRaw = url.searchParams.get("after");
  const after = afterRaw && /^\d+$/.test(afterRaw) ? Number(afterRaw) : undefined;
  const since = url.searchParams.get("since");
  const period = lastCompleteMonth();

  // 말일 GA4 가 들어왔는가 — 안 들어왔으면 오늘은 만들지 않는다
  const last = await readLastEventDate();
  const end = monthWindow(period).end;
  if (!last || last < end) {
    return NextResponse.json({ period, waiting: true, ga4_through: last, need: end, created: [], next_after: null, message: null });
  }

  return withServiceToken(svc, async () => {
    if (dry) {
      const rows = await listMonthlyReports(period);
      return NextResponse.json({ period, dry: true, existing: rows.length, created: [], next_after: null, message: null });
    }
    let out;
    try {
      out = await makeMonthlyDrafts({ period, after, actor: "Probe 자동" });
    } catch (e) {
      return NextResponse.json({ detail: e instanceof Error ? e.message : "초안을 만들지 못했습니다." }, { status: 502 });
    }
    let message: string | null = null;
    if (out.next_after === null) {
      // 이번 실행(since 이후)에 자동이 만든 초안 전부 — 묶음마다가 아니라 한 번에 알린다
      const sinceMs = since ? Date.parse(since) : NaN;
      const mine = (await listMonthlyReports(period)).filter((r) =>
        r.status === "DRAFT" && r.created_by === "Probe 자동" && (Number.isNaN(sinceMs) || Date.parse(r.created_at) >= sinceMs));
      if (mine.length) {
        message = monthlyAutoMessage({
          period,
          created: mine.map((r) => ({ id: r.id, name: r.snapshot.store.name })).sort((a, b) => a.name.localeCompare(b.name, "ko")),
          skippedEmpty: 0,
          origin: originOf(req),
          mentions: reporterMentions(req.headers.get("x-partner-reporters")?.trim() || undefined),
        });
      }
    }
    // 공개 저장소의 Actions 로그에 매장 이름이 찍히지 않게 — 이름은 메시지(슬랙)로만 간다
    return NextResponse.json({
      period, waiting: false, eligible: out.eligible, had: out.had,
      created: out.created.map((c) => c.id), empty: out.empty.length, failed: out.failed.map((f) => ({ rid: f.rid, detail: f.detail })),
      next_after: out.next_after, message,
    }, { status: out.failed.length ? 207 : 200 });
  });
}
