"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IconPencil, IconPlus, IconTrash } from "@tabler/icons-react";
import { Button, Chip, DefList, Field, FilterPills, Input, PanelSection, Select, SlideOver, Textarea, focusRing } from "../_shared/ui";
import {
  BoardError, CAMPUSES, CATEGORIES, STAGES, applyChanges, areaFromCampus, autoStage, campusOf, categoryOf, contractEnded, newId, planLabel, stageOf, todayKst, tombstone,
  type BoardCampaign, type BoardLink, type BoardStore, type SatStore, type Stage, type Workspace,
} from "./campaignApi";
import CampaignCoupon from "./CampaignCoupon";

type Save = (mutate: (w: Workspace) => void, done?: string) => Promise<boolean>;

/* ─────────────── 작은 조각 ─────────────── */

const STAGE_TONE: Record<Stage, string> = {
  "기획 완료": "bg-black/[0.05] text-gray-700",
  "쿠폰 완료": "bg-blue-500/10 text-blue-800",
  "진행 중": "bg-navy text-white",
  "종료": "bg-transparent text-gray-500 ring-1 ring-inset ring-gray-200",
};
export function StagePill({ stage }: { stage: Stage }) {
  return <span className={`inline-flex h-5 items-center rounded-full px-2 text-[11px] font-bold whitespace-nowrap ${STAGE_TONE[stage]}`}>{stage}</span>;
}

/** 세틀라이트 매장 뱃지 — 계약 매장 · 플랜 · 파트너 모드 · 계약 끝남 / 세틀라이트에 없음 */
export function SatBadges({ s, known }: { s: SatStore | null | undefined; known: boolean }) {
  if (!known) return null;
  if (!s) return <Chip tone="gray">세틀라이트에 없음</Chip>;
  const ended = contractEnded(s);
  return (
    <span className="inline-flex flex-wrap gap-1">
      {ended ? <Chip tone="red">계약 끝남</Chip> : <Chip tone="navy">세틀라이트 계약 매장</Chip>}
      {!ended && <Chip tone="gray">{planLabel(s.tier)}</Chip>}
      {s.mode && (s.mode === "연동" ? <Chip tone="blue">파트너 모드 연동</Chip> : <Chip tone={s.mode === "미연동" ? "gray" : "amber"}>{s.mode === "미연동" ? "파트너 모드 미연동" : s.mode}</Chip>)}
    </span>
  );
}

function Confirm({ title, body, action, onCancel, onOk }: { title: string; body: string; action: string; onCancel: () => void; onOk: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-4" role="alertdialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="닫기" onClick={onCancel} className="absolute inset-0 bg-gray-900/30 backdrop-blur-[2px] cursor-default" />
      <div className="relative w-full max-w-[380px] rounded-[16px] bg-white p-5 shadow-[0_24px_60px_-20px_rgba(16,24,40,0.45)] animate-[slideover-in_180ms_ease-out] motion-reduce:animate-none">
        <p className="text-[15px] font-bold text-gray-900">{title}</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-gray-600">{body}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onCancel} autoFocus>취소</Button>
          <Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); try { await onOk(); } finally { setBusy(false); } }}>{action}</Button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── 캠페인 추가 · 수정 ─────────────── */

