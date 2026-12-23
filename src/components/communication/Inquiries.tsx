"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconArrowLeft, IconMessage2, IconSend } from "@tabler/icons-react";
import { INQUIRY_CATEGORIES, type Attachment, type CommunicationApi, type Conversation, type Inquiry, type Message, type Page } from "@/lib/communication/types";
import { useCommand, useDebounced, useQuery } from "@/lib/communication/client";
import { Alert, button, date, field, focus, length, Loading, Modal, panel, secondary } from "./ui";

function Status({ item }: { item: Inquiry }) { return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.needs_reply ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{item.needs_reply ? item.status === "REVIEWING" ? "미답변 · 확인 중" : "미답변" : "답변 완료"}</span>; }

export function Photo({ api, file }: { api: CommunicationApi; file: Attachment }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  return <><button type="button" className={`${secondary} mt-2 text-xs`} onClick={async () => { setOpen(true); setUrl(""); setError(""); try { const value = await api<{ download_url: string }>(`attachments/${file.id}/download`, "POST", {}); setUrl(value.download_url); } catch (failure) { setError(failure instanceof Error ? failure.message : "사진을 열지 못했습니다."); } }}>{file.filename} · 사진 보기</button>{open && <Modal title="문의 사진" close={() => { setOpen(false); setUrl(""); }}><Alert error={error} />{url ? <img src={url} alt={file.filename} referrerPolicy="no-referrer" className="max-h-[65dvh] w-full rounded-xl object-contain" /> : !error && <Loading />}</Modal>}</>;
}

