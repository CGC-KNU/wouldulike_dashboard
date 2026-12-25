import { proxyGet } from "@/lib/apiProxy";

/** Probe 에이전트 현황 — 맥 상태 · 맡긴 일 · 승인 · 제언. 누가 볼 수 있는지는 백엔드가 정한다(한 사람) */
export async function GET() {
  return proxyGet("/api/probe/agent/");
}
