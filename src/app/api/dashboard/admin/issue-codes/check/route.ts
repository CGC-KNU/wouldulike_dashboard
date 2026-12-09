import { NextRequest } from "next/server";
import { proxyGet } from "@/lib/apiProxy";

/** 새 쿠폰 코드를 쓸 수 있는지(이미 있는 코드 · 친구초대 코드와 겹침) */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code") ?? "";
  return proxyGet("/api/dashboard/admin/issue-codes/check/", new URLSearchParams({ code }).toString());
}
