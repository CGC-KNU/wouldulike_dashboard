import { NextRequest } from "next/server";
import { proxyBody, proxyGet } from "@/lib/apiProxy";

/** 허브 「앱에 보이기」 스위치(1228) — 앱은 백엔드 `/api/config/app/` 의 features.damoa 로 읽는다. 보기는 팀, 바꾸기는 관리자, 켤 때는 2차 비밀번호까지(12/29) — 둘 다 백엔드가 거른다. */
export async function GET() {
  return proxyGet("/api/hub/damoa/app/");
}

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { on?: unknown; password?: unknown };
  return proxyBody("PUT", "/api/hub/damoa/app/", { on: b.on, password: b.password });
}
