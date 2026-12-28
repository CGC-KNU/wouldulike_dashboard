import { NextRequest, NextResponse } from "next/server";
import { appendDraftItem, readDraft } from "@/lib/draft/store";
import { seedActivities } from "@/lib/draft/seed";
import type { Activity, Lead } from "@/lib/draft/types";
import { requireTool } from "@/lib/draft/guard";
import { seedLeads } from "@/lib/draft/seed";
import { patchDraftItem } from "@/lib/draft/store";
import { remoteGet, remoteSend } from "@/lib/draft/remote";
import { isDoneKind, kstDay } from "@/lib/draft/doneLog";

/**
 * 활동 기록 — 메모·전화·카톡·미팅·방문.
 *
 * 제휴 매장 소통이 전부 카톡이라 자동 수집이 안 된다(2026-09-09 확인). 그래서 최소한
 * "입력이 한 번의 클릭도 없이 되게" 만드는 데 집중한다. 입력기는 상시 펼쳐져 있고,
 * 여기는 그 한 줄을 받는 자리다.
 */

const KEY = "astro_activities";

export async function GET(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const type = req.nextUrl.searchParams.get("target_type");
  const id = req.nextUrl.searchParams.get("target_id");
  /** 오늘 끝낸 매장 일만 — 홈이 자주 읽으므로 기록 전체(연락 내용 포함)를 내려보내지 않는다 (1228) */
  const done = req.nextUrl.searchParams.get("done") === "1";
  const today = kstDay(new Date().toISOString());
  const pick = (l: Activity[]) => (done ? l.filter((a) => a.target_type === "store" && isDoneKind(a.kind) && kstDay(a.created_at) === today) : l);
  const search = type && id ? `target_type=${encodeURIComponent(type)}&target_id=${encodeURIComponent(id)}` : undefined;
  const r = await remoteGet<{ activities: Activity[] }>("/api/astro/activities/", search);
  if (r.handled && r.ok) return NextResponse.json({ activities: pick(r.data?.activities ?? []), draft: false });
  // 못 읽은 것을 「오늘 끝낸 일이 없다」로 내려보내지 않는다
  if (done && r.handled) return NextResponse.json({ detail: "기록을 읽지 못했습니다." }, { status: 503 });
  let list = readDraft<Activity[]>(KEY, seedActivities);
  if (type && id) list = list.filter((a) => a.target_type === type && a.target_id === id);
  return NextResponse.json({ activities: pick(list), draft: true });
}

export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const body = (await req.json()) as Partial<Activity>;
  if (!body.body?.trim() || !body.target_id) {
    return NextResponse.json({ detail: "내용과 대상이 필요합니다." }, { status: 400 });
  }
  const r = await remoteSend<{ activity: Activity }>("POST", "/api/astro/activities/", body);
  if (r.handled) {
    if (!r.ok) return NextResponse.json(r.data ?? { detail: "기록하지 못했습니다." }, { status: r.status });
    return NextResponse.json({ activity: r.data!.activity, draft: false }, { status: 201 });
  }

  const created = appendDraftItem<Activity>(KEY, seedActivities, {
    target_type: body.target_type ?? "store",
    target_id: String(body.target_id),
    kind: body.kind ?? "메모",
    body: body.body.trim(),
    author: body.author ?? "unknown",
    created_at: new Date().toISOString(),
  });
  // 후보에 기록을 남기면 그것도 '접촉'이다 — 방치 카운터를 되돌린다
  if (created.target_type === "lead") {
    patchDraftItem<Lead>("astro_leads", seedLeads, created.target_id, { last_touch_at: created.created_at });
  }
  return NextResponse.json({ activity: created, draft: true }, { status: 201 });
}
