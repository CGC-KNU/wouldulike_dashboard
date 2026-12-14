"use client";
import Link from "next/link";
import { IconSpeakerphone } from "@tabler/icons-react";
import { useCommunicationApi, useQuery } from "@/lib/communication/client";
import type { OwnerSummary } from "@/lib/communication/types";
import { Alert, date, focus, panel } from "./ui";
export default function PartnerCommunicationCard({ ridParam }: { ridParam: string }) {
  const rid = new URLSearchParams(ridParam.replace(/^\?/, "")).get("rid");
  const api = useCommunicationApi("owner", rid);
  const query = useQuery<OwnerSummary>(api, "summary", 60000);
  return <section aria-label="파트너 알림 및 문의" className={`${panel} p-4`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="inline-flex items-center gap-2 text-sm font-bold text-gray-900"><IconSpeakerphone size={18} className="text-navy" />파트너 알림/문의{Boolean(query.data?.notice_unread_count) && <span className="rounded-full bg-navy px-2 py-0.5 text-xs text-white">{query.data!.notice_unread_count}</span>}</h2><Link href={`/dashboard/owner/notices${ridParam}`} className={`min-h-11 py-3 text-xs font-semibold text-navy ${focus}`}>전체 보기 →</Link></div><Alert error={query.error} retry={query.reload} />{query.data?.latest_notice && <Link href={`/dashboard/owner/notices?${new URLSearchParams({ ...(rid ? { rid } : {}), notice: query.data.latest_notice.id })}`} className={`block space-y-1 pb-3 ${focus}`}><p className="truncate text-sm font-semibold">{query.data.latest_notice.is_pinned && "중요 · "}{query.data.latest_notice.title}</p><p className="text-xs text-gray-400">{date(query.data.latest_notice.published_at)}</p></Link>}<Link href={`/dashboard/owner/notices?${new URLSearchParams({ ...(rid ? { rid } : {}), tab: "inquiries" })}`} className={`inline-flex min-h-11 items-center text-xs font-semibold text-navy ${focus}`}>문의 내역{query.data && ` ${query.data.inquiry_total_count}건`}{Boolean(query.data?.inquiry_with_new_reply_count) && ` · 새 답변 ${query.data!.inquiry_with_new_reply_count}건`}</Link></section>;
}
