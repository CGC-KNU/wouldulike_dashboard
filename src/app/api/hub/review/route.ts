import { NextRequest } from "next/server";
import { proxyBody } from "@/lib/apiProxy";

/** 허브 승인 · 반려(1209) — 백엔드에 쌓이고, 다음 바퀴에 민열님 맥 hub 가 가져가 반영한다 */
export async function POST(req: NextRequest) {
  return proxyBody("POST", "/api/hub/review/", await req.json().catch(() => ({})));
}
