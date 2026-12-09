import { NextRequest, NextResponse } from "next/server";
import { proxyBody } from "@/lib/apiProxy";

/** 쿠폰 코드 입력 닫기 { password } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return NextResponse.json({ detail: "코드가 올바르지 않아요." }, { status: 400 });
  return proxyBody("POST", `/api/dashboard/admin/issue-codes/${code.toUpperCase()}/close/`, await req.json().catch(() => ({})));
}
