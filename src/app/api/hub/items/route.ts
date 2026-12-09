import { proxyGet } from "@/lib/apiProxy";

/** 허브(1209) — 백엔드 `/api/hub/items/`. 민열님 맥 hub 가 올린 마지막 스냅샷 + 화면에서 누른 승인 · 반려 */
export async function GET() {
  return proxyGet("/api/hub/items/");
}
