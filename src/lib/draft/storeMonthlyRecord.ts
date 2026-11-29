import type { Json } from "./storeMonthly";
import type { MonthlyStoreReport } from "./types";

/**
 * 가게 월간 보고서를 **매장 리포트 저장소에 싣는** 순수 함수들 — 테스트에서 그대로 부른다(`next/*` 를 안 문다).
 *
 * 숫자 모으기는 storeMonthlyReport.ts, 양식은 storeMonthly.ts · storeMonthlyTemplate.ts 가 이미 한다.
 * 여기서는 그 결과를 저장소 한 줄(MonthlyStoreReport)로 굳히고, 자동 초안 알림 문장과 화면 상태를 만든다.
 */

/** 매장·달당 하나 — `mon-<매장>-<YYYYMM>`. 자동이 몇 번 돌아도, 사람이 다시 눌러도 같은 칸이다(백엔드가 409). */
export function monthlyReportId(rid: number, period: string): string {
  return `mon-${rid}-${period.replace("-", "")}`;
}

/** "2026-10" → "10월" */
export const monthLabel = (period: string) => `${Number(period.slice(5, 7))}월`;

export function monthlyTitle(storeName: string, period: string): string {
  return `${storeName} ${monthLabel(period)} 가게 월간 보고서`.slice(0, 120);
}

/** 지금 숫자로 초안 한 장. 양식 JSON 을 그대로 굳힌다 — 나중에 다시 세면 탈퇴한 학생만큼 숫자가 줄 수 있다. */
export function monthlyDraft(input: {
  rid: number;
  storeName: string;
  period: string;
  data: Json;
  warnings: string[];
  actor: string;
  now: string;
}): MonthlyStoreReport {
  const summary = typeof input.data.summary === "string" ? input.data.summary : "";
  return {
    id: monthlyReportId(input.rid, input.period),
    token: null,
    restaurant_id: input.rid,
    plan_id: 0,
    kind: "monthly",
    status: "DRAFT",
    title: monthlyTitle(input.storeName, input.period),
    summary,
    interpretation: [],
    proposals: [],
    snapshot: {
      store: { name: input.storeName, restaurant_id: input.rid },
      period: input.period,
      data: input.data,
      warnings: input.warnings,
      built_at: input.now,
    },
    created_by: input.actor,
    created_at: input.now,
    approved_by: null,
    approved_at: null,
    linked_at: null,
    sent_at: null,
    revoked_at: null,
    views: { count: 0, first_at: null, last_at: null },
  };
}

/** Probe 화면 한 줄의 상태 — 회수본은 「없음」과 같다(다시 만들 수 있다). */
export type MonthlyRowState = "none" | "draft" | "sent";

export function monthlyRowState(r: Pick<MonthlyStoreReport, "status"> | undefined | null): MonthlyRowState {
  if (!r || r.status === "REVOKED") return "none";
  return r.status === "DRAFT" ? "draft" : "sent";
}

/**
 * #ops-partner 에 올릴 한 메시지 — 그 달 초안을 만든 매장들. 게시물 리포트처럼 매장마다 올리지 않는다(한 번에 수십 곳이다).
 * 매장 숫자는 싣지 않는다 — 채널 캡처 한 장이 동종 매장 비교 자료가 된다(Probe 월간 탭과 같은 이유).
 */
export function monthlyAutoMessage(opts: {
  period: string;
  created: { id: string; name: string }[];
  skippedEmpty: number;
  origin: string;
  mentions: string;
}): string {
  const names = opts.created.map((c) => c.name).filter(Boolean);
  const shown = names.slice(0, 30);
  const more = names.length - shown.length;
  return [
    `:calendar: *${monthLabel(opts.period)} 가게 월간 보고서 초안* — ${opts.created.length}곳`,
    `• ${shown.join(" · ")}${more > 0 ? ` 외 ${more}곳` : ""}`,
    ...(opts.skippedEmpty ? [`• 그 달 앱 기록이 없어 만들지 않은 매장 ${opts.skippedEmpty}곳`] : []),
    `${opts.mentions ? `${opts.mentions} — ` : ""}*Probe 에서 확인하고 승인해 주세요.* 승인하면 사장님 앱(파트너 모드)·웹에 바로 보입니다.`,
    `• <${opts.origin}/dashboard/admin?tab=probe-reports&rtab=monthly|가게 월간 보고서 열기>`,
  ].join("\n");
}

/** 승인 전 검사 — 굳힌 양식에 그 달 이야기가 있는가(storeMissing)와 같은 기준을 저장된 스냅샷에 건다. */
export function monthlyFinalizeProblems(r: Pick<MonthlyStoreReport, "status" | "snapshot">, missing: (data: Json) => string[]): string[] {
  if (r.status !== "DRAFT") return ["초안만 승인할 수 있습니다."];
  return missing(r.snapshot.data as Json);
}
