import { NextRequest } from "next/server";
import { proxyBody, proxyGet } from "@/lib/apiProxy";

/**
 * Aether 「쿠폰 코드 발급」 — 백엔드 /api/dashboard/admin/issue-codes/ 프록시.
 * 관리자 확인 · 쿠폰 발급 2차 비밀번호 확인은 백엔드가 한다(이 저장소는 공개라 비밀번호를 여기 두지 않는다).
 */
export async function GET() {
  return proxyGet("/api/dashboard/admin/issue-codes/");
}

export async function POST(req: NextRequest) {
  return proxyBody("POST", "/api/dashboard/admin/issue-codes/", await req.json().catch(() => ({})));
}
