"use client";

import { useMemo, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { Button, Empty, Field, FilterPills, Input, Select, SlideOver, Table, Td, Th, surface } from "../_shared/ui";
import { CAMPUSES, CATEGORIES, applyChanges, campusOf, categoryOf, contractEnded, newId, type BoardStore, type SatStore, type Workspace } from "./campaignApi";
import { SatBadges } from "./CampaignPanels";

type Save = (mutate: (w: Workspace) => void, done?: string) => Promise<boolean>;
type SatF = "" | "contract" | "linked" | "ended" | "none";

/**
 * 보드 매장 DB — 원본 「제휴 매장 DB」와 같은 데이터(1213).
 * 거르기: 캠퍼스 · 업종 · 세틀라이트 상태(계약 매장 · 파트너 모드 연동 · 계약 끝남 · 세틀라이트에 없음) · 검색.
 * 삭제는 원본처럼 deleted 표시만 — 이미 연결된 캠페인의 매장 · 혜택 기록은 남는다.
 */
export default function StoreDb({ ws, sat, satOf, save }: {
  ws: Workspace; sat: { stores: SatStore[]; available: boolean } | null; satOf: Map<string, SatStore | null>; save: Save;
}) {
  const stores = ws.stores.filter((s) => !s.deleted);
  const [area, setArea] = useState("");
  const [cat, setCat] = useState("");
  const [sf, setSf] = useState<SatF>("");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<BoardStore | "new" | null>(null);
  const [del, setDel] = useState<BoardStore | null>(null);
  const known = Boolean(sat?.available);

  const areas = useMemo(() => {
    const extra = [...new Set(stores.map(campusOf))].filter((a) => !CAMPUSES.includes(a)).sort((a, b) => a.localeCompare(b, "ko"));
    return [...CAMPUSES, ...extra];
  }, [stores]);
  const uses = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of ws.campaigns) for (const l of c.links) m.set(l.storeId, (m.get(l.storeId) ?? 0) + 1);
    return m;
  }, [ws.campaigns]);
  const satKind = (s: BoardStore): SatF => {
    const hit = satOf.get(s.id);
    if (!hit) return "none";
    if (contractEnded(hit)) return "ended";
    return hit.mode === "연동" ? "linked" : "contract";
  };
  const needle = q.trim().toLowerCase();
  const rows = stores.filter((s) => (!area || campusOf(s) === area) && (!cat || categoryOf(s) === cat)
    && (!sf || (sf === "contract" ? ["contract", "linked"].includes(satKind(s)) : satKind(s) === sf))
    && (!needle || [s.name, s.area, s.location, categoryOf(s)].some((x) => (x ?? "").toLowerCase().includes(needle))));
  const matched = stores.filter((s) => satOf.get(s.id)).length;
  const count = (k: SatF) => stores.filter((s) => (k === "contract" ? ["contract", "linked"].includes(satKind(s)) : satKind(s) === k)).length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="text-[12.5px] text-gray-500">
          등록 매장 <b className="text-gray-900 tabular-nums">{stores.length}</b>곳
          {known && <> · 세틀라이트와 맞춘 매장 <b className="text-gray-900 tabular-nums">{matched}</b>곳</>}
        </span>
        <div className="ml-auto"><Button variant="primary" icon={<IconPlus />} onClick={() => setEdit("new")}>매장 등록</Button></div>
      </div>
      <div className={`${surface} p-3 mb-3 space-y-2.5`}>
        <FilterPills<string> soft label="캠퍼스" value={area} onChange={setArea}
          options={[{ key: "", label: "전체", count: stores.length }, ...areas.map((a) => ({ key: a, label: a, count: stores.filter((s) => campusOf(s) === a).length }))]} />
        {known && (
          <FilterPills<SatF> soft label="세틀라이트 상태" value={sf} onChange={setSf} options={[
            { key: "", label: "세틀라이트 전체" },
            { key: "contract", label: "계약 매장", count: count("contract") },
            { key: "linked", label: "파트너 모드 연동", count: count("linked") },
            { key: "ended", label: "계약 끝남", count: count("ended") },
            { key: "none", label: "세틀라이트에 없음", count: count("none") },
          ]} />
        )}
        <div className="flex flex-wrap gap-2">
          <Select aria-label="업종" value={cat} onChange={(e) => setCat(e.target.value)} className="!w-[160px]">
            <option value="">전체 업종</option>{[...new Set([...CATEGORIES, ...stores.map(categoryOf)])].map((x) => <option key={x}>{x}</option>)}
          </Select>
          <Input type="search" aria-label="매장 검색" placeholder="매장명 · 상권 · 업종 검색" value={q} onChange={(e) => setQ(e.target.value)} className="!w-[260px] max-w-full" />
        </div>
      </div>
      <div className={`${surface} overflow-hidden`}>
        {rows.length === 0 ? <Empty title={needle ? "검색 결과가 없습니다" : "조건에 맞는 매장이 없습니다"} /> : (
          <Table minWidth="54rem">
            <thead><tr><Th>매장명</Th><Th>상권</Th><Th>업종</Th><Th>세틀라이트</Th><Th align="right">캠페인</Th><Th align="right"><span className="sr-only">관리</span></Th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-navy/[0.02]">
                  <Td><b className="text-gray-900">{s.name}</b>{s.location && <span className="block text-[11.5px] text-gray-500">{s.location}</span>}</Td>
                  <Td>{s.area || "-"}</Td>
                  <Td>{categoryOf(s)}</Td>
                  <Td><SatBadges s={satOf.get(s.id)} known={known} />{!known && <span className="text-[12px] text-gray-400">{sat ? "못 읽음" : "읽는 중"}</span>}</Td>
                  <Td align="right" numeric>{uses.get(s.id) ?? 0}</Td>
                  <Td align="right">
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEdit(s)}>수정</Button>
                      <Button size="sm" variant="ghost" className="!text-red-600" onClick={() => setDel(s)}>삭제</Button>
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {edit && <StoreForm s={edit === "new" ? null : edit} area={area} cat={cat} save={save} onClose={() => setEdit(null)} />}
      {del && (
        <SlideOver open onClose={() => setDel(null)} title="매장 DB에서 삭제할까요?" subtitle={del.name}
          footer={<><span className="mr-auto" /><Button onClick={() => setDel(null)}>취소</Button><Button variant="danger" onClick={async () => {
            const ok = await save((w) => { const t = w.stores.find((x) => x.id === del.id); if (t) t.deleted = true; }, "매장 DB에서 삭제했습니다.");
            if (ok) setDel(null);
          }}>DB에서 삭제</Button></>}>
          <p className="text-[13px] leading-relaxed text-gray-700">‘{del.name}’을 매장 목록과 새 캠페인 선택 목록에서 뺍니다. 이미 연결된 캠페인의 매장과 혜택 기록은 남습니다.</p>
        </SlideOver>
      )}
    </>
  );
}