type ReplyDraft = { body: string; version?: string; sequence?: string };
function Thread({ api, id, admin, readOnly, back, draft, setDraft, changed }: { api: CommunicationApi; id: string; admin: boolean; readOnly: boolean; back: () => void; draft: ReplyDraft; setDraft: (value: ReplyDraft) => void; changed: () => void }) {
  const [data, setData] = useState<Conversation | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const after = useRef("0");
  const historyRevision = useRef<string | undefined>(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  const command = useCommand(api);
  const [refresh, setRefresh] = useState(0);
  const merge = useCallback((page: Conversation) => {
    const nearBottom = !scroll.current || scroll.current.scrollHeight - scroll.current.scrollTop - scroll.current.clientHeight < 90;
    setData(old => {
      const items = [...new Map([...(old?.items ?? []), ...page.items].map(item => [item.id, item])).values()].sort((a, b) => BigInt(a.sequence) < BigInt(b.sequence) ? -1 : 1);
      return { ...page, items, has_older: old?.has_older ?? page.has_older, before_sequence: old?.before_sequence ?? page.before_sequence };
    });
    if (nearBottom) requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; });
  }, []);
  useEffect(() => {
    let alive = true, running = false;
    const controller = new AbortController();
    const poll = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        let more = true;
        while (more && alive) {
          let page = await api<Conversation>(`inquiries/${id}/messages${after.current === "0" ? "" : `?after_sequence=${after.current}`}`, "GET", undefined, undefined, controller.signal);
          if (!alive) break;
          if (historyRevision.current && historyRevision.current !== page.inquiry.history_revision) {
            // Redaction invalidates already displayed bodies and private image links.
            setData(null); after.current = "0";
            page = await api<Conversation>(`inquiries/${id}/messages`, "GET", undefined, undefined, controller.signal);
            if (!alive) break;
          }
          historyRevision.current = page.inquiry.history_revision;
          merge(page); setError("");
          if (page.items.length) after.current = page.after_sequence;
          more = page.has_more_after;
        }
      } catch (failure) { if (alive && !controller.signal.aborted) setError(failure instanceof Error ? failure.message : "대화를 불러오지 못했습니다."); }
      finally { running = false; }
    };
    void poll();
    const timer = setInterval(() => void poll(), 5000);
    window.addEventListener("focus", poll); document.addEventListener("visibilitychange", poll);
    return () => { alive = false; controller.abort(); clearInterval(timer); window.removeEventListener("focus", poll); document.removeEventListener("visibilitychange", poll); };
  }, [api, id, merge, refresh]);
  const lastVisible = data?.items.at(-1)?.sequence;
  useEffect(() => {
    if (!readOnly && lastVisible && !document.hidden) void api(`inquiries/${id}/read`, "POST", { last_seen_sequence: lastVisible }).then(changed).catch(() => {});
  }, [api, id, lastVisible, changed, readOnly]);
  async function older() {
    if (!data?.before_sequence || loadingOlder) return;
    setLoadingOlder(true);
    const height = scroll.current?.scrollHeight ?? 0;
    try {
      const page = await api<Conversation>(`inquiries/${id}/messages?before_sequence=${data.before_sequence}`);
      setData(old => old ? { ...old, has_older: page.has_older, before_sequence: page.before_sequence, items: [...new Map([...page.items, ...old.items].map(item => [item.id, item])).values()] } : page);
      requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop += scroll.current.scrollHeight - height; });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "이전 대화를 불러오지 못했습니다."); }
    finally { setLoadingOlder(false); }
  }
  return <div className="space-y-4"><button type="button" className={secondary} onClick={back}><IconArrowLeft size={17} />문의 목록으로</button><Alert error={error} retry={() => setRefresh(x => x + 1)} />{!data && !error && <Loading />}{data && <section className={`${panel} overflow-hidden`}>
    <header className="space-y-3 border-b border-gray-100 p-5 sm:p-6"><div className="flex flex-wrap items-center gap-2"><Status item={data.inquiry} /><span className="text-xs text-gray-500">{INQUIRY_CATEGORIES[data.inquiry.category]} · {data.inquiry.source === "NOTICE" ? "공지 관련 문의" : data.inquiry.source === "LEGACY_CHAT" ? "기존 매장 대화" : "일반 문의"}</span></div><h2 className="break-words text-xl font-bold [overflow-wrap:anywhere]">{data.inquiry.title}</h2><p className="text-xs text-gray-500">{data.inquiry.restaurant_name} · 접수 {date(data.inquiry.created_at)}</p>{data.inquiry.notice && <p className="break-words rounded-xl bg-navy/5 p-3 text-sm text-navy">관련 공지 · {data.inquiry.notice.title_snapshot}{!data.inquiry.notice.available && " (현재 열람할 수 없는 공지)"}</p>}{admin && data.inquiry.needs_reply && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><span>점주의 마지막 메시지에 답변이 필요합니다.</span>{data.inquiry.status !== "REVIEWING" && <button type="button" disabled={command.busy} className={secondary} onClick={async () => { const result = await command.execute<{ item: Inquiry }>(`inquiries/${id}/review`, "POST", { expected_version: data.inquiry.version }); if (result) { setData({ ...data, inquiry: result.item }); changed(); } }}>확인 중으로 표시</button>}</div>}</header>
    <div ref={scroll} role="log" aria-label="점주와 운영팀의 대화" aria-live="polite" aria-relevant="additions" className="max-h-[55dvh] space-y-5 overflow-y-auto bg-gray-50 p-4 sm:p-6">{data.has_older && <button type="button" className={`${secondary} w-full`} disabled={loadingOlder} onClick={() => void older()}>이전 대화 보기</button>}{data.items.map(entry => <article key={entry.id} className={`flex flex-col ${(admin ? entry.sender_side === "TEAM" : entry.sender_side === "OWNER") ? "items-end" : "items-start"}`}><p className="mb-1.5 text-xs font-semibold text-gray-600">{entry.sender_label}</p><p className={`max-w-[92%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed [overflow-wrap:anywhere] ${entry.sender_side === "TEAM" ? "bg-navy text-white" : "border border-gray-200 bg-white text-gray-800"}`}>{entry.body}</p>{entry.attachments.map(file => <Photo key={file.id} api={api} file={file} />)}<time dateTime={entry.created_at} className="mt-1.5 text-[11px] text-gray-400">{date(entry.created_at)}</time></article>)}</div>
    {!readOnly && <form className="space-y-3 border-t border-gray-100 p-4 sm:p-6" onSubmit={async event => {
      event.preventDefault(); setMessage("");
      if (!draft.body.trim() || length(draft.body.trim()) > 2000) { setMessage("내용을 1~2,000자로 입력해 주세요."); return; }
      const response = await command.execute<{ message: Message; inquiry: Inquiry }>(`inquiries/${id}/messages`, "POST", { body: draft.body, ...(admin ? { expected_version: draft.version ?? data.inquiry.version, observed_sequence: draft.sequence ?? data.inquiry.last_message_seq } : {}) });
      if (response) { setDraft({ body: "" }); setMessage(admin ? "답변을 등록했습니다." : "메시지를 등록했습니다."); changed(); setRefresh(x => x + 1); }
    }}><label htmlFor="communication-reply" className="block text-sm font-semibold">{admin ? "점주에게 답변하기" : "대화 이어가기"}</label><textarea id="communication-reply" required value={draft.body} rows={4} onChange={event => setDraft({ body: event.target.value, version: draft.version ?? data.inquiry.version, sequence: draft.sequence ?? data.inquiry.last_message_seq })} className={`${field} resize-y`} /><Alert error={command.error} />{admin && draft.body && draft.version !== data.inquiry.version && <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><p>작성 중에 대화가 변경됐습니다. 위의 최신 내용을 확인해 주세요.</p><button type="button" className={secondary} onClick={() => setDraft({ ...draft, version: data.inquiry.version, sequence: data.inquiry.last_message_seq })}>최신 대화를 확인했습니다</button></div>}{message && <p role="status" className="text-sm text-navy">{message}</p>}<div className="flex flex-wrap justify-between gap-3"><p className="text-xs text-gray-500">{length(draft.body)} / 2,000자</p><button type="submit" disabled={command.busy} className={button}><IconSend size={17} />{command.busy ? "등록 중…" : admin ? "답변 등록" : "전송"}</button></div></form>}
  </section>}</div>;
}

