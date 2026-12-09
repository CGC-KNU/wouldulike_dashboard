import { NextRequest } from "next/server";
import { proxyBody } from "@/lib/apiProxy";

/** 매장 묶음 새로 저장 { name, restaurant_ids } — 묶음 목록은 GET /issue-codes 에 같이 온다 */
export async function POST(req: NextRequest) {
  return proxyBody("POST", "/api/dashboard/admin/issue-codes/groups/", await req.json().catch(() => ({})));
}
