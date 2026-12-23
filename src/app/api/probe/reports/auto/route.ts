import { isD7ReportToRefresh } from "@/lib/draft/reportRefresh";
import { NextResponse } from "next/server";
import { checkCronToken, plausibleCronToken } from "@/lib/draft/cronAuth";
import { buildInsights } from "@/lib/draft/insights";
import { fetchReportData } from "@/lib/draft/papillon";
import { createReportDraft } from "@/lib/draft/reportCreate";
import { draftMessage, manualMessage, manualTargets, reporterMentions, spotDraftMessage } from "@/lib/draft/reportAutoMessage";
import { SPOT_DAYS } from "@/lib/draft/spotReport";
import { createSpotReport, fetchSpotJobs, spotReportsOf } from "@/lib/draft/spotReportCreate";
import type { SpotJob } from "@/lib/draft/spot";
import { originOf } from "@/lib/draft/reportPage";
import { listReports } from "@/lib/draft/reportStore";
import { mintServiceToken, withServiceToken } from "@/lib/draft/serviceAuth";
import { normName } from "@/lib/draft/sheet";
import type { StoreInsight } from "@/lib/draft/insights";
import type { StoreReport } from "@/lib/draft/types";

/**
 * 게시 14일차가 되면 매장 리포트 초안을 사람 없이 만든다 — **크론 전용** (민찬 1007).
 *
 * POST /api/probe/reports/auto[?dry=1]   Header: X-CRON-TOKEN
 *
 * 흐름: 크론 토큰 확인(백엔드) → 백엔드가 내준 15분짜리 서비스 토큰(serviceAuth.ts)으로 「Papillon 게시물」 목록을 읽고 →
 * 14일차 숫자가 찍힌 게시물 중 리포트가 한 번도 없던 것만 초안으로 만든다. 만든 것마다 #ops-partner 에 올릴 메시지를 돌려주고,
 * 슬랙에 올리는 건 GitHub Actions 가 한다(probe-report-auto.yml — 이 저장소가 공개라 로그에는 id 와 개수만).
 *
 * 걸러내는 규칙:
 *  · 14일차 숫자(report-data 의 day=14)가 아직 없으면 만들지 않는다 — 7일차 숫자로 굳으면 「14일차 보고」가 거짓이 된다.
 *    정밀 수집이 3시간마다 돌아 게시 14일이 지난 직후에 찍힌다. 내일 다시 보면 된다.
 *  · 14~16일차만 본다. 더 오래된 게시물을 지금 와서 채우지 않고, 사람이 지운 초안이 몇 주 뒤 되살아나지도 않는다.
 *  · 같은 게시물·매장에 리포트가 있으면(회수된 것 포함) 만들지 않는다 — 사람이 이미 다뤘다.
 *    회수는 링크가 나간(LINKED·SENT) 리포트에만 있다 = 이미 보낸 게시물이다. 화면 「만들 때」(insights)와 만들기(reportCreate)는
 *    회수본을 빼지만(사람이 갱신본을 다시 만들 수 있게) 자동은 세야 한다 — 1014 #315 에서 맞췄다가 보낸 게시물에 초안이 또 생겨 되돌렸다.
 *  · 앱 매장이거나 협찬 매장으로 잡힌 게시물만. 매장 표에서 이름을 못 찾은 괄호는 사람이 정리해야 한다.
 *  · 매장은 잡혔는데 인스타 숫자를 못 읽은 15~16일차 게시물(성과 블라인드 등)은 만들지 않고 `manual` 로 돌려준다 —
 *    14일차 당일은 값이 막 안 찍혔을 수 있어 하루 기다린다(1209, manualTargets 의 graceDays) —
 *    워크플로가 「손으로 만들어 주세요」를 기획마다 한 번 올린다(1028, 10/13 한정쿠폰 8곳이 조용히 빠졌다).
 *
 * **스팟 제작 릴스(1210)** — Astro 스팟 건에 「게시된 릴스」(plan_id)가 이어진 것은 위 게시물 리포트 대신 스팟 리포트를 만든다:
 *  · 게시 7~9일차에 7일차, 14~16일차에 14일차 초안. 그날 숫자가 아직 없으면 내일로(waiting_spot).
 *  · 그 건 · 그날 리포트가 있으면(회수된 것 포함) 만들지 않는다. 보류 · 거절 건은 보지 않는다.
 *  · 스팟 건에 이어진 기획은 게시물 리포트 대상에서 뺀다 — 같은 릴스에 리포트가 두 갈래로 생기지 않게.
 *  · 메시지는 created 에 같이 담는다(워크플로가 그대로 #ops-partner 에 올린다). 부르는 사람은 그 건 담당.
 *
 * 14일차 #ops-partner 알림은 이 메시지 하나다(1008) — 백엔드의 「14일 경과」 알림을 여기로 합쳤다(reportAutoMessage.ts).
 */

