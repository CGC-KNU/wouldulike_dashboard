import { NextRequest, NextResponse } from "next/server";
import { proxyBody, proxyGet } from "@/lib/apiProxy";

const bad = () => NextResponse.json({ detail: "코드가 올바르지 않아요." }, { status: 400 });

/** 나간 코드의 매장별 혜택 · 쿠폰함 쿠폰 수 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return bad();
  return proxyGet(`/api/dashboard/admin/issue-codes/${code.toUpperCase()}/benefits/`);
}

/** 혜택 고치기 { benefits: [{restaurant_id, title, subtitle}], password } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9]{1,20}$/.test(code)) return bad();
  return proxyBody("POST", `/api/dashboard/admin/issue-codes/${code.toUpperCase()}/benefits/`, await req.json().catch(() => ({})));
}
