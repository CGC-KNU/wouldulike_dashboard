"use client";
import { useEffect, useState } from "react";
import { IconPlus, IconPinned } from "@tabler/icons-react";
import { NOTICE_CATEGORIES, type AdminNotice, type CommunicationApi, type Notice, type Page } from "@/lib/communication/types";
import { AudiencePicker, type AudienceSelection } from "./AudiencePicker";
import NoticeGroups from "./NoticeGroups";
import { useCommand, useDebounced, useQuery } from "@/lib/communication/client";
import { Alert, button, date, field, focus, length, Loading, Modal, panel, secondary } from "./ui";

export function NoticeArticle({ notice }: { notice: Notice }) { return <article><p className="text-xs font-semibold text-navy">{notice.is_pinned && "중요 · "}{NOTICE_CATEGORIES[notice.category]}</p><h2 className="mt-3 break-words text-2xl font-bold leading-relaxed text-gray-900 [overflow-wrap:anywhere]">{notice.title}</h2><p className="mt-3 text-xs text-gray-500">우주라이크 운영팀 · {date(notice.published_at)}{notice.content_updated_at && notice.content_revision > 1 && ` · 수정 ${date(notice.content_updated_at)}`}</p><div className="mt-6 whitespace-pre-wrap break-words border-t border-gray-100 pt-6 text-[15px] leading-[1.9] text-gray-700 [overflow-wrap:anywhere]">{notice.body}</div></article>; }

function Editor({ api, initial, close, saved }: { api: CommunicationApi; initial: Notice | null; close: () => void; saved: () => void }) {
  const query = useQuery<{ item: AdminNotice }>(api, initial ? `notices/${initial.id}` : null, 60000);
  const [audience, setAudience] = useState<AudienceSelection>({ group_ids: [], direct_restaurant_ids: [] });
  const [audienceRevision, setAudienceRevision] = useState("");
  const [draft, setDraft] = useState({ title: "", body: "", category: "OPERATIONS" as Notice["category"], is_pinned: false });
  const [version, setVersion] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState(initial?.status);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState<Notice | null>(null);
  const command = useCommand(api);
  useEffect(() => { if (query.data && version === null) { const n = query.data.item; setDraft({ title: n.title, body: n.body ?? "", category: n.category, is_pinned: n.is_pinned }); setVersion(n.version ?? null); setServerStatus(n.status); setAudience({ group_ids: n.audience.groups.map(g => g.id), direct_restaurant_ids: [] }); } }, [query.data, version]);
  if (initial && !version) return <div><button type="button" className={secondary} onClick={close}>공지 목록으로</button><Alert error={query.error} retry={query.reload} /><Loading /></div>;
  const published = serverStatus === "PUBLISHED";
  async function save(publish: boolean) {
    if (!draft.title.trim() || !draft.body.trim() || length(draft.title.trim()) > 100 || length(draft.body.trim()) > 10000) { setError("제목은 1~100자, 내용은 1~10,000자로 입력해 주세요."); return; }
    const result = await command.execute<{ item: Notice }>(initial ? `notices/${initial.id}` : "notices", initial ? "PATCH" : "POST", { ...draft, audience, expected_audience_revision: audienceRevision, ...(initial ? { expected_version: version, ...(!published ? { publish } : {}) } : { publish }) });
    if (!result) return;
    saved();
  }
  return <div className="space-y-5"><button type="button" onClick={close} className={secondary}>공지 목록으로</button><header><h2 className="text-2xl font-bold">{initial ? "공지 수정" : "새 공지 작성"}</h2><p className="mt-2 text-sm text-gray-500">선택한 대상에게 전달됩니다. 임시저장한 공지는 관리자에게만 보입니다.</p></header><form className={`${panel} space-y-5 p-5 sm:p-7`} onSubmit={event => { event.preventDefault(); void save(true); }}>
    <AudiencePicker api={api} value={audience} onChange={setAudience} onRevision={setAudienceRevision} />
    <label className="block space-y-2 text-sm font-semibold">제목<input required value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} className={field} /><span className="block text-right text-xs font-normal text-gray-400">{length(draft.title)} / 100자</span></label>
    <label className="block space-y-2 text-sm font-semibold">분류<select value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value as Notice["category"] })} className={field}>{Object.entries(NOTICE_CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    <label className="block space-y-2 text-sm font-semibold">내용<textarea required rows={14} value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} className={`${field} resize-y leading-relaxed`} /><span className="block text-right text-xs font-normal text-gray-400">{length(draft.body)} / 10,000자</span></label>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_pinned} onChange={event => setDraft({ ...draft, is_pinned: event.target.checked })} className="h-4 w-4 accent-[#050072]" />중요 공지로 상단 고정</label>
    <Alert error={error || command.error} />
    {command.error && initial && <button type="button" className={secondary} onClick={async () => { try { const latest = await api<{ item: Notice }>(`notices/${initial.id}`); setComparison(latest.item); } catch (failure) { setError(failure instanceof Error ? failure.message : "다시 불러오지 못했습니다."); } }}>최신 버전 비교</button>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" className={secondary} onClick={() => setPreview(true)}>파트너 화면 미리보기</button>{!published && <button type="button" disabled={command.busy} className={secondary} onClick={() => void save(false)}>임시저장</button>}<button type="submit" disabled={command.busy} className={button}>{command.busy ? "저장 중…" : published ? "수정 저장" : "게시하기"}</button></div>
  </form>{comparison && <Modal title="현재 저장된 공지" close={() => setComparison(null)}><NoticeArticle notice={comparison} /><p className="mt-4 text-sm text-gray-500">편집 중인 내용은 그대로 보관했습니다. 현재 저장된 내용과 비교한 뒤 계속 편집해 주세요.</p><button type="button" className={`${button} mt-4`} onClick={() => { setVersion(comparison.version ?? null); setServerStatus(comparison.status); setComparison(null); command.clearError(); setError(""); }}>현재 내용을 확인했습니다</button></Modal>}{preview && <Modal title="파트너 화면 미리보기" close={() => setPreview(false)}><NoticeArticle notice={{ ...draft, id: "preview", published_at: initial?.published_at ?? null, content_updated_at: null, content_revision: 1, is_unread: false }} /></Modal>}</div>;
}

