import { proxyGet } from "@/lib/apiProxy";

/** 허브 지역 · 학교 목록(1211 전국판) — 백엔드 `/api/hub/geo/`. hub_sync 가 올린 geo 문서(시도 · 학교 · 학과 · 출처 요약) */
export async function GET() {
  return proxyGet("/api/hub/geo/");
}
