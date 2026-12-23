import { proxyGet } from "@/lib/apiProxy";

/** 리브라 제언(1121 업무 대시보드 문서의 advice) — 백엔드 `/api/astro/workboard/`(AdminConfig home:workboard). 리브라가 1시간마다 채우고(core/advice.py) 화면은 읽기만 */
export async function GET() {
  return proxyGet("/api/astro/workboard/");
}