const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const MIN_AGE = 14, MAX_AGE = 16;

export async function POST(req: Request) {
  const token = req.headers.get("x-cron-token");
  if (!plausibleCronToken(token)) return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  const base = process.env.NEXT_PUBLIC_API_URL;
  const check = await checkCronToken(base, token, todayKst());
  if (check === "denied") return NextResponse.json({ detail: "크론 토큰이 맞지 않습니다." }, { status: 403 });
  if (check === "unreachable") return NextResponse.json({ detail: "백엔드에 토큰을 확인하지 못했습니다 — 백엔드가 떠 있는지 보세요." }, { status: 502 });
  const svc = await mintServiceToken(base, token);
  if (!svc) return NextResponse.json({ detail: "백엔드가 자동 초안용 토큰을 내주지 않았습니다 — 백엔드가 이 길(auto-token)을 아는 버전인지 보세요." }, { status: 502 });

  const dry = new URL(req.url).searchParams.get("dry") === "1";
  // 부를 사람 — 워크플로가 저장소 변수 SLACK_PARTNER_REPORTERS 를 헤더로 넘긴다(1008). 비면 환경변수 · 기본값.
  const mentions = reporterMentions(req.headers.get("x-partner-reporters")?.trim() || undefined);
  const origin = originOf(req);

  return withServiceToken(svc, async () => {
    const list = await buildInsights();
    if (!list.papillon_reachable) return NextResponse.json({ detail: "Papillon 기획 목록을 읽지 못했습니다." }, { status: 502 });
    let reports: StoreReport[];
    try { reports = await listReports(); } catch { return NextResponse.json({ detail: "리포트 목록을 읽지 못했습니다." }, { status: 502 }); }

    // 스팟 건 — 못 읽으면(백엔드 · 토큰 범위) 스팟만 건너뛰고 게시물 리포트는 그대로 돈다
    const jobs = await fetchSpotJobs();
    const spotPlans = new Set((jobs ?? []).map((j) => j.plan_id).filter((x): x is number => typeof x === "number"));
    const due = list.insights.filter((i) => !spotPlans.has(i.plan_id) && (i.restaurant_id !== null || i.matched_by === "sponsor") && i.available && i.age_days !== null && i.age_days >= MIN_AGE && i.age_days <= MAX_AGE);
    const created: { id: string; text: string }[] = [];
    const wait: number[] = [];   // 14일차 숫자가 아직 없어 내일로 미룬 기획 번호
    const failed: { plan_id: number; detail: string }[] = [];
    let had = 0;
    const hasReport = (i: StoreInsight) => reports.some((x) => x.plan_id === i.plan_id && !isD7ReportToRefresh(x, i.store) && (i.restaurant_id !== null ? x.restaurant_id === i.restaurant_id : x.restaurant_id === null && normName(x.snapshot?.store?.name ?? "") === normName(i.store)));
    for (const i of due) {
      if (hasReport(i)) { had++; continue; }
      const rd = await fetchReportData(i.plan_id);
      if (!rd?.available || rd.day !== 14) { wait.push(i.plan_id); continue; }
      if (dry) { created.push({ id: `(dry) plan ${i.plan_id}`, text: "" }); continue; }
      const out = await createReportDraft({ restaurant_id: i.restaurant_id, store_name: i.restaurant_id === null ? i.store : undefined, plan_id: i.plan_id, actor: "Probe 자동" });
      if (!out.ok) { failed.push({ plan_id: i.plan_id, detail: out.detail }); continue; }
      created.push({ id: out.report.id, text: draftMessage(out.report, origin, mentions) });
    }
    const spot = jobs ? await autoSpot(jobs, origin, mentions, dry) : { created: [], waiting: [], failed: [], skipped: "스팟 건 목록을 읽지 못했습니다." };
    created.push(...spot.created);
    failed.push(...spot.failed);
    // 매장은 잡혔는데 숫자를 못 읽어 못 만든 14일차 게시물 — 손으로 만들어 달라는 메시지(1028). 한 번만 보내는 건 워크플로가 센다.
    const manual = manualTargets(list.insights.filter((i) => !spotPlans.has(i.plan_id)), hasReport, todayKst(), MIN_AGE, MAX_AGE).map((m) => ({ plan_id: m.plan_id, stores: m.stores.length, text: manualMessage(m, origin, mentions) }));
    return NextResponse.json({ dry, checked: list.insights.length, due: due.length, had_report: had, waiting_d14: wait, created, failed, manual,
      spot: { waiting: spot.waiting, ...(spot.skipped ? { skipped: spot.skipped } : {}) } }, { status: failed.length ? 207 : 200 });
  });
}

