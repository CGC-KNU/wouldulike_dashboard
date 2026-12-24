import { NextRequest } from "next/server";
import { proxyBody, proxyGet } from "@/lib/apiProxy";

/** 허브 「다모아」 목업 파일(1224) — 백엔드 `hub:damoa:mock`. 제휴 매장 이름 · 사진이 들어 있어 이 저장소(공개)에 두지 않는다. 읽기는 팀, 바꾸기는 관리자(백엔드가 거른다). */
export async function GET() {
  return proxyGet("/api/hub/damoa/mock/");
}

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; gz?: unknown };
  return proxyBody("PUT", "/api/hub/damoa/mock/", { name: b.name, gz: b.gz });
}
