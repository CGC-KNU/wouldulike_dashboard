import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendUrl, getAccessToken, passthrough } from "@/lib/apiProxy";
import { koyebFetch } from "@/lib/draft/koyeb";
import { isPreview } from "@/lib/draft/previewStores";
import { applyOp, normalize, OpError, PEOPLE, type Op, type Road } from "@/lib/teamroad";
import { fromDesk, runDesk, type DeskAnswer, type DeskView } from "@/lib/teamroadDesk";
import { sampleRoad } from "@/lib/teamroadSample";

/**
 * 팀 로드맵(1228) — 백엔드 `/api/astro/teamroad/` → 리브라 데스크 장부.
 * 누구인지 · 권한 · 금액 검사는 백엔드가 한다. 여기서는 모양만 바꾸고, 여러 칸을 고치면 차례로 보낸다.
 * 답은 늘 { road, added? } 또는 { detail, road? }. 중간에 막히면 거기까지 된 모습을 같이 돌려준다.
 */
export const dynamic = "force-dynamic";
const PATH = "/api/astro/teamroad/";

const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
/** 미리보기 저장소 — 이 컴퓨터의 서버 메모리에만 있다. 미리보기 로그인이 아니면 쓰이지 않는다 */
const box = globalThis as unknown as { __teamroad?: Road };
async function previewing(): Promise<boolean> {
  return isPreview() && Boolean((await cookies()).get("access_token")?.value.endsWith(".preview"));
}
const as = (r: Road, who: string | null): Road => {
  const name = who && PEOPLE.includes(who) ? who : "민열", boss = name === "민열";
  return { ...r, me: { name, boss, preview: true }, appr: boss ? r.appr : [], appr_n: r.appr.length };
};

async function call(path: string, body?: unknown): Promise<Response> {
  return koyebFetch(backendUrl(path), {
    method: body === undefined ? "GET" : "POST", cache: "no-store",
    headers: { Authorization: `Bearer ${await getAccessToken()}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function view(): Promise<{ road: Road | null; res: Response }> {
  const res = await call(PATH);
  return { res, road: res.ok ? normalize(fromDesk((await res.clone().json()) as DeskView)) : null };
}
const down = (e: unknown) => NextResponse.json({ detail: `백엔드에 연결하지 못했습니다: ${(e as Error).message}` }, { status: 502 });

export async function GET(req: NextRequest) {
  if (await previewing()) return NextResponse.json({ road: as((box.__teamroad ??= sampleRoad(today())), req.nextUrl.searchParams.get("as")) });
  try {
    const { road, res } = await view();
    return road ? NextResponse.json({ road }) : res.ok ? NextResponse.json({ detail: "로드맵을 읽지 못했습니다." }, { status: 502 }) : passthrough(res);
  } catch (e) { return down(e); }
}

export async function POST(req: NextRequest) {
  const op = (await req.json().catch(() => null)) as Op | null;
  if (!op?.op) return NextResponse.json({ detail: "무엇을 고칠지 없습니다." }, { status: 400 });
  if (await previewing()) {
    const who = req.nextUrl.searchParams.get("as"), base = (box.__teamroad ??= sampleRoad(today()));
    try {
      const { road, added } = applyOp({ ...base, me: as(base, who).me }, op);
      box.__teamroad = road;
      return NextResponse.json({ road: as(road, who), added });
    } catch (e) {
      if (!(e instanceof OpError)) throw e;
      return NextResponse.json({ detail: e.message, road: as(base, who) }, { status: 400 });
    }
  }
  try {
    let failed: Response | null = null, added: string | undefined, why = "";
    try {
      const out = await runDesk(op, async () => {
        const v = await view();
        if (!v.road) throw new Refused(v.res);
        return v.road;
      }, async (c): Promise<DeskAnswer & { res: Response }> => {
        const res = await call(`${PATH}${c.act}/`, c.body), d = (await res.clone().json().catch(() => ({}))) as { id?: string; rev?: number };
        return { ok: res.ok, status: res.status, id: d.id, rev: d.rev, res };
      });
      added = out.added; failed = out.failed?.res ?? null;
    } catch (e) {
      if (e instanceof Refused) return passthrough(e.res);
      if (!(e instanceof OpError)) throw e;
      why = e.message;
    }
    const after = await view().catch(() => null), road = after?.road ?? null;
    if (why) return NextResponse.json({ detail: why, ...(road ? { road } : {}) }, { status: 400 });
    if (failed) {
      const p = await passthrough(failed), d = (await p.json()) as { detail?: string; error?: string };
      return NextResponse.json({ detail: d.detail ?? d.error ?? "고치지 못했습니다.", ...(road ? { road } : {}) }, { status: p.status });
    }
    return NextResponse.json({ road, added });
  } catch (e) { return down(e); }
}
/** 읽기가 거절됨 — 백엔드 답을 그대로 올린다 */
class Refused extends Error { constructor(readonly res: Response) { super("refused"); } }
