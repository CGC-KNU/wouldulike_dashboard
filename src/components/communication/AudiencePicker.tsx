"use client";
import { useEffect, useState } from "react";
import type { AudienceStore, CommunicationApi, NoticeGroup, Page } from "@/lib/communication/types";
import { useDebounced, useQuery } from "@/lib/communication/client";
import { Alert, field, secondary } from "./ui";

export type AudienceSelection = { group_ids: string[]; direct_restaurant_ids: number[] };

export function StorePicker({ api, selected, onChange, unassignedOnly = false, readOnly = false }: { api: CommunicationApi; selected: number[]; onChange: (ids: number[]) => void; unassignedOnly?: boolean; readOnly?: boolean }) {
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => setCursor(null), [search, unassignedOnly]);
  const params = new URLSearchParams({ q: search, limit: "50", ...(cursor ? { cursor } : {}), ...(unassignedOnly ? { unassigned_only: "true" } : {}) });
  const query = useQuery<Page<AudienceStore>>(api, `audience-stores?${params}`);
  return <div className="space-y-2"><input aria-label="대상 매장 검색" placeholder="전체 등록 매장 이름·주소·ID 검색" className={field} value={q} onChange={e => setQ(e.target.value)} /><Alert error={query.error} retry={query.reload} /><p className="text-xs text-gray-500">선택 {selected.length}곳 · 검색 결과 {query.data?.total_count ?? "—"}곳</p><div className="max-h-64 overflow-auto rounded-xl border p-3">{query.data?.items.map(store => <label key={store.restaurant_id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={readOnly} checked={selected.includes(store.restaurant_id)} onChange={e => onChange(e.target.checked ? [...selected, store.restaurant_id] : selected.filter(id => id !== store.restaurant_id))} /><span>{store.name} · #{store.restaurant_id}<span className="block text-xs text-gray-500">{store.address ?? "주소 없음"}</span></span></label>)}</div><div className="flex gap-2">{cursor && <button type="button" className={secondary} onClick={() => setCursor(null)}>처음으로</button>}{query.data?.next_cursor && <button type="button" className={secondary} onClick={() => setCursor(query.data!.next_cursor)}>다음 매장</button>}{selected.length > 0 && <button type="button" className={secondary} onClick={() => onChange([])}>선택 비우기</button>}</div></div>;
}

export function AudiencePicker({ api, value, onChange, onRevision }: { api: CommunicationApi; value: AudienceSelection; onChange: (value: AudienceSelection) => void; onRevision: (revision: string) => void }) {
  const [groups, setGroups] = useState<NoticeGroup[]>([]);
  const [revision, setRevision] = useState("");
  const [error, setError] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(0);
  const summary = useQuery<{ unassigned_count: number }>(api, "audience-summary");
  useEffect(() => {
    let alive = true;
    void (async () => {
      let cursor: string | null = null; const all: NoticeGroup[] = []; let rev = "";
      do {
        const page: Page<NoticeGroup> & { audience_revision: string } = await api(`groups?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        if (rev && rev !== page.audience_revision) throw new Error("그룹이 변경되었습니다. 다시 불러와 주세요.");
        rev = page.audience_revision; all.push(...page.items); cursor = page.next_cursor;
      } while (cursor);
      if (alive) { setGroups(all); setRevision(rev); onRevision(rev); setError(""); }
    })().catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [api, refresh, onRevision]);
  const selectionKey = JSON.stringify(value);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const members = new Set(value.direct_restaurant_ids);
      for (const id of value.group_ids) {
        const { item } = await api<{ item: NoticeGroup }>(`groups/${id}`);
        for (const rid of item.restaurant_ids ?? []) members.add(rid);
      }
      if (alive) setCount(members.size);
    })().catch(() => { if (alive) setCount(null); });
    return () => { alive = false; };
  }, [api, selectionKey, revision]); // eslint-disable-line react-hooks/exhaustive-deps
  return <fieldset className="space-y-4 rounded-xl border p-4"><legend className="px-2 text-sm font-semibold">공지 대상</legend><p className="text-sm">중복을 제외한 대상 {count ?? "—"}곳</p><Alert error={error || summary.error} retry={() => { setRefresh(x => x + 1); summary.reload(); }} />{summary.data && <p className="text-sm text-amber-800">어떤 그룹에도 속하지 않은 매장이 {summary.data.unassigned_count}곳 있습니다.</p>}<div className="max-h-48 overflow-auto">{groups.map(group => <label key={group.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.group_ids.includes(group.id)} onChange={e => onChange({ ...value, group_ids: e.target.checked ? [...value.group_ids, group.id] : value.group_ids.filter(id => id !== group.id) })} />{group.name} · {group.member_count}곳</label>)}</div><button type="button" className={secondary} onClick={() => setRefresh(x => x + 1)}>최신 대상 확인</button><details><summary className="cursor-pointer py-2 text-sm font-semibold">매장 직접 선택</summary><p className="mb-3 text-xs text-gray-500">저장하면 재사용할 수 있는 일반 그룹으로 만들어집니다.</p><StorePicker api={api} selected={value.direct_restaurant_ids} onChange={direct_restaurant_ids => onChange({ ...value, direct_restaurant_ids })} /></details></fieldset>;
}
