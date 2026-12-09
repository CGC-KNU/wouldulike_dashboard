import { fetchBackendJson, fetchBackendResult } from "./toolProxy";
import { normName } from "./sheet";
import type { ContentPlan, PostPerformance, Sponsorship } from "@/app/dashboard/admin/satellite/types";
import type { ReportData } from "./types";

/**
 * Papillon(마케팅) ↔ Astro/Probe 연결점.
 *
 * Papillon 은 매장 ID 를 모른다. 협찬은 `store_name`, 콘텐츠 기획은 `topic` 에 매장 이름이 글자로 들어간다.
 * 그래서 연결은 **이름 정규화 매칭**(sheet.ts 의 normName — 공백·괄호·지점명 제거)이다.
 * 정확한 FK 는 백엔드에 `Sponsorship.restaurant`/`ContentPlan.restaurant` 가 생겨야 한다(권장 반영사항에 적음).
 *
 * 백엔드를 못 읽으면 `reachable:false` 로 돌려준다. 빈 배열을 "홍보한 적 없음"으로 읽지 않게 하기 위해서다.
 */

export interface PapillonSlice {
  reachable: boolean;
  sponsorships: Pick<Sponsorship, "id" | "store_name" | "shoot_datetime" | "status" | "status_label" | "shoot_owner_name">[];
  plans: Pick<ContentPlan, "id" | "topic" | "scheduled_date" | "status" | "media_type" | "pipeline_stage_label" | "owner_name">[];
}

interface PlansResp { plans?: ContentPlan[]; sponsorships?: Sponsorship[] }

/** 최근 N 개월치 기획·협찬을 한 번에 읽는다 (월 단위 API 라 달마다 한 번). */
export async function fetchPapillonMonths(months = 3): Promise<{ reachable: boolean; plans: ContentPlan[]; sponsorships: Sponsorship[] }> {
  const now = new Date();
  const calls = Array.from({ length: months }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    return fetchBackendJson<PlansResp>("/api/satellite/plans/", `year=${d.getFullYear()}&month=${d.getMonth() + 1}`);
  });
  const results = await Promise.all(calls);
  if (results.every((r) => r === null)) return { reachable: false, plans: [], sponsorships: [] };
  const plans = new Map<number, ContentPlan>();
  const sps = new Map<number, Sponsorship>();
  for (const r of results) {
    for (const p of r?.plans ?? []) plans.set(p.id, p);
    for (const s of r?.sponsorships ?? []) sps.set(s.id, s);
  }
  return { reachable: true, plans: [...plans.values()], sponsorships: [...sps.values()] };
}

/** 짧은 이름 바로 뒤에 붙어도 되는 조사 — 「난탄에서」 「핵밥이랑」 */
const PARTICLE = /^(의|에서|에|은|는|이|가|을|를|과|와|도|랑|이랑|만)$/;
const WORD_SPLIT = /[\s()（）[\]{}·,./!?~'"「」『』<>|:;+&#@-]+/;

/**
 * 매장 이름이 글자 안에 들어 있는지.
 * 짧은 이름(지점명을 뗀 뒤 2자 이하 — 「난탄 경대북문점」 → 난탄)은 글자 속에서 찾으면 오탐이 많아 **낱말로** 들어 있을 때만 본다
 * (제목 전체가 그 이름 · 띄어 쓴 낱말 · 낱말 + 조사). 1123 전에는 제목 전체가 같을 때만 봐서
 * 「난탄 …」 게시물이 매장 리포트 목록에도, 인스타 추이 「제휴 매장」에도 안 잡혔다(민찬 1123).
 */
export function mentions(text: string, storeName: string): boolean {
  const n = normName(storeName);
  if (!n) return false;
  const t = normName(text);
  if (n.length > 2) return t.includes(n);
  if (t === n) return true;
  return text.split(WORD_SPLIT).some((w) => {
    const k = normName(w);
    return k === n || (k.startsWith(n) && PARTICLE.test(k.slice(n.length)));
  });
}

export function sliceForStore(all: Awaited<ReturnType<typeof fetchPapillonMonths>>, storeName: string): PapillonSlice {
  return {
    reachable: all.reachable,
    sponsorships: all.sponsorships
      .filter((s) => mentions(s.store_name, storeName) || mentions(storeName, s.store_name))
      .sort((a, b) => b.shoot_datetime.localeCompare(a.shoot_datetime))
      .map(({ id, store_name, shoot_datetime, status, status_label, shoot_owner_name }) => ({ id, store_name, shoot_datetime, status, status_label, shoot_owner_name })),
    plans: all.plans
      .filter((p) => mentions(p.topic, storeName))
      .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))
      .map(({ id, topic, scheduled_date, status, media_type, pipeline_stage_label, owner_name }) => ({ id, topic, scheduled_date, status, media_type, pipeline_stage_label, owner_name })),
  };
}

