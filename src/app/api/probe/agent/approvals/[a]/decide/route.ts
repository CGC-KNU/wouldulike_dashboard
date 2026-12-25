import { NextResponse } from "next/server";
import { proxyBody } from "@/lib/apiProxy";
import { agentId, NOT_FOUND, readAgentPost } from "@/lib/probe/agent";

/** 승인 · 거절 { decision, payload_hash } — 화면에 보인 내용의 해시를 같이 보내 다른 내용이 승인되지 않게 한다 */
export async function POST(req: Request, { params }: { params: Promise<{ a: string }> }) {
  const r = await readAgentPost(req, ["decision", "payload_hash"]);
  if ("denied" in r) return NextResponse.json(r.denied.body, { status: r.denied.status });
  const a = agentId((await params).a);
  if (!a) return NextResponse.json(NOT_FOUND.body, { status: NOT_FOUND.status });
  return proxyBody("POST", `/api/probe/agent/approvals/${a}/decide/`, r.body);
}
