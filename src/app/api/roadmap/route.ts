import { proxyGet } from "@/lib/apiProxy";

/** 유스타티아 로드맵(1216) — 백엔드 `/api/astro/roadmap/`(AdminConfig home:roadmap). 정본은 리브라, 화면은 읽기만 */
export async function GET() {
  return proxyGet("/api/astro/roadmap/");
}
