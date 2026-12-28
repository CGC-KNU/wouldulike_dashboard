import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isPreview } from "@/lib/draft/previewStores";
import { koyebRead } from "@/lib/draft/koyeb";

/**
 * 미리보기 모드(`ASTRO_PREVIEW=1`)에서는 백엔드 계정 없이도 화면을 돌려볼 수 있게
 * 전권 관리자를 흉내 낸다. **운영에서는 절대 켜지 않는다** — 이 플래그가 없으면
 * 아래 코드는 실행되지 않고 예전과 똑같이 백엔드가 최종 판정한다.
 */
const PREVIEW_ME = {
  username: "preview",
  display_name: "미리보기",
  department: "SUPERADMIN",
  department_label: "슈퍼관리자",
  satellite_role: "LEAD",
  is_superadmin: true,
  is_admin: true,
  is_marketing: true,
  account_id: null,
  kakao_id: null,
  permissions: {
    can_restaurants: true,
    can_content: true,
    can_marketing: true,
    can_satellite: true,
  },
};

/** 이 함수가 뜬 뒤 첫 요청인가 — 배포 직후 첫 접속만 실패하는 까닭을 가르려고 남긴다(1228) */
let served = 0;

export async function GET() {
  const nth = ++served, t0 = Date.now(), trace: string[] = [];
  /** 여러 번 물었거나 늦었거나 실패했을 때만 한 줄. 백엔드 결과와 시간뿐이고 계정이나 토큰은 없다 */
  const log = (end: string) => {
    if (end !== "ok" || trace.length > 1 || Date.now() - t0 > 3000) console.warn(`[admin/me] ${end} ${Date.now() - t0}ms, 함수 뜬 지 ${Math.round(process.uptime())}초, ${nth}번째 요청, 백엔드: ${trace.join(" / ")}`);
  };
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value ?? "";

  if (process.env.NEXT_PUBLIC_API_URL) {
    try {
      const res = await koyebRead(`${process.env.NEXT_PUBLIC_API_URL}/api/dashboard/admin/me/`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }, { trace });
      // 백엔드가 '거부'(401/403)한 건 백엔드가 없는 것과 다르다 — 미리보기로 승격하지 않는다.
      if (res.ok || res.status === 401 || res.status === 403 || !isPreview()) {
        const denied = res.status === 401 || res.status === 403;
        // 거부는 본문이 비었거나 JSON 이 아니어도 거부다
        const body = await (denied ? res.json().catch(() => ({})) : res.json());
        log(res.ok || denied ? "ok" : `실패 ${res.status}`);
        return NextResponse.json(body, { status: res.status });
      }
    } catch (e) {
      if (!isPreview()) {
        log("실패");
        return NextResponse.json(
          { detail: `백엔드에 연결하지 못했습니다: ${(e as Error).message}`, tried: trace },
          { status: 502 }
        );
      }
    }
  }

  if (isPreview()) return NextResponse.json(PREVIEW_ME);
  return NextResponse.json({ detail: "백엔드 URL이 설정되지 않았습니다." }, { status: 502 });
}
