import { NextResponse } from "next/server";
import { proxyBody } from "@/lib/apiProxy";
import { agentId, NOT_FOUND, readAgentPost } from "@/lib/probe/agent";

/** 맡긴 일 취소 {} */
export async function POST(req: Request, { params }: { params: Promise<{ n: string }> }) {
  const r = await readAgentPost(req, []);
  if ("denied" in r) return NextResponse.json(r.denied.body, { status: r.denied.status });
  const n = agentId((await params).n);
  if (!n) return NextResponse.json(NOT_FOUND.body, { status: NOT_FOUND.status });
  return proxyBody("POST", `/api/probe/agent/jobs/${n}/cancel/`, r.body);
}
