import { NextResponse } from "next/server";
import { fetchBackendJson } from "@/lib/draft/toolProxy";
import { remoteGet } from "@/lib/draft/remote";
import { requireTool } from "@/lib/draft/guard";
import type { BackendRestaurant, StoreOps } from "@/lib/draft/types";
import { isPreview, previewRestaurants } from "@/lib/draft/previewStores";

/**
 * Campaign 탭이 보드 매장과 맞춰 볼 세틀라이트 계약 매장 목록(1213).
 * 매장 본체(restaurants · 계약 끝난 곳 포함) + 운영값(캠퍼스 · 계약 끝) + 파트너 모드(연동 여부) 를 한 줄씩.
 * 못 읽으면 빈 목록 — 화면은 「세틀라이트 매장을 못 읽음」만 말하고 보드는 그대로 쓴다.
 */

export const dynamic = "force-dynamic";

export interface SatStore {
  restaurant_id: number;
  name: string;
  tier: string | null;
  is_affiliate: boolean;
  campus: string | null;
  contract_ends_on: string | null;
  mode: string | null;
}

export async function GET() {
  const deny = await requireTool("restaurants");
  if (deny) return NextResponse.json({ stores: [], available: false, reason: deny.status === 503 ? "down" : "denied" });

  const [backend, ops, modes] = await Promise.all([
    fetchBackendJson<{ restaurants?: BackendRestaurant[] }>("/api/dashboard/restaurants/", "include_inactive=1"),
    remoteGet<{ ops: StoreOps[] }>("/api/astro/stores/ops/"),
    remoteGet<{ modes: Record<string, string> }>("/api/astro/stores/partner-modes/"),
  ]);
  // 미리보기(ASTRO_PREVIEW=1, 로컬 전용)면 9/10 실측 스냅숏으로 화면만 돌려 본다
  const restaurants = backend?.restaurants ?? (isPreview() ? previewRestaurants() : null);
  if (!restaurants) return NextResponse.json({ stores: [], available: false, reason: "down" });
  const opsById = new Map((ops.ok ? ops.data?.ops ?? [] : []).map((o) => [o.id, o]));
  const modeById = modes.ok ? modes.data?.modes ?? {} : null;

  const stores: SatStore[] = restaurants.map((r) => {
    const o = opsById.get(r.restaurant_id);
    return {
      restaurant_id: r.restaurant_id,
      name: r.name,
      tier: r.tier,
      is_affiliate: r.is_affiliate !== false,
      campus: o?.campus || r.campus || null,
      contract_ends_on: o?.contract_ends_on ?? null,
      // 모드 조회가 없는(배포 전) 백엔드면 null — 화면은 연동 뱃지만 빼고 보여 준다
      mode: modeById ? modeById[String(r.restaurant_id)] ?? "미연동" : null,
    };
  });
  return NextResponse.json({ stores, available: true }, { headers: { "Cache-Control": "no-store" } });
}