export default function Inquiries({ api, admin, readOnly = false, active, selectedId, select, changed, ask, resetKey, pendingToken }: { api: CommunicationApi; admin: boolean; readOnly?: boolean; active: boolean; selectedId: string | null; select: (id: string | null) => void; changed: () => void; ask?: () => void; resetKey: string; pendingToken: number }) {
  const [q, setQ] = useState(""); const debounced = useDebounced(q);
  const [category, setCategory] = useState(""); const [source, setSource] = useState(""); const [status, setStatus] = useState("ALL"); const [cursor, setCursor] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ReplyDraft>>({});
  useEffect(() => { if (resetKey) { setQ(""); setCategory(""); setSource(""); setStatus("ALL"); setCursor(null); } }, [resetKey]);
  useEffect(() => { if (pendingToken) { setStatus("PENDING"); setCursor(null); } }, [pendingToken]);
  useEffect(() => setCursor(null), [debounced, category, source, status]);
  const params = new URLSearchParams({ status, ...(debounced ? { q: debounced } : {}), ...(category ? { category } : {}), ...(source ? { source } : {}), ...(cursor ? { cursor } : {}) });
  const query = useQuery<Page<Inquiry>>(api, !active || selectedId ? null : `inquiries?${params}`);
  if (!active) return null;
  if (selectedId) return <Thread key={selectedId} api={api} id={selectedId} admin={admin} readOnly={readOnly} back={() => select(null)} draft={drafts[selectedId] ?? { body: "" }} setDraft={value => setDrafts(old => ({ ...old, [selectedId]: value }))} changed={changed} />;
  return <div className="space-y-4"><h2 className="text-xl font-bold">{admin ? "전체 문의" : "문의 내역"}</h2><p className="text-sm text-gray-500">{admin ? "일반·공지 관련 문의와 기존 매장 대화를 함께 확인하세요." : readOnly ? "선택한 매장의 문의와 운영팀 답변을 확인하세요." : "남긴 문의를 선택해 운영팀과 대화를 이어가세요."}</p>
    <div className="flex flex-wrap gap-2">{[["ALL", "전체"], ["PENDING", admin ? "미답변" : "답변 대기"], ["ANSWERED", "답변 완료"]].map(([key, label]) => <button type="button" key={key} aria-pressed={status === key} className={status === key ? button : secondary} onClick={() => setStatus(key)}>{label}</button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2"><input aria-label="문의 검색" placeholder={admin ? "매장 번호·제목·대화 내용 검색" : "제목·대화 내용 검색"} value={q} onChange={event => setQ(event.target.value)} className={`${field} sm:col-span-2`} /><select aria-label="문의 유형" value={category} onChange={event => setCategory(event.target.value)} className={field}><option value="">모든 문의 유형</option>{Object.entries(INQUIRY_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select aria-label="문의 경로" value={source} onChange={event => setSource(event.target.value)} className={field}><option value="">모든 문의 경로</option><option value="GENERAL">일반 문의</option><option value="NOTICE">공지 관련 문의</option><option value="LEGACY_CHAT">기존 매장 대화</option></select></div>
    <Alert error={query.error} retry={query.reload} />{query.loading && <Loading />}{query.data && <><p className="text-xs text-gray-500" aria-live="polite">{query.data.total_count}건 · 최근 대화순</p><ul className={`${panel} divide-y divide-gray-100 overflow-hidden`}>{query.data.items.map(item => <li key={item.id}><button type="button" className={`block w-full border-l-[3px] p-5 text-left hover:bg-gray-50 ${focus} ${item.needs_reply ? "border-amber-400" : "border-transparent"}`} onClick={() => select(item.id)}><div className="flex flex-wrap items-center gap-2"><Status item={item} />{!admin && item.unread_team_message_count > 0 && <span className="text-xs font-semibold text-periwinkle">새 답변</span>}<span className="text-xs text-gray-500">{INQUIRY_CATEGORIES[item.category]}</span></div><h3 className="mt-3 break-words font-semibold text-gray-900 [overflow-wrap:anywhere]">{item.title}</h3><p className="mt-2 truncate text-sm text-gray-500">{item.last_message_preview}</p>{item.notice && <p className="mt-2 truncate text-xs text-navy">관련 공지 · {item.notice.title_snapshot}</p>}<div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-gray-400"><span>{admin && `${item.restaurant_name} · `}{date(item.last_activity_at)}</span><span className="inline-flex items-center gap-1"><IconMessage2 size={14} />대화 {item.message_count}개</span></div></button></li>)}</ul>{!query.data.items.length && <div className="space-y-3 py-10 text-center text-sm text-gray-500"><p>조건에 맞는 문의가 없습니다.</p><button type="button" className={secondary} onClick={() => { setQ(""); setCategory(""); setSource(""); setStatus("ALL"); }}>필터 초기화</button>{ask && <button type="button" className={button} onClick={ask}>문의하기</button>}</div>}<div className="flex gap-2">{cursor && <button type="button" className={secondary} onClick={() => setCursor(null)}>처음으로</button>}{query.data.next_cursor && <button type="button" className={secondary} onClick={() => setCursor(query.data!.next_cursor)}>다음 페이지</button>}</div></>}
  </div>;
}
