import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { bulkNoticeText, parseBulkNotice } from "@/lib/draft/bulkNotice";
import { notifyPartnerOps } from "@/lib/slack";

/** 메인 「오늘 할 일」에서 여러 매장을 한 번에 처리한 뒤 슬랙 글 하나 (1226). 데이터는 건드리지 않는다 — 처리는 매장별 API 가 `?quiet=1` 로 이미 했다. */
export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const n = parseBulkNotice(await req.json().catch(() => null));
  if (!n) return NextResponse.json({ detail: "알림 내용이 올바르지 않습니다." }, { status: 400 });
  return NextResponse.json({ sent: await notifyPartnerOps(bulkNoticeText(n, (await actorName()) ?? "unknown")) });
}
