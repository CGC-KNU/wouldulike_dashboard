import { NextRequest } from "next/server";
import { proxyBody } from "@/lib/apiProxy";

/** 쿠폰 발급 2차 비밀번호 바꾸기 { current, new } */
export async function POST(req: NextRequest) {
  return proxyBody("POST", "/api/dashboard/admin/issue-codes/password/", await req.json().catch(() => ({})));
}
