import { reportStatus } from "@/lib/owner/presentation";
import { cookies } from "next/headers";
import { IconExternalLink } from "@tabler/icons-react";
import { listMyReports } from "@/lib/draft/reportStore";
import type { PartnerHomeData } from "../PartnerHome";

/**
 * 리포트 — 월간 A4 한 장 (파트너 뷰 탭, 민열님 0919).
 *
 * 리포트 본문은 Probe 가 만들고 공개 링크(/r/<token>)로 카톡으로 보낸다. 점주가 여기서 볼 수 있는 건
 * **첫 리포트까지 얼마나 남았는지**와, 받은 리포트 링크다.
 *
 * 목록은 백엔드 `/api/probe/reports/mine/` — 이 매장 것 중 링크가 발급된(LINKED·SENT) 리포트뿐이다.
 * 초안·승인 대기는 점주에게 안 보인다. 관리자가 파트너 뷰로 볼 때(?rid)는 그 매장 것.
 */
export default async function OwnerReportsPage({ searchParams }: { searchParams: Promise<{ rid?: string }> }) {
  const { rid } = await searchParams;
  const token = (await cookies()).get("access_token")?.value ?? "";
  let data: PartnerHomeData | null = null;
  try {
    const url = new URL(`${process.env.NEXT_PUBLIC_API_URL}/api/astro/partner/home/`);
    if (rid) url.searchParams.set("restaurant_id", rid);
    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    // 0925: 파싱이 실패하면 **null 이어야 한다.** `{}` 는 참이라 화면이 '읽었다'고 믿고 store.name 에서 터진다.
    if (res.ok) data = (await res.json().catch(() => null)) as PartnerHomeData | null;
  } catch { data = null; }

  const rid_n = data?.store.restaurant_id;
  const reports = (rid_n == null ? [] : await listMyReports(rid_n, Boolean(rid)))
    .sort((a, b) => (b.sent_at ?? b.linked_at ?? b.created_at).localeCompare(a.sent_at ?? a.linked_at ?? a.created_at));
  const ymd = (iso: string) => `${iso.slice(0, 4)}.${iso.slice(5, 7)}.${iso.slice(8, 10)}`;

  // 0924: 못 읽은 것과 계약 시작일이 안 적힌 것을 구분한다. 전에는 서버가 한 번 안 되면
  // "계약 시작일이 아직 안 적혀 있어…담당자에게 알려 주세요" 가 떠서, 사장님이 없는 문제로
  // 담당자에게 전화하게 만들었다.
  const failed = data === null;
  const days = data?.store.contract_days ?? null;
  const status = reportStatus(days, reports.length);
  const left = status.days_until_first;
  const s = data?.stats;

  return (
    <div className="max-w-3xl mx-auto px-4 pt-5 pb-8 space-y-3">
      <h1 className="text-[18px] font-bold text-gray-900">리포트</h1>
      <p className="text-[12.5px] text-gray-500 -mt-1">매달 A4 한 장. 쿠폰이 몇 장 나갔고 그중 몇 장이 실제로 쓰였는지, 무엇을 했는지를 적어 드립니다. 매출을 약속하지는 않습니다.</p>

      <div className="bg-white rounded-[18px] border border-gray-200 p-4">
        {failed ? (
          <p className="text-[13px] text-gray-600">지금 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>
        ) : status.state === "unknown_start" ? (
          <p className="text-[13px] text-gray-600">계약 시작일이 아직 안 적혀 있어 첫 리포트 시점을 계산할 수 없습니다. 우주라이크 팀에 알려 주세요.</p>
        ) : status.state === "collecting" ? (
          <>
            <p className="text-[14px] font-bold text-gray-900">첫 월간 리포트까지 {left}일</p>
            <p className="text-[12.5px] text-gray-500 mt-1">계약 {days}일차. 30일치 데이터가 쌓이면 우주라이크 팀이 정리해서 보내 드립니다.</p>
            <div className="h-[8px] rounded-full bg-black/[0.06] overflow-hidden mt-3"><div className="h-full rounded-full bg-[linear-gradient(90deg,#050072,#6366E0)]" style={{ width: `${Math.min(100, ((days ?? 0) / 30) * 100)}%` }} /></div>
          </>
        ) : (
          /* 0924: 계약 30일만 넘으면 리포트가 실제로 있든 없든 영원히 "준비됩니다" 였다.
             받은 것이 있으면 그렇게 말하고, 30일을 한참 넘겼는데 하나도 없으면 그 사실을 적는다. */
          status.state === "available" ? (
            <>
              <p className="text-[14px] font-bold text-gray-900">받으신 리포트가 {reports.length}건 있습니다</p>
              <p className="text-[12.5px] text-gray-500 mt-1">아래에서 다시 보실 수 있습니다. 다음 리포트는 다음 달에 보내 드립니다.</p>
            </>
          ) : status.state === "delayed" ? (
            <>
              <p className="text-[14px] font-bold text-gray-900">아직 보내 드린 리포트가 없습니다</p>
              <p className="text-[12.5px] text-gray-500 mt-1">계약 {days}일차인데 밀렸습니다. 우주라이크 팀에 말씀해 주시거나 <a href="mailto:hello@wouldulike.kr" className="text-navy font-semibold">hello@wouldulike.kr</a> 로 알려 주세요.</p>
            </>
          ) : (
            <>
              <p className="text-[14px] font-bold text-gray-900">월간 리포트가 준비됩니다</p>
              <p className="text-[12.5px] text-gray-500 mt-1">우주라이크 팀이 카카오톡으로 링크를 보내 드립니다. 못 받으셨으면 <a href="mailto:hello@wouldulike.kr" className="text-navy font-semibold">hello@wouldulike.kr</a></p>
            </>
          )
        )}
      </div>

      {reports.length > 0 && (
        <div className="bg-white rounded-[18px] border border-gray-200 overflow-hidden">
          <p className="text-[13px] font-bold text-gray-900 px-4 pt-4 pb-2">받은 리포트 {reports.length}건</p>
          <ul className="divide-y divide-gray-100">
            {reports.map((r) => (
              <li key={r.id}>
                <a href={`/r/${r.token}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium text-gray-900 truncate">{r.title}</span>
                    <span className="block text-[12px] text-gray-400">{ymd(r.sent_at ?? r.linked_at ?? r.created_at)} · {r.summary}</span>
                  </span>
                  <IconExternalLink size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {s && (
        <div className="bg-white rounded-[18px] border border-gray-200 p-4">
          <p className="text-[13px] font-bold text-gray-900 mb-2">이번 달 지금까지</p>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["쿠폰 사용", s.this.coupon_used, "장"], ["스탬프", s.this.stamp, "개"], ["재방문", s.this.revisit, "명"]] as const).map(([k, v, u]) => (
              <div key={k} className="rounded-xl bg-navy/[0.04] py-2.5"><dt className="text-[12px] text-gray-500">{k}</dt><dd className="text-[20px] font-bold text-gray-900 tabular-nums">{v}<span className="text-[12px] font-medium text-gray-400 ml-0.5">{u}</span></dd></div>
            ))}
          </dl>
          <p className="text-[11.5px] text-gray-400 mt-2">리포트에는 이 숫자에 콘텐츠 도달·저장과 우주라이크 팀 코멘트가 붙습니다.</p>
        </div>
      )}
    </div>
  );
}