export function CampaignForm({ year, month, edit, onClose, save, onSaved }: {
  year: number; month: number; edit?: BoardCampaign; onClose: () => void; save: Save; onSaved: (id: string, startYear: number) => void;
}) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const base = useMemo(() => ({
    name: edit?.name ?? "", start: edit?.start ?? first, end: edit?.end ?? first, concept: edit?.concept ?? "", guide: edit?.guide ?? "",
  }), [edit, first]);
  const [v, setV] = useState(base);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // 새 캠페인 id 는 폼을 열 때 한 번 — 응답을 못 받고 다시 눌러도 두 개가 생기지 않는다(원본과 같음)
  const idRef = useRef(edit?.id ?? newId());
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => {
    const next = { ...cur, [k]: e.target.value };
    if (k === "start" && next.end < next.start) next.end = next.start;
    return next;
  });

  async function submit() {
    const val = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) as typeof v;
    if (!val.name) return setErr("캠페인명을 적어 주세요.");
    if (!val.start || !val.end || val.start > val.end) return setErr("진행 기간을 확인해 주세요.");
    setErr("");
    setBusy(true);
    const id = idRef.current;
    const ok = await save((w) => {
      const cur = w.campaigns.find((c) => c.id === id);
      if (!edit && !cur) {
        w.campaigns.push({ id, ...val, status: STAGES[0], links: [] });
      } else {
        if (cur) for (const k of Object.keys(val) as (keyof typeof val)[]) cur[k] ??= "";
        applyChanges(cur, edit ? base : { ...cur }, val);
        if (cur && cur.start > cur.end) throw new BoardError("팀원이 수정한 진행 기간을 확인해 주세요.");
      }
    }, edit ? "캠페인을 수정했습니다." : "캠페인을 추가했습니다.");
    setBusy(false);
    if (ok) onSaved(id, Number(val.start.slice(0, 4)));
  }

  return (
    <SlideOver open onClose={onClose} title={edit ? "기획 브리프 수정" : `${month}월 캠페인 추가`} subtitle="원본 보드와 같은 칸 · 저장하면 바로 공유됩니다"
      footer={<><span className="text-[12px] text-red-600 mr-auto" role="alert">{err}</span><Button onClick={onClose}>취소</Button><Button variant="primary" disabled={busy} onClick={() => void submit()}>{busy ? "저장 중" : "저장"}</Button></>}>
      <Field label="캠페인명" required><Input value={v.name} maxLength={100} onChange={set("name")} autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="시작일" required><Input type="date" value={v.start} onChange={set("start")} /></Field>
        <Field label="종료일" required><Input type="date" value={v.end} min={v.start} onChange={set("end")} /></Field>
      </div>
      <Field label="캠페인 콘셉트" hint="누구를 위한 어떤 캠페인인가"><Textarea rows={4} value={v.concept} onChange={set("concept")} /></Field>
      <Field label="원하는 매장 조건 · 분위기" hint="상권 · 영업시간 · 매장 분위기 등"><Textarea rows={4} value={v.guide} onChange={set("guide")} /></Field>
    </SlideOver>
  );
}

/* ─────────────── 캠페인 상세 ─────────────── */

