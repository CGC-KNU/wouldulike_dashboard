import type { MonthlyStoreReport } from "./types";

/**
 * 가게 월간 보고서 초안을 **어느 매장부터 몇 곳** 만들지 — 순수 함수(테스트에서 그대로 부른다).
 */

export interface MonthlyCandidate {
  rid: number;
  name: string;
  /** 앱에 보이는 제휴 매장인가 — 아니면 사장님께 보낼 보고서가 아니다 */
  visible: boolean;
  /** 그 달 이미 있는 보고서 */
  record: Pick<MonthlyStoreReport, "id" | "status"> | null;
}

export interface MonthlyBatchPlan {
  /** 보낼 수 있는 매장 수(앱에 보이는 제휴 매장, 고른 매장이 있으면 그 안에서) */
  eligible: number;
  /** 이미 초안·보낸 것이 있어 건너뛴 수(이번 묶음 범위와 무관하게 전체) */
  had: number;
  todo: MonthlyCandidate[];
  /** 다음 묶음은 이 매장 번호 다음부터. null 이면 끝 */
  next_after: number | null;
}

export const MONTHLY_BATCH_LIMIT = 15;

export function planMonthlyBatch(
  all: MonthlyCandidate[],
  opts: { rids?: number[]; after?: number; limit?: number; redoRevoked?: boolean } = {}
): MonthlyBatchPlan {
  const picked = opts.rids?.length ? new Set(opts.rids) : null;
  const eligible = all.filter((c) => c.visible && (!picked || picked.has(c.rid))).sort((a, b) => a.rid - b.rid);
  const open = (c: MonthlyCandidate) => !c.record || (c.record.status === "REVOKED" && Boolean(opts.redoRevoked));
  const had = eligible.filter((c) => !open(c)).length;
  const rest = eligible.filter((c) => open(c) && (opts.after === undefined || c.rid > opts.after));
  const limit = Math.max(1, opts.limit ?? MONTHLY_BATCH_LIMIT);
  const todo = rest.slice(0, limit);
  return { eligible: eligible.length, had, todo, next_after: rest.length > limit ? todo[todo.length - 1].rid : null };
}
