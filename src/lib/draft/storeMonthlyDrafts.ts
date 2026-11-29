import { createMonthlyReport, listMonthlyReports, patchMonthlyReport, ReportStoreError } from "./reportStore";
import { buildStoreMonthlyReport, memoActivityReader, StoreReportError, type StoreActivityReader } from "./storeMonthlyReport";
import { storeMissing } from "./storeMonthly";
import { monthlyDraft, monthlyReportId } from "./storeMonthlyRecord";
import { planMonthlyBatch, type MonthlyCandidate } from "./storeMonthlyPlan";
import { fetchBackendJson } from "./toolProxy";
import type { MonthlyStoreReport } from "./types";

/**
 * 가게 월간 보고서 **초안 만들기** — 담당자의 「만들기」(POST /api/probe/monthly-reports)와 매달 자동(/monthly-reports/auto)이 같이 쓴다.
 *
 * 앱에 보이는 제휴 매장마다 그 달 숫자를 굳혀 초안(DRAFT)으로 싣는다. 승인은 사람이 한다(Probe 월간 탭).
 *  · 이미 초안·보낸 것이 있는 매장은 건너뛴다. 되돌린(REVOKED) 것은 사람이 「다시 만들기」를 누를 때만 새 숫자로 덮는다.
 *  · 그 달 앱 기록이 하나도 없는 매장은 만들지 않는다(storeMissing) — 빈 종이가 사장님께 가면 안 된다.
 *  · 한 번에 `limit` 곳까지만 — 서버 함수 시간(60초) 안에 끝내려고. `after` 로 이어서 부른다(매장 번호 순).
 */

export interface MonthlyDraftResult {
  period: string;
  eligible: number;
  had: number;
  created: { id: string; name: string }[];
  empty: { rid: number; name: string }[];
  failed: { rid: number; detail: string }[];
  /** 다음에 이어서 부를 매장 번호. null 이면 끝 */
  next_after: number | null;
}

interface BackendStore { restaurant_id: number; name: string; is_affiliate?: boolean | null; hidden_from_app?: boolean }

const CONCURRENCY = 4;

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

export async function makeMonthlyDrafts(opts: {
  period: string;
  actor: string;
  rids?: number[];
  after?: number;
  limit?: number;
  /** 되돌린 보고서를 새 숫자로 다시 만든다 — 사람이 고른 매장(rids)일 때만 */
  redoRevoked?: boolean;
  readActivity?: StoreActivityReader;
}): Promise<MonthlyDraftResult> {
  const stores = (await fetchBackendJson<{ restaurants?: BackendStore[] }>("/api/dashboard/restaurants/"))?.restaurants;
  if (!stores) throw new ReportStoreError(502, "매장 목록을 읽지 못했습니다 (백엔드 연결 확인).");
  const existing = await listMonthlyReports(opts.period);
  const byId = new Map(existing.map((r) => [r.id, r]));

  const candidates: MonthlyCandidate[] = stores.map((s) => ({
    rid: s.restaurant_id, name: s.name, visible: s.is_affiliate !== false && !s.hidden_from_app,
    record: byId.get(monthlyReportId(s.restaurant_id, opts.period)) ?? null,
  }));
  const plan = planMonthlyBatch(candidates, { rids: opts.rids, after: opts.after, limit: opts.limit, redoRevoked: opts.redoRevoked });

  const read = opts.readActivity ?? memoActivityReader();
  const out: MonthlyDraftResult = { period: opts.period, eligible: plan.eligible, had: plan.had, created: [], empty: [], failed: [], next_after: plan.next_after };
  const now = new Date().toISOString();

  await pool(plan.todo, CONCURRENCY, async (c) => {
    try {
      const built = await buildStoreMonthlyReport({ rid: c.rid, period: opts.period, readActivity: read });
      if (storeMissing(built.data).length) { out.empty.push({ rid: c.rid, name: built.storeName }); return; }
      const draft = monthlyDraft({ rid: c.rid, storeName: built.storeName, period: opts.period, data: built.data, warnings: built.warnings, actor: opts.actor, now });
      if (c.record?.status === "REVOKED") {
        // 되돌린 칸을 새 숫자로 덮는다 — id 가 매장·달로 정해져 있어 새로 만들 수 없다. 사장님 화면 열쇠(view_token)는 그대로다.
        const fields: Partial<MonthlyStoreReport> = {
          status: "DRAFT", title: draft.title, summary: draft.summary, snapshot: draft.snapshot,
          created_by: draft.created_by, created_at: draft.created_at,
          approved_by: null, approved_at: null, linked_at: null, sent_at: null, revoked_at: null,
        };
        await patchMonthlyReport(c.record.id, fields);
      } else {
        await createMonthlyReport(draft);
      }
      out.created.push({ id: draft.id, name: built.storeName });
    } catch (e) {
      if (e instanceof StoreReportError && e.status === 409) { out.empty.push({ rid: c.rid, name: c.name }); return; }
      out.failed.push({ rid: c.rid, detail: e instanceof Error ? e.message : "알 수 없는 오류" });
    }
  });
  out.created.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return out;
}
