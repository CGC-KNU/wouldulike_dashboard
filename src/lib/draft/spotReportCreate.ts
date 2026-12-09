import { embedImage } from "./coverImage";
import { fetchBackendJson } from "./toolProxy";
import { fetchReportData } from "./papillon";
import { ReportStoreError, createReport, listReports } from "./reportStore";
import { normalizeSpotStage, type SpotJob } from "./spot";
import { spotSummary, type SpotDay } from "./spotReport";
import type { PlanDetail } from "@/app/dashboard/admin/satellite/types";
import type { ReportManual, ReportSnapshot, StoreReport } from "./types";

/**
 * 스팟 제작 릴스 리포트 만들기 (1210) — Astro 스팟 건 화면의 「만들기」와 7일차 · 14일차 자동 초안(/api/probe/reports/auto)이 같이 쓴다.
 *
 * 어느 릴스인지는 스팟 건의 plan_id(「게시된 릴스」)가 정한다. 숫자는 report-data?day=7|14 — 그날 제때 잰 값만.
 * 14일차는 같은 건의 7일차 리포트에 굳힌 팔로워 수 · 손 입력값을 가져와 나란히 놓는다(Rev.4 「7일차 값 보관」).
 * 7일차 리포트가 없으면 팔로워 수만 백엔드 기록에서 다시 읽고, 손 입력 비교는 빠진다.
 */

export type SpotCreateOutcome =
  | { ok: true; report: StoreReport }
  | { ok: false; status: number; detail: string; report?: StoreReport };

/** 스팟 건 목록 — 백엔드(자동 초안이면 서비스 토큰)에서 */
export async function fetchSpotJobs(): Promise<SpotJob[] | null> {
  const d = await fetchBackendJson<{ spots?: SpotJob[] }>("/api/astro/spots/", undefined, true);
  return d?.spots ? d.spots.map(normalizeSpotStage) : null;
}

/** 이 건 · 이 날의 살아 있는 리포트(회수 안 된 것) — 최신 것부터 */
export function spotReportsOf(all: StoreReport[], jobId: string, day?: SpotDay): StoreReport[] {
  return all
    .filter((r) => r.kind === "spot" && r.snapshot?.spot?.job_id === jobId && (day === undefined || r.snapshot.spot.day === day))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
const live = (r: StoreReport) => r.status !== "REVOKED";

/** 스냅샷을 굳힌다. manual 은 부르는 쪽이 넘긴다(새로 만들 때는 없음 · 다시 읽을 때는 그대로) */
export async function buildSpotSnapshot(job: SpotJob, day: SpotDay, d7Report: StoreReport | null, manual: ReportManual | null): Promise<{ snapshot: ReportSnapshot } | { error: string; status: number }> {
  if (!job.plan_id) return { error: "스팟 건에 「게시된 릴스」가 이어져 있지 않습니다. Astro 스팟 제작에서 먼저 고르세요.", status: 400 };
  const [rd, detail] = await Promise.all([
    fetchReportData(job.plan_id, day),
    fetchBackendJson<PlanDetail>(`/api/satellite/plans/${job.plan_id}/detail/`),
  ]);
  if (!rd) return { error: "인스타그램 수치를 읽지 못했습니다 (백엔드 연결 확인).", status: 502 };
  if (!rd.available) return { error: rd.reason ?? `게시 ${day}일차 숫자가 아직 없습니다.`, status: 409 };

  let d7: NonNullable<ReportSnapshot["spot"]>["d7"] = null;
  if (day === 14) {
    const kept = d7Report?.snapshot.spot?.followers ?? null;
    const followers = kept ?? (await fetchReportData(job.plan_id, 7))?.account ?? null;
    d7 = { followers, manual: d7Report?.snapshot.manual ?? null };
  }
  // 릴스 표지 — 백엔드가 방금 새로 받은 썸네일 주소를 지금 파일째 담는다(메타 주소는 며칠이면 죽는다)
  const cover = await embedImage(rd.post?.thumb_url ?? null);
  return {
    snapshot: {
      store: { name: job.name, campus: null, in_app: job.restaurant_id !== null },
      post: {
        plan_id: job.plan_id, topic: detail?.topic ?? job.name,
        posted_at: rd.post?.posted_at ?? null, permalink: rd.post?.permalink ?? null, format: rd.post?.format ?? null,
        caption: rd.post?.caption ?? detail?.caption ?? null, cover_url: cover, owner_name: detail?.owner_name ?? null, co_stores: 1,
      },
      as_of: new Date().toISOString(),
      basis: day === 14 ? "D14" : "D7",
      age_days: day,
      collecting: false,
      metrics: [],
      cohort_note: null,
      app: null,
      report_data: rd,
      manual,
      spot: { job_id: job.id, day, product: job.product, followers: rd.account ?? null, d7 },
    },
  };
}

export async function createSpotReport(input: { spot_id: string; day: SpotDay; actor: string; force?: boolean; job?: SpotJob }): Promise<SpotCreateOutcome> {
  const job = input.job ?? (await fetchSpotJobs())?.find((s) => s.id === input.spot_id);
  if (!job) return { ok: false, status: 404, detail: "스팟 건을 찾을 수 없습니다 (백엔드 연결 확인)." };
  let all: StoreReport[];
  try {
    all = await listReports({ kind: "spot" });
  } catch (e) {
    return fail(e, "리포트를 읽지 못했습니다.");
  }
  const existing = spotReportsOf(all, job.id, input.day).find(live);
  if (existing && !input.force) return { ok: false, status: 409, detail: `이 건의 ${input.day}일차 리포트가 이미 있습니다 (${existing.status}).`, report: existing };
  const d7Report = input.day === 14 ? spotReportsOf(all, job.id, 7).find(live) ?? null : null;

  const built = await buildSpotSnapshot(job, input.day, d7Report, null);
  if ("error" in built) return { ok: false, status: built.status, detail: built.error };
  const now = new Date().toISOString();
  try {
    const report = await createReport({
      id: `rep-${Date.now()}`,
      token: null, restaurant_id: job.restaurant_id, plan_id: job.plan_id!, kind: "spot", status: "DRAFT",
      title: `${job.name} 스팟 릴스 ${input.day}일차 리포트`,
      summary: spotSummary(built.snapshot),
      // 글은 그릴 때 숫자로 만든다(spotText) — 여기 담지 않는다
      interpretation: [], proposals: [],
      snapshot: built.snapshot,
      created_by: input.actor, created_at: now, approved_by: null, approved_at: null, linked_at: null, sent_at: null, revoked_at: null,
      views: { count: 0, first_at: null, last_at: null },
    });
    return { ok: true, report };
  } catch (e) {
    return fail(e, "리포트를 저장하지 못했습니다.");
  }
}

function fail(e: unknown, fallback: string): SpotCreateOutcome {
  if (e instanceof ReportStoreError) return { ok: false, status: e.status >= 500 ? 502 : e.status, detail: e.message };
  return { ok: false, status: 502, detail: fallback };
}
