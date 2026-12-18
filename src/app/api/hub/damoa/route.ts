import { proxyGet } from "@/lib/apiProxy";

/**
 * 허브 「다모아」 메모(1218) — 백엔드 `/api/hub/damoa/`(AdminConfig hub:damoa). 앱 혜택 탭 목업 옆 「설계 근거 · 확인할 것 · 고민할 것」.
 * 읽기만 한다 — 고치는 곳은 허브 정본의 `hub.py damoa notes …`(봇 입구)와 구맥의 하루 1번 슬랙 갱신.
 */
export async function GET() {
  return proxyGet("/api/hub/damoa/");
}
