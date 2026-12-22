/**
 * 쿠폰 코드 발급 ← 세틀라이트 Campaign 보드 (1222).
 *
 * 캠페인 하나를 고르면 발급 창을 그 캠페인으로 채운다:
 *   · 쿠폰 이름      = 캠페인명
 *   · 이번 코드 전용 혜택 = 참여 매장마다 보드에 적은 「쿠폰 혜택」(혜택) · 「사용 조건」(비고)
 *   · 혜택 칸이 빈 매장  = 평소 한정쿠폰이 있으면 그것으로 대상에 넣고, 없으면 「혜택 없음」으로 알린다
 *   · 입력 기간          = 캠페인 시작일 00:00 ~ 종료일 23:59 (이미 시작한 캠페인은 지금부터)
 * 보드 매장 → 앱 매장 짝짓기는 보드 화면과 같은 규칙(matchSat)이고, 후보는 발급 창이 받은 제휴 매장(pool · others)뿐이다.
 * 보드는 고치지 않는다 — 읽기만 한다.
 */

import { matchSat, stageOf, todayKst, type BoardCampaign, type BoardStore, type SatStore } from "@/app/dashboard/admin/campaign/campaignApi";

export interface PrefillStore {
  restaurant_id: number;
  name: string;
  campus: string;
  /** 평소 한정쿠폰(pool)에 있는 매장이면 그 내용 */
  usual: { benefit: string; benefit_subtitle?: string } | null;
}

export interface CampaignPrefill {
  title: string;
  /** 캠페인명이 쿠폰 이름 칸보다 길어 잘랐는지 */
  titleCut: boolean;
  custom: { restaurant_id: number; title: string; subtitle: string }[];
  /** 혜택 칸이 비었지만 평소 한정쿠폰이 있어 그대로 대상에 넣는 매장 */
  picked: number[];
  /** 앱 제휴 매장에서 못 찾은 보드 매장 이름 */
  missing: string[];
  /** 찾았지만 혜택 칸도 평소 한정쿠폰도 없어 못 넣은 매장 이름 */
  noBenefit: string[];
}

/** 불러올 수 있는 캠페인 — 지운 것 · 끝난 것 · 매장 없는 것은 뺀다. 시작이 이른 순 */
export function pickableCampaigns(campaigns: BoardCampaign[], today = todayKst()): BoardCampaign[] {
  return campaigns
    .filter((c) => !c.deleted && c.links.length > 0 && stageOf(c, today) !== "종료")
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, "ko"));
}

export function campaignPrefill(c: BoardCampaign, boardStores: BoardStore[], stores: PrefillStore[], titleMax: number): CampaignPrefill {
  // matchSat 은 세틀라이트 매장 모양을 받는다 — 발급 창 매장은 모두 제휴 매장이다
  const cands: SatStore[] = stores.map((s) => ({
    restaurant_id: s.restaurant_id, name: s.name, tier: null, is_affiliate: true, campus: s.campus || null, contract_ends_on: null, mode: null,
  }));
  const byId = new Map(stores.map((s) => [s.restaurant_id, s]));
  const name = (c.name ?? "").trim();
  const out: CampaignPrefill = { title: name.slice(0, titleMax), titleCut: name.length > titleMax, custom: [], picked: [], missing: [], noBenefit: [] };
  const seen = new Set<number>();

  for (const l of c.links) {
    const b = boardStores.find((s) => s.id === l.storeId);
    if (!b) continue;
    const hit = matchSat(b, cands);
    if (!hit) { out.missing.push(b.name); continue; }
    if (seen.has(hit.restaurant_id)) continue;
    seen.add(hit.restaurant_id);
    const coupon = String(l.coupon ?? "").trim();
    const cond = String(l.conditions ?? "").trim();
    const app = byId.get(hit.restaurant_id)!;
    if (coupon) out.custom.push({ restaurant_id: hit.restaurant_id, title: coupon, subtitle: cond });
    else if (app.usual) out.picked.push(hit.restaurant_id);
    else out.noBenefit.push(app.name);
  }
  return out;
}

/**
 * 캠페인 기간 → 입력 기간(datetime-local 값). now 는 같은 꼴(「YYYY-MM-DDTHH:mm」)의 지금.
 * 시작일이 지났으면 지금부터 연다 — 지난 시각으로 열면 예약 안내가 헷갈린다. 날짜가 이상하거나 이미 끝났으면 null.
 */
export function campaignWindow(c: Pick<BoardCampaign, "start" | "end">, now: string): { start: string; end: string; fromNow: boolean } | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(c.start ?? "") || !day.test(c.end ?? "")) return null;
  const end = `${c.end}T23:59`;
  const fromNow = `${c.start}T00:00` < now;
  const start = fromNow ? now : `${c.start}T00:00`;
  return end > start ? { start, end, fromNow } : null;
}
