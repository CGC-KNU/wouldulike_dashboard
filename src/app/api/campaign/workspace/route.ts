import { NextResponse } from "next/server";

/**
 * 연간 캠페인 보드(아윤) 공유 DB 중계 — 세틀라이트 Campaign 탭(1213).
 *
 * 정본은 아윤의 Supabase. 원본 사이트(https://ayun-jeong.github.io/wouldulike-campaign/)와 **같은 RPC · 같은 모양**으로 읽고 쓴다.
 *   GET  → RPC {changes: null}  = 지금 워크스페이스 {revision, campaigns, stores}
 *   PUT  → RPC {changes: <워크스페이스 전체>} — revision 이 어긋나면 409 를 그대로 돌려준다(화면이 다시 읽고 재시도)
 * DB 주소 · 공개 키는 원본 페이지의 <meta name="campaign-db"> 에서 읽는다 — 아윤이 바꾸면 따라간다.
 * 브라우저 직호출도 되지만(CORS 열림) 키를 화면 코드에 박지 않으려고 여기서 중계한다. 로그인 쿠키는 미들웨어가 본다.
 */

export const dynamic = "force-dynamic";

const BOARD_URL = process.env.CAMPAIGN_BOARD_URL || "https://ayun-jeong.github.io/wouldulike-campaign/";
let conf: { db: string; key: string; at: number } | null = null;

async function config(): Promise<{ db: string; key: string }> {
  const envDb = process.env.CAMPAIGN_BOARD_DB_URL;
  const envKey = process.env.CAMPAIGN_BOARD_PUBLIC_KEY;
  if (envDb && envKey) return { db: envDb.replace(/\/$/, ""), key: envKey };
  if (conf && Date.now() - conf.at < 3600_000) return conf;
  const html = await (await fetch(BOARD_URL, { cache: "no-store" })).text();
  const tag = html.match(/<meta[^>]+name="campaign-db"[^>]*>/)?.[0] ?? "";
  const db = tag.match(/content="([^"]+)"/)?.[1];
  const key = tag.match(/data-public-key="([^"]+)"/)?.[1];
  if (!db || !key) throw new Error("보드 설정(campaign-db)을 읽지 못했습니다.");
  conf = { db: db.replace(/\/$/, ""), key, at: Date.now() };
  return conf;
}

async function rpc(changes: unknown): Promise<NextResponse> {
  let c: { db: string; key: string };
  try {
    c = await config();
  } catch (e) {
    return NextResponse.json({ detail: (e as Error).message }, { status: 502 });
  }
  let res: Response;
  try {
    res = await fetch(`${c.db}/rest/v1/rpc/campaign_public_workspace`, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", apikey: c.key },
      body: JSON.stringify({ changes }),
    });
  } catch {
    return NextResponse.json({ detail: "공유 DB 연결을 확인해 주세요." }, { status: 502 });
  }
  if (res.status === 409) return NextResponse.json({ detail: "팀원이 먼저 저장했습니다." }, { status: 409 });
  if (!res.ok) return NextResponse.json({ detail: "공유 DB 연결을 확인해 주세요.", status: res.status }, { status: res.status >= 500 ? 502 : res.status });
  return NextResponse.json(await res.json(), { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return rpc(null);
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as { revision?: unknown; campaigns?: unknown; stores?: unknown } | null;
  if (!body || typeof body.revision !== "number" || !Array.isArray(body.campaigns) || !Array.isArray(body.stores)) {
    return NextResponse.json({ detail: "워크스페이스 모양이 아닙니다." }, { status: 400 });
  }
  return rpc(body);
}
