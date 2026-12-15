import { NextRequest, NextResponse } from "next/server";
import { getAccessToken } from "@/lib/apiProxy";

/**
 * 허브 「설문 통계」(1215) — 지인용 혜택 설문 Worker 의 집계 전용 읽기(`GET /stats`)를 그대로 잇는다.
 *
 * 세틀라이트에는 서버 자격이 없다. 그래서 설문 관리 키도, 설문 주소(토큰)도 여기 두지 않는다 — 이 레포는 공개다.
 * 대신 **요청자의 로그인 토큰**을 그대로 넘기고, 설문 Worker 가 그 토큰을 백엔드 허브 읽기(관리자 · 마케팅만 200)에
 * 물어 본 뒤에만 집계를 준다. 아니면 Worker 는 404 를 낸다.
 *
 * 오는 것은 수 · 비율 · 평균과 문항 글뿐이다(응답자 줄 · id · 자유 글 원문 없음, 1~2명인 칸은 가려서 옴).
 * 본 서버 · 테스트 서버(가상 응답자) 둘 다 같은 주소의 `?env=prod|qa` 로 읽는다.
 *
 * `SURVEY_STATS_URL` 은 로컬에서 다른 곳(wrangler dev)을 볼 때만 쓴다 — 운영에는 없어도 된다.
 */
const STATS_URL = process.env.SURVEY_STATS_URL || "https://survey.wouldulike.kr/stats";
const HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const env = req.nextUrl.searchParams.get("env") === "qa" ? "qa" : "prod";
  const token = await getAccessToken();
  if (!token) return NextResponse.json({ detail: "로그인이 필요합니다." }, { status: 401, headers: HEADERS });
  try {
    const res = await fetch(`${STATS_URL}?env=${env}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
    if (res.status === 404) return NextResponse.json({ detail: "설문 통계를 볼 권한이 없습니다(관리자 · 마케팅 계정만)." }, { status: 403, headers: HEADERS });
    if (res.status === 503) return NextResponse.json({ detail: "서버가 깨어나는 중입니다 — 몇 초 뒤 다시 눌러 주세요.", waking: true }, { status: 503, headers: HEADERS });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.ok !== true) return NextResponse.json({ detail: `설문 서버가 ${res.status} 응답을 냈습니다.` }, { status: 502, headers: HEADERS });
    return NextResponse.json(body, { headers: HEADERS });
  } catch (e) {
    return NextResponse.json({ detail: `설문 서버에 연결하지 못했습니다: ${(e as Error).message}` }, { status: 502, headers: HEADERS });
  }
}
