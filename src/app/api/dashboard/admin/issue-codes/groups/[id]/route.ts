import { NextRequest, NextResponse } from "next/server";
import { proxyBody, proxyDelete } from "@/lib/apiProxy";

/** 매장 묶음 바꾸기(PATCH { name, restaurant_ids }) · 지우기(DELETE) */
const ID = /^g[0-9a-f]{10}$/;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ detail: "묶음을 찾을 수 없어요." }, { status: 404 });
  return proxyBody("PATCH", `/api/dashboard/admin/issue-codes/groups/${id}/`, await req.json().catch(() => ({})));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ detail: "묶음을 찾을 수 없어요." }, { status: 404 });
  return proxyDelete(`/api/dashboard/admin/issue-codes/groups/${id}/`);
}
