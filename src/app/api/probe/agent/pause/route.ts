import { NextResponse } from "next/server";
import { proxyBody } from "@/lib/apiProxy";
import { readAgentPost } from "@/lib/probe/agent";

/** 멈추기 · 다시 시작 { paused } */
export async function POST(req: Request) {
  const r = await readAgentPost(req, ["paused"]);
  if ("denied" in r) return NextResponse.json(r.denied.body, { status: r.denied.status });
  return proxyBody("POST", "/api/probe/agent/pause/", r.body);
}
