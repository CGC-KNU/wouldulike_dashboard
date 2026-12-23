"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { IconMessage2, IconSpeakerphone } from "@tabler/icons-react";
import { recoverCommands, useCommunicationApi, useQuery } from "@/lib/communication/client";
import type { AdminSummary, Notice, OwnerSummary } from "@/lib/communication/types";
import Notices from "./Notices";
import Inquiries from "./Inquiries";
import InquiryComposer, { type InquiryDraft } from "./InquiryComposer";
import Preferences from "./Preferences";
import { Alert, button, focus, Loading, panel, secondary } from "./ui";

function Screen({ admin }: { admin: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const rid = params.get("rid");
  const tab = (admin ? params.get("communication") : params.get("tab")) === "inquiries" ? "inquiries" : "notices";
  const api = useCommunicationApi(admin ? "admin" : "owner", admin ? null : rid);
  const summary = useQuery<AdminSummary | OwnerSummary>(api, "summary");
  const readOnly = !admin && (!summary.data || Boolean(summary.error) || Boolean((summary.data as OwnerSummary).read_only));
  const [target, setTarget] = useState<Notice | null | undefined>(undefined);
  const [drafts, setDrafts] = useState<Record<string, InquiryDraft>>({});
  const [submittedId, setSubmittedId] = useState("");
  const [pendingToken, setPendingToken] = useState(0);
  const [preferences, setPreferences] = useState(false);
  const [recovered, setRecovered] = useState<{ resourceId: string; tab: "notices" | "inquiries" }[]>([]);
  useEffect(() => { if (readOnly) return; let alive = true; void recoverCommands(api, admin ? "admin" : "owner", admin ? null : rid).then(value => { if (alive) setRecovered(value); }).catch(() => {}); return () => { alive = false; }; }, [api, admin, rid, readOnly]);
  const changed = useCallback(() => summary.reload(), [summary.reload]);
  const navigate = (nextTab: "notices" | "inquiries", id: string | null = null) => {
    const query = new URLSearchParams(params);
    query.delete("inquiry"); query.delete("notice");
    query.set(admin ? "communication" : "tab", nextTab);
    if (id) query.set(nextTab === "inquiries" ? "inquiry" : "notice", id);
    router.push(`${admin ? "/dashboard/admin" : "/dashboard/owner/notices"}?${query}`);
  };
  const key = target?.id ?? "general";
  const draft = drafts[key] ?? { category: target?.category === "PROMOTION" ? "PROMOTION" : "OTHER", title: target ? Array.from(`[공지 문의] ${target.title}`.normalize("NFC")).slice(0, 80).join("") : "", body: "", files: [] };
  const adminSummary = admin ? summary.data as AdminSummary | undefined : undefined;
  const ownerSummary = !admin ? summary.data as OwnerSummary | undefined : undefined;
  const pending = adminSummary?.inquiries.pending;
  return <div className="space-y-6">
    {!admin && <Link href={`/dashboard/owner${rid ? `?rid=${encodeURIComponent(rid)}` : ""}`} className={secondary}>홈으로</Link>}
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold tracking-widest text-periwinkle">PARTNER COMMUNICATION</p><h1 className="mt-1 text-[28px] font-bold tracking-tight text-gray-900">{admin ? "파트너 안내·문의" : "파트너 알림/문의"}</h1><p className="mt-2 text-sm text-gray-500">{admin ? "공지를 전하고, 모든 파트너 문의에 답변하세요." : ownerSummary?.read_only ? "선택한 매장의 공지와 문의를 확인하세요." : "새 소식을 확인하고 운영팀과 대화를 나눠 보세요."}</p></div>{!admin && !readOnly && <button type="button" className={button} onClick={() => setTarget(null)}><IconMessage2 size={18} />문의하기</button>}</header>
    <Alert error={summary.error} retry={summary.reload} />
    {ownerSummary?.read_only && <p className="rounded-xl bg-navy/5 p-4 text-sm text-navy">관리자 미리보기 · 읽음 상태는 변경되지 않습니다. 공지 관리와 답변은 <Link href="/dashboard/admin?tab=astro-notices" className="font-semibold underline">관리자 화면</Link>에서 할 수 있습니다.</p>}
    {!admin && !readOnly && <button type="button" className="min-h-11 text-xs font-semibold text-navy underline" onClick={() => setPreferences(true)}>알림 수신 설정</button>}
    {recovered.map(item => <p key={item.resourceId} role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">이전 전송이 저장된 것을 확인했습니다. <button type="button" className="min-h-11 font-semibold underline" onClick={() => { navigate(item.tab, item.resourceId); setRecovered(old => old.filter(value => value.resourceId !== item.resourceId)); }}>저장된 내용 보기</button></p>)}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200"><div role="group" aria-label="공지 및 문의 화면 전환" className="flex gap-4">{([['notices', admin ? '공지 관리' : '공지사항', IconSpeakerphone], ['inquiries', admin ? '전체 문의' : '문의', IconMessage2]] as const).map(([value, label, Icon]) => <button type="button" key={value} aria-pressed={tab === value} onClick={() => navigate(value)} className={`inline-flex min-h-12 items-center gap-2 border-b-2 px-1 text-sm font-semibold ${focus} ${tab === value ? "border-navy text-navy" : "border-transparent text-gray-500"}`}><Icon size={18} />{label}{value === "inquiries" && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">{adminSummary?.inquiries.all ?? ownerSummary?.inquiry_total_count ?? "—"}</span>}</button>)}</div>{admin && pending !== undefined && <button type="button" className={`mb-2 min-h-10 rounded-full bg-amber-50 px-3 text-sm font-semibold text-amber-800 ${focus}`} onClick={() => { navigate("inquiries"); setPendingToken(x => x + 1); }}>미답변 {pending}건</button>}</div>
    {adminSummary && <div className="grid grid-cols-3 gap-3">{(tab === "notices" ? [["전체 공지", adminSummary.notices.all], ["게시 중", adminSummary.notices.published], ["임시저장", adminSummary.notices.draft]] : [["전체 문의", adminSummary.inquiries.all], ["미답변", adminSummary.inquiries.pending], ["답변 완료", adminSummary.inquiries.answered]]).map(([label, count]) => <div key={label} className={`${panel} p-4 sm:p-5`}><p className="text-xs text-gray-500">{label}</p><p className="mt-3 text-[28px] font-bold">{count}<span className="ml-1 text-xs font-normal text-gray-400">건</span></p></div>)}</div>}
    <div hidden={tab !== "notices"}><Notices active={tab === "notices"} api={api} admin={admin} readOnly={readOnly} selectedId={params.get("notice")} select={id => navigate("notices", id)} ask={admin || readOnly ? undefined : setTarget} changed={changed} /></div>
    <div hidden={tab !== "inquiries"}><Inquiries active={tab === "inquiries"} resetKey={submittedId} pendingToken={pendingToken} api={api} admin={admin} readOnly={readOnly} selectedId={params.get("inquiry")} select={id => navigate("inquiries", id)} changed={changed} ask={admin || readOnly ? undefined : () => setTarget(null)} /></div>
    {!admin && !readOnly && target !== undefined && <InquiryComposer api={api} notice={target} draft={draft} onDraft={value => setDrafts(old => ({ ...old, [key]: value }))} close={() => setTarget(undefined)} submitted={item => { setDrafts(old => { const next = { ...old }; delete next[key]; return next; }); setTarget(undefined); setSubmittedId(item.id); navigate("inquiries", item.id); changed(); }} />}
    {!readOnly && preferences && <Preferences api={api} close={() => setPreferences(false)} />}
  </div>;
}

export default function CommunicationScreen({ admin = false }: { admin?: boolean }) {
  return <Suspense fallback={<Loading />}><Screen admin={admin} /></Suspense>;
}
