import { NextRequest } from "next/server";
import { proxyBody } from "@/lib/apiProxy";

/** 허브 「사용한 소재」 기록(1211) — 추가 {id, channel, date?, note?} · 되돌리기 {undo: rid}. 백엔드 POST /api/hub/used/ 로 그대로 넘긴다 */
export async function POST(req: NextRequest) {
  return proxyBody("POST", "/api/hub/used/", await req.json().catch(() => ({})));
}
