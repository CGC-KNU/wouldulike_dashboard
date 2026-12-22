import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

/** 손님 앱 토큰 → 점주 토큰. 점주가 아니거나 백엔드가 거절하면 null. */
async function exchangeForOwnerToken(appAccess: string): Promise<{ access: string; refresh?: string } | null> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/dashboard/auth/app-token/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: appAccess }),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as { is_owner?: boolean; access?: string; refresh?: string };
    if (!res.ok || !data.is_owner || !data.access) {
      console.warn("[kakao/route] owner token exchange failed:", res.status);
      return null;
    }
    return { access: data.access, refresh: data.refresh };
  } catch (e) {
    console.error("[kakao/route] owner token exchange error:", e);
    return null;
  }
}

export async function POST(req: NextRequest) {
  const { code, redirect_uri, onboard, join } = (await req.json()) as { code?: string; redirect_uri?: string; onboard?: boolean; join?: boolean };

  if (!code) {
    return NextResponse.json({ success: false, message: "code missing" }, { status: 400 });
  }

  // 코드 교환은 **여기서 먼저** 한다.
  // 백엔드도 code 를 받지만 교환에 자기 환경변수의 redirect_uri(운영 주소)를 쓴다 (accounts/views.py:297).
  // localhost·프리뷰에서 받은 코드는 그 교환이 거절되고, **카카오는 실패한 교환에도 코드를 소모한다** —
  // 백엔드에 먼저 보냈다가 실패하면 우리가 다시 교환할 코드가 없다 (0921 실측, KOE320).
  // 그래서 인가 요청 때 쓴 redirect_uri 로 여기서 교환하고, 백엔드에는 access_token 을 넘긴다 (같은 뷰 291행이 받는다).
  // 교환이 안 되면(예: client_secret 요구) 예전처럼 code 를 그대로 넘긴다.
  let payload: Record<string, string> = { code };
  if (redirect_uri && process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID) {
    const form = new URLSearchParams({ grant_type: "authorization_code", client_id: process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID, redirect_uri, code });
    if (process.env.KAKAO_CLIENT_SECRET) form.set("client_secret", process.env.KAKAO_CLIENT_SECRET);
    try {
      const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" }, body: form, cache: "no-store" });
      const tok = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string; error_code?: string };
      if (tokenRes.ok && tok.access_token) payload = { access_token: tok.access_token };
      else console.error("[kakao/route] self exchange failed → code 로 폴백:", tok.error_code ?? tok.error ?? tokenRes.status, "(redirect_uri:", redirect_uri, ")");
    } catch (e) {
      console.error("[kakao/route] self exchange error → code 로 폴백:", e);
    }
  }

  const backendRes = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}/api/auth/kakao`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );

  if (!backendRes.ok) {
    const errBody = await backendRes.text();
    console.error("[kakao/route] backend login failed:", errBody);
    return NextResponse.json(
      { success: false, message: "카카오 로그인 실패" },
      { status: 401 }
    );
  }

  const body = await backendRes.json();
  const access: string = body.token?.access ?? body.access;
  const is_owner: boolean = body.is_owner ?? false;
  const is_staff_account: boolean = body.is_staff_account ?? false;
  const kakaoId: number | undefined = body.user?.kakao_id;

  const cookieStore = await cookies();

  // 공용 입점 신청(1026)에서 온 로그인 — 사장님 카카오 계정의 **앱 토큰**만 따로 쥐고 신청 화면으로 돌아간다.
  // 대시보드 세션(access_token)은 만들지 않는다: 이 사람은 아직 어느 매장의 점주도 아니고, 신청은 백엔드가 이 토큰으로 직접 받는다.
  // 직원 카카오 계정이어도 관리자 2단계로 보내지 않는다(본인 가게를 신청하는 길이라).
  if (join) {
    cookieStore.set("join_token", access, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 60 * 60 * 24, path: "/" });
    return NextResponse.json({ success: false, join: true });
  }

  // 온보딩 링크에서 온 로그인은 **점주로 들어가는 길**이다. 직원 계정이어도 관리자 2단계로 보내지 않는다 —
  // 그 관문은 대시보드 접근용이고, 여기서 필요한 건 그 매장의 점주 세션이다 (`api/onboard/[token]/session` 이 임시 PIN 으로 만든다).
  // 사장님 역할 카카오 계정 없이 온보딩을 끝까지 시험하려고 연 길이다. 대시보드 권한은 이 경로로 생기지 않는다.
  if (onboard) {
    cookieStore.set("pending_token", access, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 30,
    });
    return NextResponse.json({ success: false, requiresPinVerification: true, onboard: true });
  }

  // 내부 구성원(대시보드 명단)이면 2단계 — 공용 관리자 아이디/비번으로 넘긴다.
  // 여기서는 아직 access_token 을 심지 않는다. 관문을 통과해야 세션이 생긴다.
  if (is_staff_account && kakaoId != null) {
    cookieStore.set("pending_kakao_id", String(kakaoId), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 15,
    });
    // 2단계에서 백엔드가 신원을 이 앱 토큰으로 확인한다(1222) — 본문 kakao_id 만으로는 더 이상 로그인되지 않는다.
    // 세션(access_token)이 아니다: 관문을 통과하기 전까지는 대시보드를 못 연다.
    cookieStore.set("pending_staff_token", access, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 15,
    });
    return NextResponse.json({
      success: false,
      requiresAdminAuth: true,
      staff: body.staff ?? null,
    });
  }

  if (is_owner) {
    // 카카오 로그인이 주는 토큰은 **손님 앱 토큰**이다 — is_owner·restaurant_id 클레임이 없다.
    // 백엔드는 0925(ba6df18)부터 /api/astro/ 등 사내 도구 길에서 이 토큰을 401 로 거절하므로,
    // 그대로 쿠키에 심으면 재로그인한 점주만 데이터 조회가 전부 실패한다 (PIN 첫 인증은 verify-owner 가
    // 점주 토큰을 줘서 멀쩡했다). 그래서 여기서 점주 토큰으로 교환해서 심는다.
    // 매장이 여럿이면 백엔드가 가장 최근에 인증한 매장으로 연다.
    const owner = await exchangeForOwnerToken(access);
    if (owner) {
      cookieStore.set("access_token", owner.access, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
      });
      if (owner.refresh) {
        cookieStore.set("refresh_token", owner.refresh, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 90,
        });
      }
      return NextResponse.json({ success: true });
    }
    // 교환이 안 되면 **일반 토큰을 세션으로 쓰지 않는다** (쓰면 로그인은 된 듯한데 화면이 빈다).
    // PIN 인증으로 넘기면 verify-owner 가 점주 토큰을 준다 — 이미 연결된 매장이면 PIN 으로 다시 들어온다.
  }

  // 신규 / 미인증 → pending_token 세팅 후 PIN 인증 유도
  cookieStore.set("pending_token", access, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 30,
  });

  return NextResponse.json({ success: false, requiresPinVerification: true });
}