/**
 * 스팟 릴스 7일차 · 14일차 자동 초안 (1210).
 * 나이는 report-data 의 게시일(KST 날짜)로 센다 — 스팟만 사 가는 매장은 앱 매장 · 협찬 매장이 아니라 insights 에 없다.
 */
async function autoSpot(jobs: SpotJob[], origin: string, fallbackMentions: string, dry: boolean) {
  const created: { id: string; text: string }[] = [];
  const waiting: string[] = [];
  const failed: { plan_id: number; detail: string }[] = [];
  let reports: StoreReport[];
  try { reports = await listReports({ kind: "spot" }); } catch { return { created, waiting, failed, skipped: "스팟 리포트 목록을 읽지 못했습니다." }; }
  for (const job of jobs) {
    if (!job.plan_id || job.stage === "보류" || job.stage === "거절") continue;
    const posted = (await fetchReportData(job.plan_id))?.post?.posted_at ?? null;
    if (!posted) continue;   // 아직 안 올라갔거나 수집 전
    const age = Math.round((Date.parse(todayKst()) - Date.parse(posted.slice(0, 10))) / 86_400_000);
    for (const day of SPOT_DAYS) {
      if (age < day || age > day + 2) continue;
      // 회수된 것도 센다 — 사람이 이미 다뤘다(정기 리포트 자동과 같은 규칙)
      if (spotReportsOf(reports, job.id, day).length) continue;
      if (dry) { created.push({ id: `(dry) spot ${job.id} D${day}`, text: "" }); continue; }
      const out = await createSpotReport({ spot_id: job.id, day, actor: "Probe 자동", job });
      if (!out.ok) {
        // 그날 숫자가 아직 없음(409) — 정밀 수집이 찍은 뒤 내일 다시
        if (out.status === 409 && !out.report) waiting.push(`${job.id}:D${day}`);
        else if (!out.report) failed.push({ plan_id: job.plan_id, detail: `스팟 ${job.id} ${day}일차 — ${out.detail}` });
        continue;
      }
      reports.push(out.report);
      created.push({ id: out.report.id, text: spotDraftMessage(out.report, origin, job.owner ? reporterMentions(job.owner) : fallbackMentions) });
    }
  }
  return { created, waiting, failed, skipped: null as string | null };
}
