import { NextResponse } from "next/server";
import { proxyBody } from "@/lib/apiProxy";
import { readAgentPost } from "@/lib/probe/agent";

/** 일 맡기기 { client_key, kind, repo, ask } — 같은 client_key 는 백엔드가 한 번만 만든다 */
export async function POST(req: Request) {
  const r = await readAgentPost(req, ["client_key", "kind", "repo", "ask"]);
  if ("denied" in r) return NextResponse.json(r.denied.body, { status: r.denied.status });
  return proxyBody("POST", "/api/probe/agent/jobs/", r.body);
}
