import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { deleteMonthlyReport, getMonthlyReport, patchMonthlyReport, ReportStoreError } from "@/lib/draft/reportStore";
import { storeMissing } from "@/lib/draft/storeMonthly";
import { monthlyFinalizeProblems } from "@/lib/draft/storeMonthlyRecord";

/**
 * Probe · 가게 월간 보고서 한 장 — 담당자용.
 *
 * POST { action: "finalize" }           승인 = 보냄(SENT). 그 순간 사장님 앱(파트너 모드) · 웹 점주 리포트에 보인다
 *                                       (백엔드가 사장님 화면 열쇠 view_token 을 채운다). 게시물 리포트의 finalize 와 같다.
 * POST { action: "revoke", reason }     보낸 것을 거둔다(REVOKED) — 사유 필수. 사장님 화면에서 사라지고, 다시 만들 수 있다.
 * DELETE                                초안만 지운다(다시 세서 새로 만들 때).
 *
 * 카톡으로 파일(PNG)을 보내는 일은 그대로다 — 미리보기 위 띠에서 받는다.
 */

async function load(id: string) {
  if (!id.startsWith("mon-")) return NextResponse.json({ detail: "가게 월간 보고서가 아닙니다." }, { status: 404 });
  try {
    return (await getMonthlyReport(id)) ?? NextResponse.json({ detail: "찾을 수 없습니다." }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ detail: e instanceof ReportStoreError ? e.message : "보고서를 읽지 못했습니다." }, { status: 502 });
  }
}

const fail = (e: unknown) =>
  NextResponse.json({ detail: e instanceof ReportStoreError ? e.message : "보고서를 저장하지 못했습니다." }, { status: e instanceof ReportStoreError && e.status < 500 ? e.status : 502 });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const { id } = await ctx.params;
  const cur = await load(id);
  if (cur instanceof NextResponse) return cur;
  const { action, reason } = (await req.json().catch(() => ({}))) as { action?: string; reason?: string };
  const who = (await actorName()) ?? "unknown";
  const now = new Date().toISOString();
  const bad = (detail: string, extra: object = {}) => NextResponse.json({ detail, ...extra }, { status: 409 });

  try {
    if (action === "finalize") {
      const problems = monthlyFinalizeProblems(cur, storeMissing);
      if (problems.length) return bad("승인할 수 없습니다.", { problems });
      const r = await patchMonthlyReport(id, { status: "SENT", approved_by: who, approved_at: now, sent_at: now });
      return r ? NextResponse.json({ report: r }) : NextResponse.json({ detail: "찾을 수 없습니다." }, { status: 404 });
    }
    if (action === "revoke") {
      if (cur.status !== "SENT" && cur.status !== "LINKED") return bad("보낸 보고서만 되돌릴 수 있습니다.");
      const why = (reason ?? "").trim().slice(0, 300);
      if (why.length < 2) return bad("되돌리는 사유를 적어 주세요.");
      const r = await patchMonthlyReport(id, {
        status: "REVOKED", revoked_at: now,
        snapshot: { ...cur.snapshot, undo: { reason: why, by: who, at: now } } as typeof cur.snapshot,
      });
      return r ? NextResponse.json({ report: r }) : NextResponse.json({ detail: "찾을 수 없습니다." }, { status: 404 });
    }
  } catch (e) {
    return fail(e);
  }
  return NextResponse.json({ detail: "알 수 없는 action" }, { status: 400 });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const { id } = await ctx.params;
  const cur = await load(id);
  if (cur instanceof NextResponse) return cur;
  if (cur.status !== "DRAFT") return NextResponse.json({ detail: "초안만 지울 수 있습니다. 보낸 보고서는 되돌리기로 거둡니다." }, { status: 409 });
  try {
    await deleteMonthlyReport(id);
  } catch (e) {
    return fail(e);
  }
  return new NextResponse(null, { status: 204 });
}