export function CampaignDetail({ c, ws, sat, satOf, liveStores, onClose, onEdit, save, canIssue = false }: {
  c: BoardCampaign; ws: Workspace; sat: { stores: SatStore[]; available: boolean } | null; satOf: Map<string, SatStore | null>;
  liveStores: BoardStore[]; onClose: () => void; onEdit: () => void; save: Save;
  /** 쿠폰 코드 발급 권한(정한 5명) — 있으면 「쿠폰 코드」 칸을 그린다 */
  canIssue?: boolean;
}) {
  const today = todayKst();
  const stage = stageOf(c, today);
  const storeOf = (id: string) => ws.stores.find((s) => s.id === id);
  const [edits, setEdits] = useState<Record<string, { coupon: string; conditions: string; base: { coupon: string; conditions: string } }>>({});
  const [confirm, setConfirm] = useState<null | { title: string; body: string; action: string; run: () => Promise<void> }>(null);
  const [picker, setPicker] = useState(false);
  const [group, setGroup] = useState<"campus" | "category">("campus");
  useEffect(() => { setEdits({}); }, [c.id]);

  const dirty = Object.entries(edits).filter(([sid, e]) => {
    const l = c.links.find((x) => x.storeId === sid);
    return l && ((l.coupon ?? "") !== e.coupon.trim() || (l.conditions ?? "") !== e.conditions.trim());
  });

  async function saveBenefits() {
    const rows = dirty.map(([sid, e]) => {
      return { base: e.base, sid, values: { coupon: e.coupon.trim(), conditions: e.conditions.trim() } };
    });
    const ok = await save((w) => {
      const cur = w.campaigns.find((x) => x.id === c.id);
      if (!cur) throw new BoardError("이미 삭제된 캠페인입니다.");
      for (const r of rows) {
        const link = cur.links.find((x) => x.storeId === r.sid);
        if (link) { link.coupon ??= ""; link.conditions ??= ""; }
        applyChanges(link as Record<string, unknown> | undefined, r.base, r.values);
      }
    }, "매장별 혜택을 저장했습니다.");
    // 저장한 값 그대로인 줄만 지운다 — 저장하는 동안 더 친 글자는 남긴다
    if (ok) setEdits((cur) => Object.fromEntries(Object.entries(cur).filter(([sid, e]) => {
      const r = rows.find((x) => x.sid === sid);
      return !r || e.coupon.trim() !== r.values.coupon || e.conditions.trim() !== r.values.conditions;
    })));
    return ok;
  }
  /** 원본처럼 다른 동작 전에 입력 중인 혜택부터 저장한다 */
  const flush = async () => (dirty.length ? saveBenefits() : true);

  async function setStage(v: string) {
    if (!(await flush())) return;
    await save((w) => applyChanges(w.campaigns.find((x) => x.id === c.id), { stageOverride: c.stageOverride }, { stageOverride: v || null }),
      v ? "진행 단계를 수동으로 지정했습니다." : "자동 진행 단계로 바꿨습니다.");
  }

  const groups = useMemo(() => {
    const m = new Map<string, BoardLink[]>();
    for (const l of c.links) {
      const s = ws.stores.find((x) => x.id === l.storeId);
      const k = s ? (group === "campus" ? campusOf(s) : categoryOf(s)) : "미분류";
      m.set(k, [...(m.get(k) ?? []), l]);
    }
    const order = group === "campus" ? [...CAMPUSES] : [...CATEGORIES];
    return [...m.entries()].sort((a, b) => ((order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99)) || a[0].localeCompare(b[0], "ko"));
  }, [c.links, ws.stores, group]);

  return (
    <>
      <SlideOver open onClose={async () => { if (await flush()) onClose(); }} width="lg" title={c.name || "이름 없는 캠페인"} subtitle={`${c.start} ~ ${c.end}`} badge={<StagePill stage={stage} />}
        footer={<>
          <Button variant="danger" size="sm" icon={<IconTrash />} onClick={() => setConfirm({
            title: "캠페인을 삭제할까요?", body: `‘${c.name}’의 기획 브리프와 매장별 혜택이 함께 삭제됩니다. 원본 보드에서도 사라집니다.`, action: "캠페인 삭제",
            run: async () => {
              const ok = await save((w) => { const i = w.campaigns.findIndex((x) => x.id === c.id); if (i >= 0) w.campaigns[i] = tombstone(c.id); }, "캠페인을 삭제했습니다.");
              if (ok) { setConfirm(null); onClose(); }
            },
          })}>캠페인 삭제</Button>
          <span className="ml-auto" />
          <Button size="sm" onClick={async () => { if (await flush()) onClose(); }}>닫기</Button>
        </>}>
        <PanelSection title="진행 단계">
          <div className="flex items-center gap-2">
            <Select aria-label="진행 단계" value={c.stageOverride && (STAGES as readonly string[]).includes(c.stageOverride) ? c.stageOverride : ""} onChange={(e) => void setStage(e.target.value)} className="!w-auto">
              <option value="">자동 · {autoStage(c, today)}</option>
              <optgroup label="수동 지정">{STAGES.map((s) => <option key={s} value={s}>{s}</option>)}</optgroup>
            </Select>
            <span className="text-[12px] text-gray-500">자동 = 날짜 · 매장 연결로</span>
          </div>
        </PanelSection>

        <PanelSection title="기획 브리프" actions={<Button size="sm" variant="ghost" icon={<IconPencil />} onClick={async () => { if (await flush()) onEdit(); }}>수정</Button>}>
          <DefList items={[{ label: "기간", value: `${c.start} ~ ${c.end}` }, { label: "참여 매장", value: `${c.links.length}곳` }]} />
          <Brief label="콘셉트" text={c.concept} />
          <Brief label="원하는 매장 조건 · 분위기" text={c.guide} />
        </PanelSection>

        <PanelSection title={`참여 매장 ${c.links.length}곳`} actions={
          <div className="flex items-center gap-1.5">
            {c.links.length > 0 && <FilterPills<"campus" | "category"> soft value={group} onChange={setGroup} options={[{ key: "campus", label: "상권별" }, { key: "category", label: "업종별" }]} />}
            <Button size="sm" variant="secondary" icon={<IconPlus />} onClick={async () => { if (await flush()) setPicker(true); }}>매장 연결</Button>
          </div>
        }>
          {c.links.length === 0 ? (
            <p className="rounded-[12px] border border-dashed border-gray-300 px-4 py-6 text-center text-[13px] text-gray-500">매장 모집 대기 · 「매장 연결」로 보드 매장이나 세틀라이트 계약 매장을 고릅니다</p>
          ) : (
            <div className="space-y-4">
              {groups.map(([g, links]) => (
                <div key={g}>
                  <p className="text-[12px] font-bold text-gray-700 mb-1.5">{g} <span className="font-medium text-gray-400">{links.length}곳</span></p>
                  <ul className="space-y-2">
                    {links.map((l) => {
                      const s = storeOf(l.storeId);
                      const e = edits[l.storeId] ?? { coupon: l.coupon ?? "", conditions: l.conditions ?? "", base: { coupon: l.coupon ?? "", conditions: l.conditions ?? "" } };
                      const put = (k: "coupon" | "conditions") => (ev: { target: { value: string } }) => setEdits((cur) => ({ ...cur, [l.storeId]: { ...e, [k]: ev.target.value } }));
                      return (
                        <li key={l.storeId} className="rounded-[12px] border border-black/[0.06] bg-white p-3">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-bold text-gray-900">{s?.name ?? "(알 수 없는 매장)"}</p>
                              <p className="text-[11.5px] text-gray-500 mt-0.5">{s ? `${group === "campus" ? categoryOf(s) : campusOf(s)} · ${s.location || "위치 미기재"}${s.deleted ? " · DB에서 삭제됨" : ""}` : ""}</p>
                              <div className="mt-1.5"><SatBadges s={satOf.get(l.storeId)} known={Boolean(sat?.available)} /></div>
                            </div>
                            <Button size="sm" variant="ghost" aria-label={`${s?.name ?? "매장"} 빼기`} onClick={() => setConfirm({
                              title: "이 캠페인에서 매장을 뺄까요?", body: `‘${s?.name ?? "매장"}’의 연결과 입력한 혜택이 삭제됩니다.`, action: "매장 빼기",
                              run: async () => {
                                if (!(await flush())) return;
                                const ok = await save((w) => { const cur = w.campaigns.find((x) => x.id === c.id); if (cur) cur.links = cur.links.filter((x) => x.storeId !== l.storeId); }, "이 캠페인에서 매장을 뺐습니다.");
                                if (ok) setConfirm(null);
                              },
                            })}>빼기</Button>
                          </div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <Input aria-label={`${s?.name ?? ""} 쿠폰 혜택`} placeholder="쿠폰 혜택" value={e.coupon} onChange={put("coupon")} />
                            <Input aria-label={`${s?.name ?? ""} 사용 조건`} placeholder="사용 조건 (없으면 비움)" value={e.conditions} onChange={put("conditions")} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              <div className="flex items-center justify-end gap-2">
                {dirty.length > 0 && <span className="text-[12px] text-amber-700">저장 안 된 혜택 {dirty.length}곳</span>}
                <Button variant="primary" size="sm" disabled={!dirty.length} onClick={() => void saveBenefits()}>혜택 저장</Button>
              </div>
            </div>
          )}
        </PanelSection>

        {canIssue && <CampaignCoupon c={c} ws={ws} flush={flush} />}
      </SlideOver>
      {picker && <StorePicker c={c} liveStores={liveStores} sat={sat} satOf={satOf} save={save} onClose={() => setPicker(false)} />}
      {confirm && <Confirm title={confirm.title} body={confirm.body} action={confirm.action} onCancel={() => setConfirm(null)} onOk={confirm.run} />}
    </>
  );
}

function Brief({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-3">
      <p className="text-[12px] font-semibold text-gray-500">{label}</p>
      <p className={`mt-0.5 text-[13.5px] leading-relaxed whitespace-pre-wrap ${text ? "text-gray-900" : "text-gray-400"}`}>{text || "아직 비어 있음"}</p>
    </div>
  );
}

/* ─────────────── 매장 고르기 ─────────────── */

type Src = "board" | "sat";

function StorePicker({ c, liveStores, sat, satOf, save, onClose }: {
  c: BoardCampaign; liveStores: BoardStore[]; sat: { stores: SatStore[]; available: boolean } | null; satOf: Map<string, SatStore | null>; save: Save; onClose: () => void;
}) {
  const [src, setSrc] = useState<Src>("board");
  const [area, setArea] = useState("");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [pickB, setPickB] = useState<Set<string>>(new Set());
  const [pickS, setPickS] = useState<Set<number>>(new Set());
  const linked = new Set(c.links.map((l) => l.storeId));
  /** 세틀라이트 매장 → 이미 보드에 있는 매장 id */
  const boardBySat = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of liveStores) { const hit = satOf.get(s.id); if (hit && !m.has(hit.restaurant_id)) m.set(hit.restaurant_id, s.id); }
    return m;
  }, [liveStores, satOf]);
  const needle = q.trim().toLowerCase();

  const boardRows = liveStores.filter((s) => (!area || campusOf(s) === area) && (!cat || categoryOf(s) === cat)
    && (!needle || [s.name, s.area, s.location, categoryOf(s)].some((x) => (x ?? "").toLowerCase().includes(needle))));
  const satRows = (sat?.stores ?? []).filter((s) => !contractEnded(s) && (!area || areaFromCampus(s.campus) === area)
    && (!needle || s.name.toLowerCase().includes(needle))).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const areas = ["", ...CAMPUSES];
  const n = pickB.size + pickS.size;

  async function attach() {
    const satPicked = (sat?.stores ?? []).filter((s) => pickS.has(s.restaurant_id));
    const ok = await save((w) => {
      const cur = w.campaigns.find((x) => x.id === c.id);
      if (!cur) throw new BoardError("이미 삭제된 캠페인입니다.");
      const ids = [...pickB];
      for (const s of satPicked) {
        const have = boardBySat.get(s.restaurant_id) ?? w.stores.find((b) => !b.deleted && b.name.trim() === s.name.trim())?.id;
        if (have) { ids.push(have); continue; }
        // 보드에 없는 세틀라이트 계약 매장 — 보드에 새 매장으로 넣는다(원본 「신규 등록」과 같은 칸)
        const id = newId();
        w.stores.push({ id, name: s.name, area: areaFromCampus(s.campus) || "미분류", location: "", category: "미분류" });
        ids.push(id);
      }
      for (const id of ids) {
        if (!w.stores.some((s) => s.id === id && !s.deleted)) throw new BoardError("선택한 매장이 DB에서 삭제됐습니다. 새로고침해 주세요.");
        if (!cur.links.some((l) => l.storeId === id)) cur.links.push({ storeId: id, coupon: "", conditions: "", status: "후보", memo: "" });
      }
    }, "매장을 연결했습니다.");
    if (ok) onClose();
  }

  return (
    <SlideOver open onClose={onClose} title="매장 연결" subtitle={c.name} width="lg"
      footer={<><span className="text-[12px] text-gray-500 mr-auto">{pickS.size > 0 ? "보드에 없는 세틀라이트 매장은 보드 매장 DB에 새로 추가됩니다(업종 미분류)" : ""}</span><Button onClick={onClose}>취소</Button><Button variant="primary" disabled={!n} onClick={() => void attach()}>{n}곳 연결</Button></>}>
      <div className="space-y-3">
        <FilterPills<Src> value={src} onChange={setSrc} label="매장 출처" options={[
          { key: "board", label: "보드 매장 DB", count: liveStores.length },
          ...(sat?.available ? [{ key: "sat" as Src, label: "세틀라이트 계약 매장", count: (sat.stores ?? []).filter((s) => !contractEnded(s)).length }] : []),
        ]} />
        {!sat?.available && sat && <p className="text-[12px] text-gray-500">세틀라이트 매장 목록을 못 읽어 보드 매장만 고를 수 있습니다.</p>}
        <FilterPills<string> soft value={area} onChange={setArea} label="캠퍼스" options={areas.map((a) => ({ key: a, label: a || "전체" }))} />
        <div className="flex gap-2">
          {src === "board" && (
            <Select aria-label="업종" value={cat} onChange={(e) => setCat(e.target.value)} className="!w-[150px]">
              <option value="">전체 업종</option>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}
            </Select>
          )}
          <Input type="search" placeholder="매장명 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="매장 검색" />
        </div>
        <ul className="divide-y divide-black/[0.05] rounded-[12px] border border-black/[0.06]">
          {src === "board" && boardRows.map((s) => {
            const on = linked.has(s.id);
            return (
              <PickRow key={s.id} checked={on || pickB.has(s.id)} disabled={on} onToggle={() => setPickB((cur) => toggle(cur, s.id))}
                title={s.name} sub={`${campusOf(s)} · ${categoryOf(s)}${s.location ? ` · ${s.location}` : ""}${on ? " · 연결됨" : ""}`}
                badges={<SatBadges s={satOf.get(s.id)} known={Boolean(sat?.available)} />} />
            );
          })}
          {src === "sat" && satRows.map((s) => {
            const bid = boardBySat.get(s.restaurant_id);
            const on = Boolean(bid && linked.has(bid));
            return (
              <PickRow key={s.restaurant_id} checked={on || pickS.has(s.restaurant_id)} disabled={on} onToggle={() => setPickS((cur) => toggle(cur, s.restaurant_id))}
                title={s.name} sub={`${s.campus || "캠퍼스 미지정"}${bid ? " · 보드에 있음" : " · 보드에 없음(새로 추가)"}${on ? " · 연결됨" : ""}`}
                badges={<SatBadges s={s} known />} />
            );
          })}
          {(src === "board" ? boardRows : satRows).length === 0 && <li className="px-4 py-8 text-center text-[13px] text-gray-500">고를 매장이 없습니다</li>}
        </ul>
      </div>
    </SlideOver>
  );
}

function toggle<T>(set: Set<T>, v: T): Set<T> {
  const n = new Set(set);
  if (n.has(v)) n.delete(v); else n.add(v);
  return n;
}

function PickRow({ checked, disabled, onToggle, title, sub, badges }: { checked: boolean; disabled: boolean; onToggle: () => void; title: string; sub: string; badges: ReactNode }) {
  return (
    <li>
      <label className={`flex items-start gap-3 px-3 py-2.5 ${disabled ? "opacity-60" : "cursor-pointer hover:bg-navy/[0.03]"}`}>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} className={`mt-1 h-4 w-4 accent-[#060073] ${focusRing}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-gray-900">{title}</span>
          <span className="block text-[11.5px] text-gray-500">{sub}</span>
          <span className="mt-1 block">{badges}</span>
        </span>
      </label>
    </li>
  );
}
