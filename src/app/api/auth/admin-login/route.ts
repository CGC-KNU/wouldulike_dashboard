import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

/**
 * 2단계 로그인의 2단계 — 공용 관리자 아이디/비번.
 *
 * 신원은 1단계 카카오 로그인이 심어둔 httpOnly 쿠키에서 읽는다.
 * 클라이언트가 보낸 값을 쓰지 않는 이유 — 그러면 아무 kakao_id 나 넣어
 * 다른 사람 직무로 로그인할 수 있게 된다.
 *
 * 1222: 백엔드도 본문 kakao_id 를 믿지 않는다 — 백엔드 주소를 직접 부르면 이 라우트를 건너뛸 수 있었다.
 * 그래서 1단계가 받은 **앱 토큰**(pending_staff_token)을 Authorization 으로 실어 보내고,
 * 백엔드가 그 토큰의 카카오 계정으로 명단을 찾는다. kakao_id 는 같은 값이라 같이 보내 둔다.
 */
export async function POST(req: NextRequest) {
  const { username, password } = await req.json();

  if (!username || !password) {
    return NextResponse.json(
      { success: false, message: "아이디와 비밀번호를 입력해주세요." },
      { status: 400 }
    );
  }

  const cookieStore = await cookies();
  const pendingKakaoId = cookieStore.get("pending_kakao_id")?.value;
  const pendingStaffToken = cookieStore.get("pending_staff_token")?.value;

  if (!pendingKakaoId || !pendingStaffToken) {
    return NextResponse.json(
      {
        success: false,
        requiresKakao: true,
        message: "카카오 로그인을 먼저 완료해주세요.",
      },
      { status: 401 }
    );
  }

  const backendRes = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}/api/dashboard/auth/admin-login/`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pendingStaffToken}` },
      body: JSON.stringify({ username, password, kakao_id: pendingKakaoId }),
    }
  );

  if (!backendRes.ok) {
    const errBody = await backendRes.json().catch(() => ({}));
    return NextResponse.json(
      {
        success: false,
        message: errBody.message || "로그인에 실패했습니다.",
        requiresKakao: !!errBody.requires_kakao,
      },
      { status: backendRes.status }
    );
  }

  const body = await backendRes.json();
  const isProd = process.env.NODE_ENV === "production";

  cookieStore.set("access_token", body.access, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
  cookieStore.set("refresh_token", body.refresh, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 90,
  });
  // 관문을 통과했으니 대기 상태는 정리한다
  cookieStore.delete("pending_kakao_id");
  cookieStore.delete("pending_staff_token");

  return NextResponse.json({
    success: true,
    department: body.department,
    department_label: body.department_label,
    display_name: body.display_name,
  });
}
