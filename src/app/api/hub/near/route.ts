import { NextRequest, NextResponse } from "next/server";
import { proxyGet } from "@/lib/apiProxy";
import { SPOTS } from "@/app/dashboard/admin/hub/damoaCalc";

/**
 * 허브 「다모아」 목업의 「내 주변 혜택」(1218) — 견본 자리 몇 곳의 좌표로 앱 공개 읽기(`/api/hub/app/items/?lat=&lng=`)를 불러
 * 항목마다 가까운 매장(near_store: 지점 이름 · 거리)을 받는다. 좌표는 여기 정해 둔 견본 자리만 — 임의 좌표는 받지 않는다.
 */
export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("spot") ?? "";
  const spot = SPOTS.find((s) => s.key === key);
  if (!spot) return NextResponse.json({ detail: "spot 은 " + SPOTS.map((s) => s.key).join(" · ") + " 중 하나여야 합니다." }, { status: 400 });
  return proxyGet("/api/hub/app/items/", `lat=${spot.lat}&lng=${spot.lng}`);
}
