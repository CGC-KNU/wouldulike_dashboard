import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { fetchPapillonMonths } from "@/lib/draft/papillon";
import { ReportStoreError, listReports } from "@/lib/draft/reportStore";
import { SPOT_DAYS, spotMissing, type SpotDay } from "@/lib/draft/spotReport";
import { createSpotReport, spotReportsOf } from "@/lib/draft/spotReportCreate";
import type { StoreReport } from "@/lib/draft/types";

/**
 * 스팟 제작 릴스 리포트 (1210) — Astro 스팟 건 화면이 쓴다.
 *
 * GET  ?spot_id=<id>[&candidates=1]  이 건의 7일차 · 14일차 리포트(가벼운 줄) + (candidates=1) 「게시된 릴스」로 고를 Papillon 릴스 기획
 * POST { spot_id, day: 7|14, force? }  지금 값으로 초안을 만든다. 같은 날 살아 있는 리포트가 있으면 409(force 면 새로)
 *
 * 문구 · 손 입력 · 승인 · 회수는 게시물 리포트와 같은 길(/api/probe/reports/<id>)이다 — 거기서 kind 로 나눈다.
 */

/** 화면에 필요한 것만 — 스냅샷(그림 포함)은 싣지 않는다 */
function row(r: StoreReport) {
  return {
    id: r.id, status: r.status, day: r.snapshot.spot?.day ?? null, title: r.title, created_at: r.created_at, created_by: r.created_by,
    approved_at: r.approved_at, measured_at: r.snapshot.report_data?.available ? r.snapshot.report_data.measured_at ?? null : null,
    manual: { non_follower_pct: r.snapshot.manual?.non_follower_pct ?? null, age: r.snapshot.manual?.age ?? null },
    missing: spotMissing(r),
  };
}

export async function GET(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const q = req.nextUrl.searchParams;
  const id = q.get("spot_id") ?? "";
  if (!id) return NextResponse.json({ detail: "spot_id 가 필요합니다." }, { status: 400 });
  let all: StoreReport[];
  try {
    all = await listReports({ kind: "spot" });
  } catch (e) {
    return NextResponse.json({ detail: e instanceof ReportStoreError ? e.message : "리포트를 읽지 못했습니다." }, { status: 502 });
  }
  const reports = spotReportsOf(all, id).map(row);
  if (q.get("candidates") !== "1") return NextResponse.json({ reports });
  // 「게시된 릴스」 후보 — 최근 3달 Papillon 릴스 기획, 최신부터
  const pap = await fetchPapillonMonths(3);
  const candidates = pap.plans
    .filter((p) => p.media_type === "reel")
    .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))
    .slice(0, 60)
    .map((p) => ({ id: p.id, topic: p.topic, scheduled_date: p.scheduled_date, status: p.status }));
  return NextResponse.json({ reports, candidates, papillon_reachable: pap.reachable });
}

export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const b = (await req.json().catch(() => ({}))) as { spot_id?: string | number; day?: number; force?: boolean };
  const day = Number(b.day) as SpotDay;
  if (!b.spot_id || !SPOT_DAYS.includes(day)) return NextResponse.json({ detail: "spot_id 와 day(7 또는 14)가 필요합니다." }, { status: 400 });
  const out = await createSpotReport({ spot_id: String(b.spot_id), day, force: Boolean(b.force), actor: (await actorName()) ?? "unknown" });
  if (!out.ok) return NextResponse.json({ detail: out.detail, report: out.report ? row(out.report) : undefined }, { status: out.status });
  return NextResponse.json({ report: row(out.report) }, { status: 201 });
}