function StoreForm({ s, area, cat, save, onClose }: { s: BoardStore | null; area: string; cat: string; save: Save; onClose: () => void }) {
  const base = { name: s?.name ?? "", area: s?.area ?? area, location: s?.location ?? "", category: s ? categoryOf(s) : cat };
  const [v, setV] = useState(base);
  const [err, setErr] = useState("");
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }));
  async function submit() {
    const val = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) as typeof v;
    if (Object.values(val).some((x) => !x)) return setErr("매장 정보를 모두 입력해 주세요.");
    setErr("");
    const ok = await save((w) => {
      if (s) {
        const t = w.stores.find((x) => x.id === s.id && !x.deleted);
        if (t) for (const k of Object.keys(val) as (keyof typeof val)[]) t[k] ??= "";
        applyChanges(t, { ...base, category: s.category ?? "" }, val);
      }
      else w.stores.push({ id: newId(), ...val });
    }, "매장을 저장했습니다.");
    if (ok) onClose();
  }
  return (
    <SlideOver open onClose={onClose} title={s ? "매장 수정" : "매장 신규 등록"} subtitle="원본 보드 「제휴 매장 DB」와 같은 칸"
      footer={<><span className="text-[12px] text-red-600 mr-auto" role="alert">{err}</span><Button onClick={onClose}>취소</Button><Button variant="primary" onClick={() => void submit()}>매장 저장</Button></>}>
      <Field label="매장명" required><Input value={v.name} onChange={set("name")} autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="상권" required>
          <Input value={v.area} onChange={set("area")} list="campaign-areas" placeholder="경북대" />
          <datalist id="campaign-areas">{CAMPUSES.map((a) => <option key={a} value={a} />)}</datalist>
        </Field>
        <Field label="업종" required>
          <Select value={v.category} onChange={set("category")}>
            <option value="" disabled>선택해 주세요</option>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="상세 위치" required><Input value={v.location} onChange={set("location")} placeholder="북문 도보 5분" /></Field>
    </SlideOver>
  );
}