export default function Notices({ api, admin, readOnly = false, active, selectedId, select, ask, changed }: { api: CommunicationApi; admin: boolean; readOnly?: boolean; active: boolean; selectedId: string | null; select: (id: string | null) => void; ask?: (notice: Notice) => void; changed: () => void }) {
  const [q, setQ] = useState("");
  const debounced = useDebounced(q);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("ALL");
  const [unread, setUnread] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [editing, setEditing] = useState<Notice | null | undefined>(undefined);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => { setCursor(null); }, [debounced, category, status, unread]);
  const search = new URLSearchParams({ ...(debounced ? { q: debounced } : {}), ...(category ? { category } : {}), ...(admin ? { status } : unread ? { unread_only: "1" } : {}), ...(cursor ? { cursor } : {}) });
  const list = useQuery<Page<Notice>>(api, active && !selectedId && editing === undefined ? `notices?${search}` : null, 60000);
  const detail = useQuery<{ item: Notice; next_notice: { id: string; title: string } | null }>(api, active && (selectedId || previewId) ? `notices/${selectedId ?? previewId}` : null, 60000);
  useEffect(() => { if (active && !admin && !readOnly && selectedId && detail.data && !document.hidden) { const notice = detail.data.item; void api(`notices/${notice.id}/read`, "POST", { content_revision: notice.content_revision }).then(changed).catch(() => {}); } }, [api, active, admin, readOnly, selectedId, detail.data?.item.id, detail.data?.item.content_revision, changed]);
  if (editing !== undefined) return <Editor key={editing?.id ?? "new"} api={api} initial={editing} close={() => setEditing(undefined)} saved={() => { setEditing(undefined); setMessage("공지 내용을 저장했습니다."); list.reload(); changed(); }} />;
  if (selectedId) return <div className="space-y-4"><button type="button" onClick={() => select(null)} className={secondary}>공지 목록으로</button><Alert error={detail.error} retry={detail.reload} />{detail.loading && <Loading />}{detail.data && <><section className={`${panel} p-5 sm:p-8`}><NoticeArticle notice={detail.data.item} />{ask && <button type="button" className={`${button} mt-6 w-full`} onClick={() => ask(detail.data!.item)}>이 공지에 대해 문의하기</button>}</section>{detail.data.next_notice && <button type="button" className={`${secondary} w-full justify-between`} onClick={() => select(detail.data!.next_notice!.id)}><span>다음 공지</span><span className="truncate">{detail.data.next_notice.title}</span></button>}</>}</div>;
  return <div className="space-y-4"><header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">{admin ? "공지 관리" : "공지사항"}</h2>{admin && <button type="button" className={button} onClick={() => { setMessage(""); setEditing(null); }}><IconPlus size={18} />새 공지 작성</button>}</header>
    {admin && <NoticeGroups api={api} changed={() => { list.reload(); changed(); }} />}
    {message && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}
    <div className="grid gap-3 sm:grid-cols-2"><input aria-label="공지 검색" placeholder="제목·내용 검색" value={q} onChange={event => setQ(event.target.value)} className={field} /><select aria-label="공지 분류" value={category} onChange={event => setCategory(event.target.value)} className={field}><option value="">모든 분류</option>{Object.entries(NOTICE_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
    {admin ? <div className="flex flex-wrap gap-2">{[["ALL", "전체"], ["PUBLISHED", "게시 중"], ["DRAFT", "임시저장"]].map(([key, label]) => <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)} className={status === key ? button : secondary}>{label}</button>)}</div> : !readOnly && <label className="flex min-h-11 items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={unread} onChange={event => setUnread(event.target.checked)} />안 읽은 공지만</label>}
    <Alert error={list.error} retry={list.reload} />{list.loading && <Loading />}
    {list.data && <><p className="text-xs text-gray-500" aria-live="polite">{list.data.total_count}건</p><ul className={`${panel} divide-y divide-gray-100`}>{list.data.items.map(notice => <li key={notice.id} className="flex flex-wrap items-center gap-3 p-5"><button type="button" className={`min-w-0 flex-1 text-left ${focus}`} onClick={() => admin ? setPreviewId(notice.id) : select(notice.id)}><div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">{notice.is_pinned && <span className="inline-flex items-center gap-1 font-semibold text-navy"><IconPinned size={14} />중요</span>}{NOTICE_CATEGORIES[notice.category]}{notice.is_unread && <span className="font-semibold text-periwinkle">안 읽음</span>}{admin && <span>{notice.status === "DRAFT" ? "임시저장" : "게시 중"}</span>}</div><h3 className="mt-2 break-words font-semibold text-gray-900 [overflow-wrap:anywhere]">{notice.title}</h3><p className="mt-2 text-xs text-gray-400">{date(notice.published_at ?? notice.updated_at)}</p></button>{admin && <button type="button" className={secondary} onClick={() => setEditing(notice)}>수정</button>}</li>)}</ul>{!list.data.items.length && <div className="py-10 text-center text-sm text-gray-500">조건에 맞는 공지가 없습니다.</div>}<div className="flex flex-wrap gap-2">{cursor && <button type="button" className={secondary} onClick={() => setCursor(null)}>처음으로</button>}{list.data.next_cursor && <button type="button" className={secondary} onClick={() => setCursor(list.data!.next_cursor)}>다음 페이지</button>}</div></>}
    {previewId && <Modal title="파트너 화면 미리보기" close={() => setPreviewId(null)}><Alert error={detail.error} retry={detail.reload} />{detail.data ? <NoticeArticle notice={detail.data.item} /> : <Loading />}</Modal>}
  </div>;
}
