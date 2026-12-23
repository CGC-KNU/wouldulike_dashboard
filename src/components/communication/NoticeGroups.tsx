"use client";
import { useEffect, useState } from "react";
import type { CommunicationApi, NoticeGroup, Page } from "@/lib/communication/types";
import { useCommand, useDebounced, useQuery } from "@/lib/communication/client";
import { StorePicker } from "./AudiencePicker";
import { Alert, button, field, Loading, Modal, panel, secondary } from "./ui";

type Reference = { id: string; title: string; status: string; version: string };
type Preview = Page<Reference> & { preview_token: string; group: NoticeGroup };

function DeleteGroup({ api, group, close, saved }: { api: CommunicationApi; group: NoticeGroup; close: () => void; saved: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [groups, setGroups] = useState<NoticeGroup[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const command = useCommand(api);
  useEffect(() => {
    let alive = true; setPreview(null); setChoices({}); setError("");
    void (async () => {
      let result = await api<Preview>(`groups/${group.id}/delete-preview?limit=100`);
      const refs = [...result.items]; const token = result.preview_token;
      while (result.next_cursor) {
        result = await api<Preview>(`groups/${group.id}/delete-preview?limit=100&preview_token=${encodeURIComponent(token)}&cursor=${encodeURIComponent(result.next_cursor)}`);
        refs.push(...result.items);
      }
      const alternatives: NoticeGroup[] = []; let cursor: string | null = null;
      do {
        const page: Page<NoticeGroup> = await api(`groups?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        alternatives.push(...page.items.filter(g => g.id !== group.id)); cursor = page.next_cursor;
      } while (cursor);
      if (alive) { setPreview({ ...result, items: refs, preview_token: token }); setGroups(alternatives); }
    })().catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [api, group.id, refresh]);
  const submit = async () => {
    if (!preview || preview.items.some(n => !choices[n.id])) return;
    const result = await command.execute(`groups/${group.id}/delete`, "POST", {
      expected_version: preview.group.version, preview_token: preview.preview_token,
      replacements: preview.items.map(n => ({ notice_id: n.id, expected_version: n.version, replacement: choices[n.id] === "temporary" ? { kind: "TEMPORARY" } : { kind: "EXISTING", group_id: choices[n.id] } }))
    });
    if (result) saved();
  };
  return <Modal title={`${group.name} 삭제`} close={close}><p className="text-sm text-gray-600">게시·임시저장·회수 공지의 연결을 각각 대체합니다. 임시 그룹을 선택한 공지들은 현재 구성을 복사한 그룹 하나를 공유합니다.</p><Alert error={error || command.error} retry={() => { setRefresh(x => x + 1); command.clearError(); }} />{!preview && !error && <Loading />}{preview && <div className="my-4 space-y-3">{preview.items.length === 0 && <p>연결된 공지가 없습니다.</p>}{preview.items.map(n => <label key={n.id} className="block space-y-2 rounded-xl border p-3 text-sm"><span>{n.title} · {n.status === "PUBLISHED" ? "게시 중" : n.status === "DRAFT" ? "임시저장" : "회수"}</span><select aria-label={`${n.title} 대체 그룹`} className={field} value={choices[n.id] ?? ""} onChange={e => setChoices({ ...choices, [n.id]: e.target.value })}><option value="">대체 방법 선택</option><option value="temporary">현재 구성으로 새 그룹 생성</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name} · {g.member_count}곳</option>)}</select></label>)}</div>}<button type="button" disabled={!preview || command.busy || preview.items.some(n => !choices[n.id])} className={button} onClick={() => void submit()}>대체 후 그룹 삭제</button></Modal>;
}

function GroupEditor({ api, group, close, saved }: { api: CommunicationApi; group: NoticeGroup | null; close: () => void; saved: () => void }) {
  const detail = useQuery<{ item: NoticeGroup }>(api, group ? `groups/${group.id}` : null);
  const [name, setName] = useState(group?.name ?? "");
  const [ids, setIds] = useState<number[]>([]);
  const [version, setVersion] = useState<string | null>(null);
  const command = useCommand(api);
  useEffect(() => { if (detail.data && version === null) { setName(detail.data.item.name); setIds(detail.data.item.restaurant_ids ?? []); setVersion(detail.data.item.version); } }, [detail.data, version]);
  return <Modal title={group ? "공유 그룹 편집" : "새 공지 그룹"} close={close}><form className="space-y-4" onSubmit={async e => { e.preventDefault(); const result = await command.execute(group ? `groups/${group.id}` : "groups", group ? "PATCH" : "POST", { name, restaurant_ids: ids, ...(group ? { expected_version: version } : {}) }); if (result) saved(); }}><p className="text-sm text-amber-800">구성 변경은 이 그룹을 사용하는 모든 공지에 적용됩니다.</p><label className="block text-sm">그룹 이름<input required disabled={Boolean(group && !version)} maxLength={100} value={name} onChange={e => setName(e.target.value)} className={field} /></label><Alert error={detail.error || command.error} retry={detail.reload} />{group && !version ? <Loading /> : <StorePicker api={api} selected={ids} onChange={setIds} />}<button type="submit" disabled={command.busy || Boolean(group && !version)} className={button}>그룹 저장</button>{command.error && group && <button type="button" className={secondary} onClick={() => { setVersion(null); detail.reload(); }}>최신 구성 다시 불러오기</button>}</form></Modal>;
}

export default function NoticeGroups({ api, changed }: { api: CommunicationApi; changed: () => void }) {
  const [q, setQ] = useState(""); const search = useDebounced(q);
  const [cursor, setCursor] = useState<string | null>(null);
  const [editing, setEditing] = useState<NoticeGroup | null | undefined>();
  const [deleting, setDeleting] = useState<NoticeGroup | null>(null);
  const [unassigned, setUnassigned] = useState(false);
  const [message, setMessage] = useState("");
  const list = useQuery<Page<NoticeGroup>>(api, `groups?q=${encodeURIComponent(search)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  const summary = useQuery<{ unassigned_count: number }>(api, "audience-summary");
  useEffect(() => setCursor(null), [search]);
  const saved = () => { setCursor(null); setEditing(undefined); setDeleting(null); list.reload(); summary.reload(); changed(); setMessage("그룹 변경을 저장했습니다."); };
  return <section className={`${panel} space-y-4 p-5`}><header className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">공지 대상 그룹</h3><button type="button" className={secondary} onClick={() => setEditing(null)}>그룹 만들기</button></header>{message && <p role="status" className="text-sm text-emerald-800">{message}</p>}<Alert error={list.error || summary.error} retry={() => { list.reload(); summary.reload(); }} />{summary.data && <button type="button" className="text-left text-sm text-amber-800 underline" onClick={() => setUnassigned(true)}>어떤 그룹에도 속하지 않은 매장이 {summary.data.unassigned_count}곳 있습니다. 목록 보기</button>}<input aria-label="그룹 검색" className={field} placeholder="그룹 이름 검색" value={q} onChange={e => setQ(e.target.value)} /><ul className="divide-y">{list.data?.items.map(g => <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="text-sm">{g.name} · {g.member_count}곳 · 공지 {g.notice_count}건</span><div className="flex gap-2"><button type="button" className={secondary} onClick={() => setEditing(g)}>편집</button><button type="button" className={secondary} onClick={() => setDeleting(g)}>삭제</button></div></li>)}</ul><div className="flex gap-2">{cursor && <button type="button" className={secondary} onClick={() => setCursor(null)}>처음으로</button>}{list.data?.next_cursor && <button type="button" className={secondary} onClick={() => setCursor(list.data!.next_cursor)}>다음 그룹</button>}</div>{editing !== undefined && <GroupEditor api={api} group={editing} close={() => setEditing(undefined)} saved={saved} />}{deleting && <DeleteGroup api={api} group={deleting} close={() => setDeleting(null)} saved={saved} />}{unassigned && <Modal title="그룹에 속하지 않은 매장" close={() => setUnassigned(false)}><StorePicker api={api} selected={[]} onChange={() => {}} unassignedOnly readOnly /></Modal>}</section>;
}