/**
 * Probe 는 **14일차끼리** 견준다(1009 민찬 — 평소 범위 · 가운데 값 · 순위 · 다음 제안 조건). Papillon 화면은 7일차 그대로다.
 * 백엔드 performance `?day=` (#128 부터, 그 전 백엔드는 무시하고 7일차를 준다).
 */
export const PROBE_COMPARE_DAY = 14;

/**
 * 성과 + 못 읽은 이유. 403 은 세틀라이트 블라인드 규칙(리드가 아니면 본인 기획만) — "아직 발행 전"(404)과 다르다.
 * Probe(리포트 스냅샷 · 게시물 목록)만 부른다 — 그래서 14일차로 부른다.
 */
export type PerformanceResult = { perf: PostPerformance | null; denied: boolean; notPublished: boolean };

export async function fetchPerformance(planId: number): Promise<PerformanceResult> {
  const r = await fetchBackendResult<PostPerformance>(`/api/satellite/plans/${planId}/performance/`, `day=${PROBE_COMPARE_DAY}`);
  return { perf: r.data, denied: r.status === 403, notPublished: r.status === 404 };
}

/** 백엔드 bulk 응답 — 기획마다 단건 performance 와 같은 상태 · 본문 (백엔드 #234) */
export interface PerformanceBulkResp {
  compare_day?: number;
  results?: Record<string, { status: number; code?: string; data?: PostPerformance }>;
}

/**
 * bulk 응답을 기획마다 단건 결과(fetchPerformance 모양)로 바꾼다.
 * 응답이 낯설면(비교 일차가 다르거나 기획이 빠짐) null — 부르는 쪽이 단건으로 돌아간다.
 */
export function readPerformanceBulk(resp: PerformanceBulkResp | null, planIds: number[]): Map<number, PerformanceResult> | null {
  if (!resp?.results || resp.compare_day !== PROBE_COMPARE_DAY) return null;
  const out = new Map<number, PerformanceResult>();
  for (const id of planIds) {
    const r = resp.results[String(id)];
    if (!r) return null;
    out.set(id, { perf: r.status === 200 ? r.data ?? null : null, denied: r.status === 403, notPublished: r.status === 404 });
  }
  return out;
}

/** 백엔드가 한 번에 받는 기획 수 (PERFORMANCE_BULK_MAX) */
const BULK_MAX = 50;

/**
 * 여러 기획 성과를 한 요청으로 (1210). 기획마다 부르던 30번이 일꾼 4개를 다 붙잡았다.
 * bulk 를 못 읽으면(배포 전 백엔드 · 일시 오류) 예전처럼 기획마다 부른다 — 결과는 같다.
 */
export async function fetchPerformanceMany(planIds: number[]): Promise<Map<number, PerformanceResult>> {
  const ids = [...new Set(planIds)];
  if (!ids.length) return new Map();
  if (ids.length <= BULK_MAX) {
    const r = await fetchBackendResult<PerformanceBulkResp>("/api/satellite/plans/performance/bulk/", `ids=${ids.join(",")}&day=${PROBE_COMPARE_DAY}`);
    const read = r.status === 200 ? readPerformanceBulk(r.data, ids) : null;
    if (read) return read;
  }
  const out = new Map<number, PerformanceResult>();
  await Promise.all(ids.map(async (id) => out.set(id, await fetchPerformance(id))));
  return out;
}

