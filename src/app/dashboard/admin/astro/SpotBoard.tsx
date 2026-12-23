"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconCopy, IconDownload, IconExternalLink, IconPlus, IconRefresh, IconSearch } from "@tabler/icons-react";
import { APP_CATEGORIES, type StoreRow } from "@/lib/draft/types";
import { looseToISO } from "@/lib/draft/dates";
import {
  ALL_SPOT_STAGES, SPOT_CONTRACTED, SPOT_PRODUCTS, SPOT_SIDE_STAGES, SPOT_STAGES,
  basePrice, partnerPriced, productOf, spotAmount, type SpotJob, type SpotStage,
} from "@/lib/draft/spot";
import { KIND_LABEL, type StoresDoc } from "@/lib/hubble";
import { SPOT_LEAD_CAMPUSES, leadSignal, pickSpotLeads, type SpotLead } from "@/lib/spotLeads";
import StorePicker from "./StorePicker";
import {
  Button, Card, Chip, DraftBadge, Empty, Field, Input, Kpi, Notice, PageHeader,
  PanelSection, Select, Skeleton, SlideOver, Table, Td, Textarea, Th, agoLabel, focusRing, rowClickable, todayLocal, type ChipTone,
} from "../_shared/ui";

/**
 * Astro · 스팟 제작 — 제휴와 별개로 파는 콘텐츠 제작 건 (민열님 0914).
 *
 * ## 왜 따로 있나
 *
 * 파트너 매장은 **월 구독**이고 스팟은 **한 편씩** 파는 것이다.
 * 서서맥주·후추처럼 제휴를 안 해도 사 가는 곳이 있어서, 후보·매장 파이프라인에 얹으면
 * 영업 숫자에 제작 건이 섞인다. 담당도 다르다 — 스팟은 윤지님이 맡는다.
 *
 * ## 흐름이 영업과 다르다
 *
 * 계약이 끝이 아니다. 계약 뒤에 **촬영 · 편집 · 납품**이 붙고 돈은 납품 뒤에 들어온다.
 *   컨택 → 미팅 → 기획안 → 계약 → 촬영 → 편집 → 납품 → 정산
 *
 * ## 기획안
 *
 * 미팅에 들고 갈 5장짜리 기획안은 윤지님 교안의 파이프라인이 만든다.
 * 그 첫 단계인 **카카오맵 리서치**만 여기서 대신 해 준다 — 주소나 상호를 넣으면
 * 메뉴·가격·영업시간·리뷰·태그를 긁어 오고, 교안의 프롬프트에 채워 복사까지 해 준다.
 * **기획안 문장을 여기서 쓰지는 않는다.** 소구점을 고르는 건 판단이라 사람이 한다.
 */

const STAGE_TONE: Record<string, ChipTone> = {
  컨택: "gray", 미팅: "blue", 기획안: "blue", 계약: "navy",
  촬영: "amber", 편집: "amber", 납품: "green", 정산: "green",
  보류: "gray", 거절: "red",
};
/** 한 건의 금액. 0 은 '무료'로 읽는다 — 첫 건을 그냥 주는 일이 있다. */
const won = (n: number | null) => (n === null ? "-" : n === 0 ? "무료" : `${n.toLocaleString()}원`);
/** 여러 건을 더한 값. 합계가 0 인 건 '무료'가 아니라 **받을 게 없다**는 뜻이라 그냥 0원으로 적는다. */
const sumWon = (n: number) => `${n.toLocaleString()}원`;

export default function SpotBoard({ actor }: { actor: string }) {
  const [spots, setSpots] = useState<SpotJob[] | null>(null);
  const [draft, setDraft] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<NewSpotPrefill | true | false>(false);
  const [planning, setPlanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [stores, setStores] = useState<StoreRow[] | null>(null);
  useEffect(() => {
    fetch("/api/astro/stores").then((r) => r.json()).then((d) => setStores((d.stores ?? []) as StoreRow[])).catch(() => setStores([]));
  }, []);
  /** 파트너 전용가를 받는 건 — 파트너 매장에 이어져 있고 그 매장이 유료 플랜 */
  const isPartner = useCallback((s: Pick<SpotJob, "restaurant_id">) => partnerPriced(s.restaurant_id ? (stores ?? []).find((x) => x.restaurant_id === s.restaurant_id) : null), [stores]);
  const amountOf = useCallback((s: SpotJob) => spotAmount(s, isPartner(s)), [isPartner]);

  const load = useCallback(() => {
    fetch("/api/astro/spots")
      .then((r) => r.json())
      .then((d) => { setSpots(d?.spots ?? []); setDraft(Boolean(d?.draft)); })
      .catch(() => setSpots([]));
  }, []);
  useEffect(load, [load]);

  // 컨택 후보(1028) — 허블 상권 문서를 탭이 열릴 때마다 새로 읽는다. 저장해 두는 목록이 없어 허블 주간 갱신이 곧 후보 갱신이다.
  const [hubble, setHubble] = useState<{ campus: string; doc: StoresDoc | null }[] | null>(null);
  const loadHubble = useCallback(() => {
    setHubble(null);
    Promise.all(SPOT_LEAD_CAMPUSES.map((c) =>
      fetch(`/api/hubble/${encodeURIComponent(`c:${c.key}`)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null)).then((d) => ({ campus: c.name, doc: (d?.data ?? null) as StoresDoc | null }))
        .catch(() => ({ campus: c.name, doc: null })),
    )).then(setHubble);
  }, []);
  useEffect(loadHubble, [loadHubble]);
  // 일정 탭에서 넘어올 때 그 건을 바로 연다 (astro-spots?open=<id>)
  useEffect(() => { try { const o = new URL(window.location.href).searchParams.get("open"); if (o) setOpenId(o); } catch { /* 무시 */ } }, []);

  const loading = spots === null;
  const all = spots ?? [];
  const visible = useMemo(() => {
    const s = q.trim();
    return all.filter((x) => !s || x.name.includes(s));
  }, [all, q]);

  /** 진행 중 = 보류·거절이 아닌 것. 돈은 납품 뒤에 들어오므로 '받을 돈'과 '받은 돈'을 갈라 센다. */
  const live = all.filter((s) => !SPOT_SIDE_STAGES.includes(s.stage as (typeof SPOT_SIDE_STAGES)[number]));
  const contracted = live.filter((s) => SPOT_CONTRACTED.includes(s.stage));
  const unpaid = contracted.filter((s) => !s.paid_at && (amountOf(s) ?? 0) > 0);
  const sum = (list: SpotJob[]) => list.reduce((a, s) => a + (amountOf(s) ?? 0), 0);

  /** 상품을 바꿀 때 — 금액이 비었거나 이전 상품의 기준가 그대로였으면 새 상품의 기준가(파트너면 전용가)로 따라간다. 직접 적은 금액은 그대로 둔다. */
  function changeProduct(s: SpotJob, product: SpotJob["product"]) {
    const partner = isPartner(s);
    const follow = s.price === null || s.price === basePrice(s.product, partner);
    patch(s.id, { product, ...(follow ? { price: partner ? basePrice(product, true) : null } : {}) });
  }

  async function patch(id: string, body: Partial<SpotJob>) {
    setBusy(id); setMsg(null);
    try {
      const res = await fetch(`/api/astro/spots/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setMsg((await res.json().catch(() => ({}))).detail ?? "저장하지 못했습니다."); return; }
      load();
    } finally { setBusy(null); }
  }

  const open = all.find((s) => s.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="스팟 제작"
        description="제휴와 별개로 한 편씩 파는 제작 건. 계약이 끝이 아니라 촬영·편집·납품이 뒤에 붙습니다."
        actions={
          <>
            {draft && <DraftBadge note="백엔드에 스팟 테이블이 아직 없어 임시 저장소를 씁니다." />}
            <Button icon={<IconSearch />} onClick={() => setPlanning(true)}>기획안 리서치</Button>
            <Button icon={<IconRefresh />} onClick={() => { load(); loadHubble(); }}>다시 읽기</Button>
            <Button variant="primary" icon={<IconPlus />} onClick={() => setAdding(true)}>건 추가</Button>
          </>
        }
      >
        {/* 캠퍼스 구분 없음 (민열님 0914). 스팟 제작은 제휴 영업과 달리 상권으로 나뉘지 않는다 —
            윤지님이 전 상권을 혼자 맡고, 한 건은 캠퍼스가 아니라 **매장**에 붙는다. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52 ml-auto">
            <IconSearch size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="매장명" className="pl-7" aria-label="매장명으로 찾기" />
          </div>
        </div>
      </PageHeader>

      <div className="sat-stagger grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-5">
        <Kpi label="진행 중" value={loading ? "-" : live.length} hint="보류·거절 뺀 것" />
        <Kpi label="계약 이후" value={loading ? "-" : contracted.length} hint="촬영·편집·납품·정산" />
        <Kpi label="받을 돈" value={loading ? "-" : sumWon(sum(unpaid))} tone={unpaid.length ? "alert" : "plain"} hint={`아직 ${unpaid.length}건`} />
        <Kpi label="받은 돈" value={loading ? "-" : sumWon(sum(contracted.filter((s) => s.paid_at)))} hint="정산 완료" />
      </div>

      {msg && <div className="mb-4"><Notice tone="red" title={msg} /></div>}

      {/* 상품과 정가 — 견적 대화의 출발점이라 화면에 늘 띄워 둔다 */}
      <Card title="소개서" description="매장에 보낼 스팟 제작 소개서. 파트너 매장(유료 플랜)에는 전용가가 적힌 파트너용을 보냅니다." className="mb-4">
        <BrochureLinks />
      </Card>

      <Card flush title="상품과 가격" description="부가세 별도. 파트너가는 유료 플랜(Boost · Premium) 파트너 매장에만 — 건마다 다르게 받을 수 있습니다." className="mb-4">
        <Table minWidth="34rem">
          <thead><tr><Th>상품</Th><Th width="7rem">촬영</Th><Th width="8rem" align="right">정가 (비파트너)</Th><Th width="8rem" align="right">파트너가</Th><Th width="5rem" align="right">진행 중</Th></tr></thead>
          <tbody>
            {SPOT_PRODUCTS.map((p) => (
              <tr key={p.key}>
                <Td><span className="font-semibold text-gray-900">{p.label}</span></Td>
                <Td>{p.shoot ? <Chip tone="amber">촬영 포함</Chip> : <span className="text-gray-400">촬영 없이</span>}</Td>
                <Td align="right" numeric className="font-semibold text-gray-900">{p.price.toLocaleString()}원</Td>
                <Td align="right" numeric className="font-semibold text-navy">{p.partner.toLocaleString()}원</Td>
                <Td align="right" numeric className="text-gray-500">{loading ? "-" : live.filter((s) => s.product === p.key).length}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card flush title={`제작 건 ${visible.length}곳`} description="줄을 누르면 상세가 열립니다. 단계는 표에서 바로 바꿉니다.">
        {loading ? (
          <Skeleton rows={5} cols={5} />
        ) : visible.length === 0 ? (
          <div className="px-5 py-6">
            <Empty
              title={all.length === 0 ? "아직 등록된 제작 건이 없습니다" : "이 조건에 맞는 건이 없습니다"}
              detail={all.length === 0 ? "서서맥주·후추처럼 제휴 없이 제작만 사 가는 곳을 여기에 세웁니다." : undefined}
              action={all.length === 0 ? <Button variant="primary" icon={<IconPlus />} onClick={() => setAdding(true)}>건 추가</Button> : undefined}
            />
          </div>
        ) : (
          <Table minWidth="62rem">
            <thead>
              <tr>
                <Th>매장</Th>
                <Th width="10rem">상품</Th>
                <Th width="8rem" align="right">금액</Th>
                <Th width="9rem">단계</Th>
                <Th width="9rem">다음 일정</Th>
                <Th width="7.5rem">기획안</Th>
                <Th width="6rem" align="right">마지막</Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => {
                const p = productOf(s.product);
                const amount = amountOf(s);
                const partner = isPartner(s);
                // 단계에 따라 지금 중요한 날짜가 다르다 — 계약 전엔 미팅, 계약 뒤엔 촬영, 그 뒤엔 납품 기한.
                const next = s.stage === "제작" || s.stage === "계약" ? s.shoot_at : s.stage === "미팅" ? s.meeting_at : s.due;
                const nextLabel = s.stage === "제작" || s.stage === "계약" ? "촬영" : s.stage === "미팅" ? "미팅" : "기한";
                return (
                  <tr key={s.id} className={rowClickable} onClick={() => setOpenId(s.id)}>
                    <Td>
                      <span className="font-semibold text-gray-900 inline-flex items-center gap-1.5">
                        {s.name}
                      </span>
                      <span className="block text-[11px] text-gray-400">{[s.owner ? `담당 ${s.owner}` : null, s.category, s.next_action].filter(Boolean).join(" · ") || "—"}</span>
                    </Td>
                    <Td>
                      <span onClick={(e) => e.stopPropagation()}>
                        <Select aria-label={`${s.name} 상품`} value={s.product ?? ""} disabled={busy === s.id}
                          onChange={(e) => changeProduct(s, (e.target.value || null) as SpotJob["product"])}
                          className="h-8 text-[12px] w-[9rem]">
                          <option value="">미정</option>
                          {SPOT_PRODUCTS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                        </Select>
                      </span>
                    </Td>
                    <Td align="right" numeric className={s.price !== null ? "font-semibold text-gray-900" : "text-gray-500"}>
                      {won(amount)}
                      {partner ? <span className="block text-[11px] text-navy">파트너가</span> : s.price === null && p && <span className="block text-[11px] text-gray-400">정가</span>}
                    </Td>
                    <Td>
                      <span onClick={(e) => e.stopPropagation()}>
                        <Select aria-label={`${s.name} 단계`} value={s.stage} disabled={busy === s.id}
                          onChange={(e) => patch(s.id, { stage: e.target.value as SpotStage })}
                          className="h-8 text-[12px] w-[8rem]">
                          {ALL_SPOT_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                        </Select>
                      </span>
                    </Td>
                    <Td className="text-[12px] text-gray-600">
                      {next ? <><span className="text-gray-400">{nextLabel}</span> {next}</> : <span className="text-gray-300">-</span>}
                    </Td>
                    {/* 기획안은 '링크가 있나'가 아니라 **보냈나**가 중요하다 — 만들어 두고 못 보낸 건이 막힌 자리다 */}
                    <Td>
                      <span onClick={(e) => e.stopPropagation()}>
                        {s.plan_sent_at ? (
                          <Chip tone="blue">{s.plan_sent_at.slice(5).replace("-", "/")} 발송</Chip>
                        ) : (
                          <button type="button" disabled={busy === s.id}
                            onClick={() => patch(s.id, { plan_sent_at: todayLocal(), ...(["컨택", "미팅", "제안 승인"].includes(s.stage) ? { stage: "기획안" as SpotStage } : {}) })}
                            className={`h-7 px-2 rounded-lg text-[12px] font-semibold text-gray-600 bg-black/[0.05] hover:bg-black/[0.08] disabled:opacity-50 ${focusRing}`}>
                            오늘 보냄
                          </button>
                        )}
                      </span>
                    </Td>
                    <Td align="right" className="text-[12px] text-gray-500">{agoLabel(s.last_touch_at ?? s.updated_at)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <p className="text-[12px] text-gray-500 mt-3 leading-relaxed">
        금액은 <span className="font-semibold text-gray-700">적어 둔 값</span>이 있으면 그것, 없으면 정가로 셉니다.
        받을 돈은 계약 이후 단계 중 정산이 안 된 건의 합입니다.
      </p>

      <SpotLeads hubble={hubble} stores={stores} spots={spots} onAdd={setAdding} />

      {open && <SpotPanel spot={open} actor={actor} partner={isPartner(open)} onClose={() => setOpenId(null)} onPatch={patch} onProduct={(pr) => changeProduct(open, pr)} onDeleted={() => { setOpenId(null); load(); }} />}
      {adding && <NewSpotPanel actor={actor} stores={stores} prefill={adding === true ? null : adding} onClose={() => setAdding(false)} onCreated={load} />}
      {planning && <ResearchPanel onClose={() => setPlanning(false)} />}
    </>
  );
}

/* ═══════════ 상세 ═══════════ */

function Cell({ label, value, onCommit, placeholder, type, hint }: { label: string; value: string | null; onCommit: (v: string | null) => void; placeholder?: string; type?: string; hint?: string }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  return (
    <Field label={label} hint={hint}>
      <Input type={type} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const n = v.trim(); if (n !== (value ?? "")) onCommit(n || null); }} placeholder={placeholder} />
    </Field>
  );
}

/**
 * 미팅·촬영은 **날짜와 시각**을 같이 적는다. 그런데 원본은 "8/6(목) 14시" 같은 자유 서식이라
 * 통째로 날짜 칸으로 바꿔 버리면 시트에서 넘어온 값이 날아간다. 그래서 둘로 나눠 받고
 * `"2026-09-20 14시"` 로 합쳐 저장한다 — 달력이 읽는 형식이면서 시각 메모도 남는다.
 */
function WhenCell({ label, value, onCommit, hint }: { label: string; value: string | null; onCommit: (v: string | null) => void; hint?: string }) {
  const iso = looseToISO(value);
  // 앞머리의 날짜를 떼면 나머지가 시각 메모다. "8/6(목) 14시" · "2026-09-20 14:00" 둘 다 문다.
  const rest = (value ?? "").replace(/^\s*(\d{4}[-./])?\d{1,2}[-./]\d{1,2}(\([^)]*\))?\s*/, "").trim();
  const [t, setT] = useState(rest);
  useEffect(() => setT(rest), [rest]);
  const put = (d: string | null, time: string) => {
    const v = [d, time.trim()].filter(Boolean).join(" ").trim();
    if (v !== (value ?? "")) onCommit(v || null);
  };
  return (
    <Field label={label} hint={hint ?? (value && !iso ? `지금 값: ${value} (날짜로 못 읽어 달력에 안 뜹니다)` : undefined)}>
      <div className="flex gap-1.5">
        <Input type="date" value={iso ?? ""} onChange={(e) => put(e.target.value || null, t)} className="flex-1" aria-label={`${label} 날짜`} />
        <Input value={t} onChange={(e) => setT(e.target.value)} onBlur={() => put(iso, t)} placeholder="14시" className="w-[5.5rem]" aria-label={`${label} 시각`} />
      </div>
    </Field>
  );
}

function SpotPanel({ spot, actor, partner, onClose, onPatch, onProduct, onDeleted }: {
  spot: SpotJob; actor: string; partner: boolean; onClose: () => void;
  onPatch: (id: string, body: Partial<SpotJob>) => void; onProduct: (p: SpotJob["product"]) => void; onDeleted: () => void;
}) {
  const set = (k: keyof SpotJob) => (v: string | null) => onPatch(spot.id, { [k]: v } as Partial<SpotJob>);
  const p = productOf(spot.product);
  const amount = spotAmount(spot, partner);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState("");

  return (
    <SlideOver open onClose={onClose} title={spot.name} subtitle={`${partner ? "파트너 매장 · " : ""}${p?.label ?? "상품 미정"}${amount === null ? "" : ` · ${won(amount)}`}`}
      badge={<Chip tone={STAGE_TONE[spot.stage] ?? "gray"}>{spot.stage}</Chip>}
      footer={<><Button variant="ghost" onClick={onClose}>닫기</Button>
        <span className="ml-auto">
          {removing ? (
            <span className="inline-flex items-center gap-2">
              {err && <span role="alert" className="text-[12px] text-red-700">{err}</span>}
              <Button size="sm" variant="danger" onClick={async () => {
                // 0925: 성공 여부를 안 보고 닫았다. 500 이 나면 "지웠는데 다시 나타났다" 로 보인다.
                const res = await fetch(`/api/astro/spots/${spot.id}`, { method: "DELETE" });
                if (!res.ok && res.status !== 204) {
                  const d = (await res.json().catch(() => ({}))) as { detail?: string };
                  setErr(d.detail ?? `지우지 못했습니다 (${res.status}).`);
                  return;
                }
                onDeleted();
              }}>네, 지웁니다</Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(false)}>취소</Button>
            </span>
          ) : (
            <Button size="sm" variant="danger" onClick={() => setRemoving(true)}>이 건 지우기</Button>
          )}
        </span></>}>

      <div className="grid grid-cols-2 gap-3">
        <Field label="단계">
          <Select value={spot.stage} onChange={(e) => onPatch(spot.id, { stage: e.target.value as SpotStage })}>
            {SPOT_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
            <optgroup label="곁가지">{SPOT_SIDE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}</optgroup>
          </Select>
        </Field>
        <Field label="상품">
          <Select value={spot.product ?? ""} onChange={(e) => onProduct((e.target.value || null) as SpotJob["product"])}>
            <option value="">미정</option>
            {SPOT_PRODUCTS.map((x) => <option key={x.key} value={x.key}>{x.label} · {(partner ? x.partner : x.price).toLocaleString()}원{partner ? " (파트너가)" : ""}</option>)}
          </Select>
        </Field>
        {/* 0 을 적으면 **무료**다. `Number(v) || null` 로 쓰면 0 이 null 로 떨어져서
            "비워 둔 것"이 되고, 화면이 정가를 되살린다 (민열님 0914 제보). */}
        <Cell label="금액" value={spot.price === null ? "" : String(spot.price)} type="number"
          hint={p ? `비워 두면 ${partner ? `파트너가 ${p.partner.toLocaleString()}` : `정가 ${p.price.toLocaleString()}`}원. 0 을 적으면 무료입니다.` : "상품을 고르면 기준가가 붙습니다. 0 을 적으면 무료입니다."}
          onCommit={(v) => {
            const digits = (v ?? "").replace(/[^\d]/g, "");
            onPatch(spot.id, { price: digits === "" ? null : Number(digits) });
          }} />
        <Cell label="담당" value={spot.owner} onCommit={set("owner")} placeholder={actor} />
        <Field label="카테고리">
          <Select value={spot.category ?? ""} onChange={(e) => onPatch(spot.id, { category: e.target.value || null })}>
            <option value="">미정</option>{APP_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
      </div>

      {/* 일정 — 적으면 **일정 탭 달력에 바로 뜬다** (민열님 0914).
          날짜를 못 읽는 값은 조용히 빠진다. 지어내지 않는다. */}
      <PanelSection title="일정 (적으면 일정 탭 달력에 바로 뜹니다)">
        <div className="grid grid-cols-2 gap-3">
          <WhenCell label="미팅" value={spot.meeting_at} onCommit={set("meeting_at")} />
          <WhenCell label="촬영" value={spot.shoot_at} onCommit={set("shoot_at")} />
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Field label="기획안 보낸 날" hint="보냈는지가 링크보다 먼저입니다.">
            <div className="flex gap-1.5">
              <Input type="date" value={spot.plan_sent_at ?? ""} onChange={(e) => onPatch(spot.id, { plan_sent_at: e.target.value || null })} className="flex-1" />
              {!spot.plan_sent_at && (
                <Button size="sm" onClick={() => onPatch(spot.id, { plan_sent_at: todayLocal(), ...(["컨택", "미팅", "제안 승인"].includes(spot.stage) ? { stage: "기획안" as SpotStage } : {}) })}>오늘</Button>
              )}
            </div>
          </Field>
          <Cell label="기획안 링크" value={spot.plan_url} onCommit={set("plan_url")} placeholder="드라이브 PDF" />
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Cell label="납품 기한" value={spot.due} onCommit={set("due")} type="date" />
          <Cell label="납품한 날" value={spot.delivered_at} onCommit={set("delivered_at")} type="date" />
          <Cell label="입금된 날" value={spot.paid_at} onCommit={set("paid_at")} type="date" hint="적으면 '받을 돈'에서 빠집니다." />
        </div>
      </PanelSection>

      <SpotReports spot={spot} onPatch={onPatch} />

      <div className="grid grid-cols-2 gap-3 pt-1">
        <Cell label="대표자" value={spot.owner_name} onCommit={set("owner_name")} />
        <Cell label="연락처" value={spot.contact} onCommit={set("contact")} />
        <Cell label="인스타" value={spot.insta} onCommit={set("insta")} placeholder="@handle" />
        <Cell label="지도 링크" value={spot.map_url} onCommit={set("map_url")} placeholder="카카오맵" />
      </div>

      <Cell label="다음 할 일" value={spot.next_action} onCommit={set("next_action")} placeholder="예: 촬영 콘티 확인" hint="표 앞면에 보입니다." />
      <Field label="메모"><Textarea rows={4} defaultValue={spot.memo ?? ""} onBlur={(e) => onPatch(spot.id, { memo: e.target.value.trim() || null })} /></Field>
    </SlideOver>
  );
}

/* ═══════════ 게시 · 성과 리포트 (1210) ═══════════ */

interface SpotReportRow {
  id: string; status: string; day: 7 | 14 | null; title: string; created_at: string; created_by: string; approved_at: string | null; measured_at: string | null;
  manual: { non_follower_pct: number | null; age: { p18_24: number; p25_34: number } | null };
  missing: string[];
}
interface ReelCandidate { id: number; topic: string; scheduled_date: string; status: string }

const REPORT_STATUS: Record<string, { label: string; tone: ChipTone }> = {
  DRAFT: { label: "초안", tone: "amber" }, APPROVED: { label: "승인됨", tone: "blue" }, LINKED: { label: "링크 발급", tone: "blue" },
  SENT: { label: "보냄", tone: "green" }, REVOKED: { label: "회수됨", tone: "gray" },
};

/**
 * 스팟 릴스 리포트 (1210 민찬) — 「게시된 릴스」를 고르면 Probe 가 게시 7일차 · 14일차 숫자로 리포트를 만든다(자동 초안도 그날 생긴다).
 * 사람이 넣는 건 인스타 앱의 「팔로워 아님」 · 18~34세 비중뿐이다 — 인스타 API 가 게시물 단위로 주지 않는다.
 */
function SpotReports({ spot, onPatch }: { spot: SpotJob; onPatch: (id: string, body: Partial<SpotJob>) => void }) {
  const [rows, setRows] = useState<SpotReportRow[] | null>(null);
  const [cands, setCands] = useState<ReelCandidate[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback((withCands = false) => {
    fetch(`/api/probe/spot-reports?spot_id=${encodeURIComponent(spot.id)}${withCands ? "&candidates=1" : ""}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.detail ?? `읽지 못했습니다 (${r.status})`); return d; })
      .then((d) => { setRows(d.reports ?? []); if (withCands) setCands(d.candidates ?? []); })
      .catch((e: Error) => { setRows([]); if (withCands) setCands([]); setErr(e.message); });
  }, [spot.id]);
  useEffect(() => load(true), [load]);

  async function call(key: string, url: string, init: RequestInit) {
    setBusy(key); setErr(null);
    try {
      const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr([d.detail ?? `실패했습니다 (${r.status})`, ...(d.problems ?? [])].join(" · "));
      load();
    } finally { setBusy(null); }
  }

  const live = (day: 7 | 14) => (rows ?? []).find((r) => r.day === day && r.status !== "REVOKED") ?? null;
  const inList = cands?.some((c) => c.id === spot.plan_id);
  return (
    <PanelSection title="게시 · 성과 리포트 (7일차 · 14일차)">
      <Field label="게시된 릴스" hint="Papillon 최근 3달 릴스 기획. 고르면 게시 7일차 · 14일차에 리포트 초안이 자동으로 생깁니다.">
        <Select value={spot.plan_id === null ? "" : String(spot.plan_id)} disabled={cands === null}
          onChange={(e) => onPatch(spot.id, { plan_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{cands === null ? "불러오는 중…" : "아직 안 골랐음"}</option>
          {spot.plan_id !== null && cands !== null && !inList && <option value={spot.plan_id}>#{spot.plan_id} (최근 3달 밖 기획)</option>}
          {(cands ?? []).map((c) => <option key={c.id} value={c.id}>{c.scheduled_date} · {c.topic}</option>)}
        </Select>
      </Field>
      {err && <Notice tone="amber" title="리포트">{err}</Notice>}
      {spot.plan_id !== null && ([7, 14] as const).map((day) => {
        const r = live(day);
        return (
          <div key={day} className="rounded-lg border border-gray-200 p-3 mt-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13px] font-bold text-gray-900">{day}일차</span>
              {r ? <Chip tone={REPORT_STATUS[r.status]?.tone ?? "gray"}>{REPORT_STATUS[r.status]?.label ?? r.status}</Chip> : <Chip tone="gray">없음</Chip>}
              {r?.measured_at && <span className="text-[12px] text-gray-500">{r.measured_at} 측정</span>}
              <span className="ml-auto flex gap-1.5">
                {!r && <Button size="sm" disabled={busy !== null} onClick={() => call(`make${day}`, "/api/probe/spot-reports", { method: "POST", body: JSON.stringify({ spot_id: spot.id, day }) })}>{busy === `make${day}` ? "만드는 중…" : "지금 만들기"}</Button>}
                {r && <a href={`/r/preview-${encodeURIComponent(r.id)}`} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-[12px] font-semibold text-indigo-700 px-2 py-1 rounded ${focusRing}`}>미리보기 <IconExternalLink size={13} /></a>}
                {r?.status === "DRAFT" && <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => call(`refresh${day}`, `/api/probe/reports/${encodeURIComponent(r.id)}`, { method: "POST", body: JSON.stringify({ action: "refresh" }) })}>수치 다시 읽기</Button>}
                {r?.status === "DRAFT" && <Button size="sm" variant="primary" disabled={busy !== null || r.missing.length > 0} onClick={() => call(`ok${day}`, `/api/probe/reports/${encodeURIComponent(r.id)}`, { method: "POST", body: JSON.stringify({ action: "finalize" }) })}>승인</Button>}
              </span>
            </div>
            {r && r.missing.length > 0 && <p className="text-[12px] text-amber-700 mt-1.5">빠진 값: {r.missing.join(" · ")}</p>}
            {r?.status === "DRAFT" && <SpotManual key={r.id} row={r} busy={busy !== null} onSave={(manual) => call(`manual${day}`, `/api/probe/reports/${encodeURIComponent(r.id)}`, { method: "PATCH", body: JSON.stringify({ manual }) })} />}
          </div>
        );
      })}
    </PanelSection>
  );
}

/** 인스타 앱 인사이트에서 옮기는 세 숫자 — 비우면 리포트의 「누구에게 닿았나」 카드가 빠진다 */
function SpotManual({ row, busy, onSave }: { row: SpotReportRow; busy: boolean; onSave: (m: { non_follower_pct: number | null; age: { p18_24: string; p25_34: string } | null }) => void }) {
  const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  const [nf, setNf] = useState(str(row.manual.non_follower_pct));
  const [a1, setA1] = useState(str(row.manual.age?.p18_24));
  const [a2, setA2] = useState(str(row.manual.age?.p25_34));
  const empty = !nf && !a1 && !a2;
  return (
    <div className="mt-2">
      <div className="grid grid-cols-3 gap-2">
        <Field label="팔로워 아님 (%)"><Input inputMode="decimal" value={nf} onChange={(e) => setNf(e.target.value)} placeholder="조회 기준" /></Field>
        <Field label="18~24세 (%)"><Input inputMode="decimal" value={a1} onChange={(e) => setA1(e.target.value)} /></Field>
        <Field label="25~34세 (%)"><Input inputMode="decimal" value={a2} onChange={(e) => setA2(e.target.value)} /></Field>
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <span className="text-[12px] text-gray-500">{empty ? "비워 두면 「누구에게 닿았나」 카드가 빠집니다." : "인스타 앱 인사이트의 같은 날 값을 옮겨 적습니다."}</span>
        <Button size="sm" className="ml-auto" disabled={busy}
          onClick={() => onSave({ non_follower_pct: nf.trim() === "" ? null : Number(nf), age: a1.trim() === "" && a2.trim() === "" ? null : { p18_24: a1, p25_34: a2 } })}>값 저장</Button>
      </div>
    </div>
  );
}

/* ═══════════ 컨택 후보 ═══════════ */

/**
 * 컨택 후보(1028 민열님) — 허블 매장 중 인스타에 협찬 · 체험단 · 이벤트 흔적이 있는 곳.
 * 이미 홍보에 돈을 쓰는 곳이라 스팟 제작을 먼저 권할 만하다. 따로 저장하지 않고 탭을 열 때마다 허블에서 뽑는다.
 * 「건 추가」는 위의 건 추가 창을 그대로 연다(파트너면 매장을 이어 둔 채로) — 쓰는 길은 하나다.
 */
function SpotLeads({ hubble, stores, spots, onAdd }: {
  hubble: { campus: string; doc: StoresDoc | null }[] | null; stores: StoreRow[] | null; spots: SpotJob[] | null;
  onAdd: (p: NewSpotPrefill) => void;
}) {
  const [campus, setCampus] = useState<string>("");
  const ready = hubble !== null && stores !== null && spots !== null;
  const docs = useMemo(() => (hubble ?? []).filter((h) => h.doc).map((h) => ({ campus: h.campus, stores: h.doc!.stores ?? [] })), [hubble]);
  const partners = useMemo(() => (stores ?? []).filter((x) => !x.ops?.is_test), [stores]);
  const filled = docs.some((d) => d.stores.some((s) => s.ig?.sig));   // 광고 흔적을 한 번이라도 센 적이 있나
  const leads = useMemo(() => (ready ? pickSpotLeads(docs.filter((d) => !campus || d.campus === campus), partners, spots ?? []) : []), [ready, docs, campus, partners, spots]);

  const add = (l: SpotLead) => onAdd({
    rid: l.rid, name: l.store.n, contact: l.store.t || "",
    insta: l.store.ig?.handle ? `@${l.store.ig.handle}` : "",
    memo: [`컨택 후보(허블 광고 흔적) · ${l.campus} · ${leadSignal(l.store)}`, l.store.a, `인허가 ${l.store.id}`].filter(Boolean).join("\n"),
  });

  return (
    <Card flush title={`컨택 후보${ready && leads.length ? ` ${leads.length}곳` : ""}`} className="mt-5"
      description="인스타에 협찬 · 체험단 · 이벤트 흔적이 있는 매장. 탭을 열 때마다 허블에서 새로 뽑고, 이미 스팟 건이 있는 곳은 뺍니다."
      actions={
        <div className="flex gap-1" role="group" aria-label="상권">
          {["", ...SPOT_LEAD_CAMPUSES.map((c) => c.name)].map((c) => (
            <button key={c || "all"} type="button" aria-pressed={campus === c} onClick={() => setCampus(c)}
              className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold ${focusRing} ${campus === c ? "bg-navy text-white" : "text-gray-600 bg-black/[0.05] hover:bg-black/[0.08]"}`}>
              {c || "전체"}
            </button>
          ))}
        </div>
      }>
      {!ready ? (
        <Skeleton rows={3} cols={4} />
      ) : docs.length === 0 ? (
        <div className="px-5 py-5"><Notice tone="amber" title="허블 매장 데이터를 읽지 못했습니다">다시 읽기를 눌러 보세요. 허블 권한이 없으면 보이지 않습니다.</Notice></div>
      ) : !filled ? (
        <div className="px-5 py-6"><Empty title="11/1 허블 주간 갱신부터 채워집니다" detail="광고 흔적은 매주 일요일 새벽 허블 갱신이 셉니다. 첫 집계가 들어오면 여기에 후보가 뜹니다." /></div>
      ) : leads.length === 0 ? (
        <div className="px-5 py-6"><Empty title={campus ? `${campus}에는 지금 후보가 없습니다` : "지금 후보가 없습니다"} detail="광고 흔적이 있는 매장이 없거나 모두 이미 스팟 건에 있습니다." /></div>
      ) : (
        <Table minWidth="48rem">
          <thead><tr><Th>매장</Th><Th width="15rem">광고 흔적</Th><Th width="9rem">인스타</Th><Th width="7rem">파트너</Th><Th width="6.5rem" align="right"><span className="sr-only">건 추가</span></Th></tr></thead>
          <tbody>
            {leads.map((l) => {
              const st = l.rid ? partners.find((x) => x.restaurant_id === l.rid) : null;
              return (
                <tr key={`${l.campus}:${l.store.id}`}>
                  <Td>
                    <span className="font-semibold text-gray-900">{l.store.n}</span>
                    <span className="block text-[11px] text-gray-400">{[l.campus, l.store.c || KIND_LABEL[l.store.k], `정문 ${l.store.d.toLocaleString()}m`].filter(Boolean).join(" · ")}</span>
                  </Td>
                  <Td className="text-[12px] text-gray-700">{leadSignal(l.store)}</Td>
                  <Td className="text-[12px]">
                    {l.store.ig?.url ? (
                      <a href={l.store.ig.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-navy">
                        @{l.store.ig.handle} <IconExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : <span className="text-gray-300">-</span>}
                  </Td>
                  <Td>
                    {st ? <><Chip tone="navy">파트너</Chip><span className="block text-[11px] text-gray-400 mt-0.5">{partnerPriced(st) ? "파트너가" : "무료 플랜 · 정가"}</span></> : <span className="text-[12px] text-gray-400">비파트너</span>}
                  </Td>
                  <Td align="right"><Button size="sm" icon={<IconPlus />} onClick={() => add(l)}>건 추가</Button></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      {ready && filled && (
        <p className="px-5 py-3 text-[11.5px] text-gray-500 leading-relaxed border-t border-black/[0.05]">
          최근 90일 안에 협찬 · 체험단 글이 있는 곳이 먼저, 그다음 오래된 협찬, 이벤트만 있는 곳 순입니다. 상위 20곳만 보입니다. 광고 흔적은 매장 인스타 최근 게시물 최대 12편의 캡션에서 센 숫자입니다.
        </p>
      )}
    </Card>
  );
}

/* ═══════════ 새 건 ═══════════ */

/** 컨택 후보에서 열 때 미리 채우는 값 — 파트너면 rid 로 매장을 잇고, 아니면 이름을 적어 둔다 */
interface NewSpotPrefill { rid: number | null; name: string; contact: string; insta: string; memo: string }

function NewSpotPanel({ actor, stores, prefill, onClose, onCreated }: { actor: string; stores: StoreRow[] | null; prefill?: NewSpotPrefill | null; onClose: () => void; onCreated: () => void }) {
  // 1008 민열님: 건을 만들 때 **파트너 매장인지부터** 묻는다. 파트너면 매장을 검색해서 잇고 파트너가를 적용한다.
  // 컨택 후보(1028)에서 열면 그 답을 미리 골라 둔다 — 고칠 수는 있다.
  const [kind, setKind] = useState<"partner" | "other" | null>(prefill ? (prefill.rid ? "partner" : "other") : null);
  const [rid, setRid] = useState<number | null>(prefill?.rid ?? null);
  const [form, setForm] = useState(() => {
    const st = prefill?.rid ? (stores ?? []).find((x) => x.restaurant_id === prefill.rid) : null;
    return {
      name: st ? st.ops?.map_name || st.name : prefill?.name ?? "", category: "", product: "", owner: actor,
      contact: prefill?.contact || st?.ops?.owner_phone || "", insta: prefill?.insta ?? "", map_url: "", memo: prefill?.memo ?? "",
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const partnerList = useMemo(() => (stores ?? []).filter((x) => x.is_affiliate !== false && !x.ops?.is_test).sort((a, b) => a.name.localeCompare(b.name, "ko")), [stores]);
  const store = partnerList.find((x) => x.restaurant_id === rid) ?? null;
  const paid = partnerPriced(store);
  const pick = (id: number | null) => {
    setRid(id);
    const st = partnerList.find((x) => x.restaurant_id === id);
    if (st) setForm((f) => ({ ...f, name: st.ops?.map_name || st.name, contact: f.contact || st.ops?.owner_phone || "" }));
  };
  const ready = kind === "other" ? Boolean(form.name.trim()) : kind === "partner" ? Boolean(store) : false;

  async function submit() {
    if (!ready || saving) return;
    setSaving(true); setError(null);
    try {
      const product = form.product || null;
      const body = {
        ...form, product, category: form.category || null,
        ...(kind === "partner" && store ? { restaurant_id: store.restaurant_id, campus: store.ops?.campus ?? null, owner_name: store.ops?.owner_name ?? null } : {}),
        // 파트너가는 금액으로 적어 둔다 — 비워 두면 정가로 읽히는 화면(다른 탭 · 슬랙 알림)이 있어서
        ...(kind === "partner" && paid && product ? { price: basePrice(product, true) } : {}),
      };
      const res = await fetch("/api/astro/spots", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setError((await res.json().catch(() => ({}))).detail ?? "만들지 못했습니다."); return; }
      onCreated(); onClose();
    } catch { setError("서버에 연결하지 못했습니다."); } finally { setSaving(false); }
  }

  const priceOf = (x: (typeof SPOT_PRODUCTS)[number]) => (kind === "partner" && paid ? `${x.partner.toLocaleString()}원 (파트너가 · 정가 ${x.price.toLocaleString()})` : `${x.price.toLocaleString()}원`);

  return (
    <SlideOver open onClose={onClose} title="스팟 제작 건 추가" subtitle="먼저 파트너 매장인지 고르세요. 파트너 매장(유료 플랜)은 파트너가가 적용됩니다."
      footer={<><Button variant="primary" onClick={submit} disabled={!ready || saving}>{saving ? "만드는 중…" : "건 추가"}</Button><Button variant="ghost" onClick={onClose}>취소</Button>{error && <span className="text-[12px] text-red-600 ml-auto" role="alert">{error}</span>}</>}>
      <Field label="파트너 매장인가요?" required>
        <div className="grid grid-cols-2 gap-2">
          {([["partner", "파트너 매장", "우주라이크와 제휴 중 · 검색해서 고름"], ["other", "비파트너", "제휴 없이 제작만 · 매장명 직접 입력"]] as const).map(([k, t, d]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setRid(null); setForm((f) => ({ ...f, name: "" })); }}
              className={`text-left rounded-xl border px-3 py-2.5 ${focusRing} ${kind === k ? "border-navy bg-navy/[0.05]" : "border-black/10 hover:border-navy/40"}`}>
              <span className="block text-[13.5px] font-bold text-gray-900">{t}</span>
              <span className="block text-[11.5px] text-gray-500 mt-0.5">{d}</span>
            </button>
          ))}
        </div>
      </Field>

      {kind === "partner" && (
        <Field label="파트너 매장" required hint={store ? (paid ? "유료 플랜 — 파트너가가 적용됩니다" : "무료 플랜 매장 — 소개서 기준 파트너가는 유료 플랜(Boost · Premium)만이라 정가로 잡힙니다") : `${partnerList.length}곳 · 이름 일부로 검색`}>
          <StorePicker list={partnerList} value={store} loading={stores === null} onPick={pick} listId="spot-store-list" />
        </Field>
      )}
      {kind === "other" && <Field label="매장명" required><Input value={form.name} onChange={set("name")} placeholder="예: 서서맥주" autoFocus /></Field>}

      {kind && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="상품" hint="나중에 정해도 됩니다.">
              <Select value={form.product} onChange={set("product")}>
                <option value="">미정</option>{SPOT_PRODUCTS.map((x) => <option key={x.key} value={x.key}>{x.label} · {priceOf(x)}</option>)}
              </Select>
            </Field>
            <Field label="카테고리"><Select value={form.category} onChange={set("category")}><option value="">미정</option>{APP_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
            <Field label="담당"><Input value={form.owner} onChange={set("owner")} /></Field>
            <Field label="연락처"><Input value={form.contact} onChange={set("contact")} type="tel" inputMode="tel" /></Field>
            <Field label="인스타"><Input value={form.insta} onChange={set("insta")} placeholder="@handle" /></Field>
          </div>
          <Field label="지도 링크" hint="기획안 리서치에 씁니다."><Input value={form.map_url} onChange={set("map_url")} placeholder="카카오맵 링크" /></Field>
          <Field label="메모"><Textarea rows={3} value={form.memo} onChange={set("memo")} /></Field>
        </>
      )}
    </SlideOver>
  );
}

/**
 * 스팟 제작 소개서(파트너용 · 비파트너용) 내려받기.
 * 파일은 저장소 public/spot/ 에 둔다 — 소개서를 고치면 PDF 만 갈아 끼우고 BROCHURE_VERSION 을 올린다.
 * 자료실(S3 링크)을 거치면 고칠 때마다 관리자 로그인으로 다시 올려야 해서 1027 에 옮겼다. 로그인한 팀원만 받는다(middleware).
 */
const BROCHURE_VERSION = "2026.10.27";
const BROCHURES = [
  { who: "비파트너용", href: "/spot/wouldulike-spot-brochure.pdf" },
  { who: "파트너용", href: "/spot/wouldulike-spot-brochure-partner.pdf" },
] as const;

function BrochureLinks() {
  return (
    <div className="flex flex-wrap gap-2">
      {BROCHURES.map(({ who, href }) => (
        <a key={who} href={href} target="_blank" rel="noreferrer" download={`우주라이크_스팟제작_소개서_${who}.pdf`}
          className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold ${who === "파트너용" ? "bg-navy text-white hover:bg-[#0a0a8a]" : "bg-black/[0.05] text-gray-800 hover:bg-black/[0.08]"} ${focusRing}`}>
          <IconDownload size={15} aria-hidden="true" /> 소개서 {who} PDF<span className="opacity-70 font-normal"> · {BROCHURE_VERSION}</span>
        </a>
      ))}
    </div>
  );
}

/* ═══════════ 기획안 리서치 ═══════════ */

interface Research {
  matched?: string | null; category?: string | null; address?: string | null;
  rating?: number | null; review_count?: number | null; hours?: string;
  strength?: string[]; tags?: string[]; menus?: string[]; reviews?: string[]; blogs?: string[];
  roadview?: string | null; detail?: string;
}

/**
 * 기획안을 쓰기 전 단계 — 카카오맵에서 **실물**을 모은다.
 *
 * 교안 철칙 1번이 "실측·실물만 쓴다"이다. 메뉴·가격·영업시간은 카카오맵에 있는 것만 쓴다.
 * 그러려면 리서치가 먼저 손에 있어야 하는데 지금까지는 터미널을 열어야 했다.
 *
 * 여기서 기획안 문장을 쓰지는 않는다 — 소구점을 고르는 건 판단이다.
 * 대신 교안의 프롬프트에 리서치를 채워 복사까지 해 준다. 붙여넣으면 바로 시작한다.
 */
function ResearchPanel({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [data, setData] = useState<Research | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function run() {
    if (!q.trim() || busy) return;
    setBusy(true); setErr(null); setData(null);
    try {
      const res = await fetch(`/api/astro/research?q=${encodeURIComponent(q.trim())}`);
      const j = (await res.json().catch(() => ({}))) as Research;
      if (!res.ok) { setErr(j.detail ?? "리서치에 실패했습니다."); return; }
      setData(j);
    } catch { setErr("서버에 연결하지 못했습니다."); } finally { setBusy(false); }
  }

  const prompt = useMemo(() => {
    if (!data) return "";
    const name = data.matched || q.trim();
    const lines = [
      `Desktop/CGC/99_아카이브/페이즈_5_미팅/컨텐츠_기획안_검증본 폴더의 파이프라인으로`,
      `"${name}" 큐레이션 콘텐츠 기획안을 만들어줘.`,
      ``,
      `1. _research.py 로 카카오맵 리서치부터 하고`,
      `2. 기존 _stores.py 의 다른 매장을 참고해 이 매장 dict 를 새로 쓰되,`,
      `   소구점은 리서치에서 실제로 확인된 것만 써줘`,
      `3. 사진은 에셋/_원본사진/store_${name.replace(/\s/g, "")}.jpg 로 넣고 _preblur.sh 처리`,
      `4. _build.py 로 생성한 뒤 _verify.py, _triage.py, _korean.py, _editorial.py 다 돌려서`,
      `   지적 0건 될 때까지 고쳐줘`,
      `5. 끝나면 PDF 경로 알려줘`,
      ``,
      `── 툴이 먼저 긁어 온 카카오맵 실측 (2026 기준) ──`,
      `상호: ${name}${data.category ? ` · ${data.category}` : ""}`,
      data.address ? `주소: ${data.address}` : "",
      data.hours ? `영업시간: ${data.hours}` : "",
      data.rating ? `별점 ${data.rating} (리뷰 ${data.review_count ?? "?"})` : "",
      data.strength?.length ? `강점 태그: ${data.strength.join(" · ")}` : "",
      data.tags?.length ? `분위기 태그: ${data.tags.join(" · ")}` : "",
      data.menus?.length ? `메뉴·가격:\n${data.menus.map((m) => `  - ${m}`).join("\n")}` : "",
      data.reviews?.length ? `리뷰(원문 그대로, 변형 금지):\n${data.reviews.map((r) => `  - ${r}`).join("\n")}` : "",
      data.blogs?.length ? `블로그 제목: ${data.blogs.join(" / ")}` : "",
      ``,
      `매장 특이사항: ${note.trim() || "(없음)"}`,
    ];
    return lines.filter((l) => l !== "").join("\n");
  }, [data, q, note]);

  return (
    <SlideOver open onClose={onClose} width="lg" title="기획안 리서치" subtitle="카카오맵에서 실물을 모아 클로드에게 줄 프롬프트까지 만듭니다."
      footer={<>
        <Button variant="primary" icon={<IconCopy />} disabled={!prompt}
          onClick={async () => { try { await navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* 무시 */ } }}>
          {copied ? "복사했습니다" : "프롬프트 복사"}
        </Button>
        <Button variant="ghost" onClick={onClose}>닫기</Button>
      </>}>

      <Field label="매장명 또는 카카오맵 링크" required hint="지점명까지 넣으면 잘 찾습니다. 못 찾으면 카카오맵 링크를 그대로 붙여 보세요.">
        <div className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 서서맥주 경북대 · https://place.map.kakao.com/…" autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") run(); }} />
          <Button onClick={run} disabled={!q.trim() || busy}>{busy ? "읽는 중…" : "리서치"}</Button>
        </div>
      </Field>

      {err && <Notice tone="amber" title={err} />}

      {data && (
        <>
          <Notice tone="blue" title={`${data.matched ?? q} — 카카오맵에서 읽었습니다`}>
            {[data.category, data.address, data.hours && `영업 ${data.hours}`, data.rating && `별점 ${data.rating}`].filter(Boolean).join(" · ")}
          </Notice>

          {data.menus?.length ? (
            <Field label={`메뉴 ${data.menus.length}개`}>
              <ul className="text-[13px] text-gray-700 space-y-0.5 max-h-40 overflow-y-auto">
                {data.menus.map((m, i) => <li key={i}>· {m}</li>)}
              </ul>
            </Field>
          ) : null}

          {(data.strength?.length || data.tags?.length) ? (
            <Field label="태그">
              <div className="flex flex-wrap gap-1.5">
                {[...(data.strength ?? []), ...(data.tags ?? [])].map((t, i) => <Chip key={i} tone={i < (data.strength?.length ?? 0) ? "navy" : "gray"}>{t}</Chip>)}
              </div>
            </Field>
          ) : null}

          {data.reviews?.length ? (
            <Field label={`리뷰 ${data.reviews.length}개`} hint="기획안에 인용할 때는 원문 그대로 씁니다 — 다듬으면 검증에서 걸립니다.">
              <ul className="text-[12px] text-gray-600 space-y-1 max-h-32 overflow-y-auto">
                {data.reviews.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </Field>
          ) : null}

          <Field label="매장 특이사항" hint="사장님 성향, 우리가 이미 아는 강점, 계약 맥락 — 프롬프트에 같이 들어갑니다.">
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>

          <Field label="클로드에게 줄 프롬프트" hint="복사해서 클로드 코드에 붙여넣으면 기획안 제작이 시작됩니다.">
            <Textarea rows={10} value={prompt} readOnly className="font-mono text-[11px]" />
          </Field>

          {data.roadview && (
            <a href={data.roadview} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-navy">
              로드뷰 열기 <IconExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </>
      )}

      <p className="text-[12px] text-gray-500 leading-relaxed pt-1">
        여기서 <span className="font-semibold text-gray-700">기획안 문장을 쓰지는 않습니다.</span> 소구점과 큐레이션 주제를 고르는 건 판단이라 사람이 씁니다.
        PDF 생성과 검증 4종도 파이썬 파이프라인이 맡습니다 — 이 화면은 그 앞의 리서치를 대신할 뿐입니다.
      </p>
    </SlideOver>
  );
}