// ── 제휴식당 표시 "(… 포함)" ─────────────────────────────────────────────
//
// 마케팅팀 약속(아윤님 0916): 제휴식당 큐레이션 콘텐츠는 제목 끝 괄호에 "(정든밤 포함)" 처럼 적는다.
// 백엔드 #ops-partner 알림(satellite/services/partner_content.py)이 같은 규칙으로 게시물을 고른다 —
// 규칙을 바꾸면 둘 다 바꾼다. 슬랙에서 "7일 경과" 가 울린 게시물이 Probe 에도 떠야 한다.
const PARTNER_RE = /[(（]\s*([^()（）]*?)\s*포함\s*[)）]/g;
const GENERIC = new Set(["", "제휴식당", "제휴 식당", "제휴매장", "제휴 매장", "파트너", "파트너매장", "파트너 매장"]);

/** 리포트 양식이 쓰는 한 벌 — 성과와 같은 블라인드 규칙이라 못 읽으면 null */
export async function fetchReportData(planId: number, day?: 7 | 14): Promise<ReportData | null> {
  // day — 그날 제때 잰 값만 (스팟 리포트 7일차 · 14일차, 백엔드 1210). 없으면 있는 것 중 늦은 날.
  const r = await fetchBackendResult<ReportData>(`/api/satellite/plans/${planId}/report-data/`, day ? `day=${day}` : undefined);
  return r.data;
}

export function isPartnerContent(topic: string | null | undefined): boolean {
  return new RegExp(PARTNER_RE.source).test(topic ?? "");
}

/**
 * 제목에 매장 이름이 없는 여러 매장 유료 제휴 게시물(1021) — 「한정쿠폰 주 매장 쿠폰 혜택」은 8곳을 한 게시물에 담는다.
 * 제목은 마케팅팀 것이라 건드리지 않고 여기서 제목 앞부분으로 매장을 묶는다. 앱에 있는 곳은 앱 매장으로, 없는 곳은 협찬 매장으로 올라간다.
 */
const FIXED_PLAN_STORES: { titleStart: string; stores: string[] }[] = [
  { titleStart: "한정쿠폰주매장쿠폰혜택", stores: ["핵밥", "라라더", "쌈마이닭쌈밥", "스톡홀름샐러드", "혜화문식당", "진갈매기", "다이와스시", "주비 두루 향기롭다"] },
];

export function fixedPlanStores(topic: string | null | undefined): string[] {
  const t = normName(topic ?? "");
  return FIXED_PLAN_STORES.find((f) => t.startsWith(f.titleStart))?.stores ?? [];
}

const SPONSOR_TITLE = /^\s*(.+?)\s*협찬\s*$/;

/**
 * 앱 매장 표에 없는 **협찬 매장**(1001 — 교동후추처럼 협찬만 하고 앱엔 안 들어온 곳).
 * 제목에 Papillon 협찬 기록의 매장 이름이 들어 있으면 그 이름, 없으면 제목이 「<매장> 협찬」 꼴일 때 그 앞부분.
 * 앱 매장과 맞는 게시물은 그쪽이 먼저라 이걸 부르지 않는다.
 */
export function sponsorStores(topic: string | null | undefined, sponsorships: Pick<Sponsorship, "store_name">[]): string[] {
  const t = topic ?? "";
  const fixed = fixedPlanStores(t);
  if (fixed.length) return fixed;
  const named = [...new Set(sponsorships.map((s) => s.store_name.trim()).filter((n) => n && mentions(t, n)))];
  if (named.length) return named;
  const m = SPONSOR_TITLE.exec(t);
  return m ? [m[1]] : [];
}

/** 괄호 안에서 읽은 매장 이름들. 못 읽으면 빈 목록 — 그래도 제휴식당 콘텐츠다. */
export function partnerNames(topic: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (topic ?? "").matchAll(PARTNER_RE)) {
    for (const part of m[1].split(/[,·/]| 및 /)) {
      const name = part.trim();
      if (name && !GENERIC.has(name)) out.push(name);
    }
  }
  return out;
}
