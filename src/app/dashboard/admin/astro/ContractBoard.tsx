"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconBuildingStore, IconFileText, IconPlus, IconRefresh, IconSearch } from "@tabler/icons-react";
import { Button, Card, Chip, Empty, FilterPills, Input, PageHeader, Segmented, Skeleton, Table, Td, Th, type ChipTone } from "../_shared/ui";
import { allCampuses } from "./CampusPicker";
import OnboardLink from "./OnboardLink";
import OnboardReconcile, { ConflictLine, resultText, useReconcileItems, type Conflict, type ReconcileResult } from "./OnboardReconcile";
import StoreBenefitModal from "../_shared/StoreBenefitModal";
import type { StoreOps, StoreRow } from "@/lib/draft/types";
import SpecialApprovals from "./SpecialApprovals";
import JoinApplications from "./JoinApplications";
import CampusMark from "./CampusMark";
import NewStorePanel from "./NewStorePanel";
import DuplicateStoreChoice, { dupsOf, type DupStore } from "./DuplicateStoreChoice";
import EndContractButton from "./EndContractButton";
import ProposalMaker from "./ProposalMaker";

/**
 * 파트너 계약 — **매장 추가 → 링크 발급 → 계약 → 반영** 한 사이클을 한 화면에서.
 *
 * 파트너 매장 탭에도 발급 버튼은 그대로 둔다(매장 하나를 붙들고 일할 때는 거기가 맞다).
 * 여기는 **사이클이 어디서 멈춰 있는지**를 보는 자리다 — 링크를 냈는데 안 들어오신 사장님,
 * 동의만 하고 혜택을 안 넣은 매장, 끝났는데 매장에 반영이 안 된 건.
 *
 * 상태를 저장하는 곳이 없어 흔적으로 되짚는다(api/onboard/board 머리말).
 * 원장(시트) 조회가 느려 **이 화면에서만** 읽는다.
 */

type Stage = "후보" | "미발급" | "대기" | "동의" | "완료" | "승인대기" | "종이계약";

interface Row {
  rid: number | null; name: string; campus: string | null; tier: string | null; fee: number | null;
  owner_phone: string | null; stage: Stage; at: string | null; todo: string | null; blocked: string | null;
  lead_id: string | null; lead_stage: string | null; is_test?: boolean;
  conflicts?: { field: string; label: string; ours: string; theirs: string }[];
  check?: Check | null;
  entered_email?: string | null;
}
interface Check { pin: boolean; photos: string[]; stamp: { on: boolean; target: number | null; steps: { at: number; reward: string }[]; notes?: string }; coupons: { title: string; subtitle: string }[]; special: { title: string; subtitle: string; active?: boolean }[] }

/** 등록 현황 칩 — 한눈에 무엇이 비었는지 (민열님 0929) */
function CheckChips({ c, email }: { c: Check; email?: string | null }) {
  const items: [string, boolean, string][] = [
    ["PIN", c.pin, ""],
    ["사진", c.photos.length > 0, c.photos.length ? `${c.photos.length}장` : ""],
    ["스탬프", c.stamp.on, c.stamp.steps.length ? `${c.stamp.steps.length}단계` : ""],
    ["쿠폰", c.coupons.length > 0, c.coupons.length ? `${c.coupons.length}개` : ""],
    ["특별쿠폰", c.special.length > 0, c.special.length ? `${c.special.length}개` : ""],
    ["이메일", Boolean(email), ""],
  ];
  return (
    <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[12px] whitespace-nowrap">
      {items.map(([k, ok, n]) => (
        <span key={k} className={ok ? "text-emerald-700 font-semibold" : "text-gray-300"}>{ok ? "✓" : "✕"} {k}{n ? <span className="font-normal text-gray-500"> {n}</span> : null}</span>
      ))}
    </div>
  );
}

/**
 * 「다음 할 일」 — 온보딩 끝·종이계약 매장은 등록 현황에서 뽑는다 (1208 민열님: 늘 「할 일 없음」이던 자리).
 * 순서가 곧 중요도다 — 쿠폰이 없으면 앱에서 쓸 게 없다. 특별쿠폰은 선택이라 할 일이 아니다.
 * `edit` 은 쿠폰·스탬프 편집기로, `detail` 은 [상세]로 연다.
 */
const NEXT: { key: "coupon" | "photos" | "email" | "pin" | "stamp"; label: string; open: "edit" | "detail" }[] = [
  { key: "coupon", label: "쿠폰 정하기", open: "edit" },
  { key: "photos", label: "사진 받기", open: "detail" },
  { key: "email", label: "이메일 받기", open: "detail" },
  { key: "pin", label: "PIN 정하기", open: "detail" },
  { key: "stamp", label: "스탬프 정하기", open: "edit" },
];
function nextTodos(c: Check, email?: string | null) {
  const missing = { coupon: !c.coupons.length, photos: !c.photos.length, email: !email, pin: !c.pin, stamp: !c.stamp.on };
  return NEXT.filter((n) => missing[n.key]);
}

/** [상세] 팝업 — 파트너가 적은 값과 등록한 혜택·사진 전부 */
function DetailModal({ rid, name, onClose, conflicts = [], actor, onChanged, canApprove, onApprove, approving }: {
  rid: number; name: string; onClose: () => void;
  conflicts?: Conflict[]; actor: string; onChanged: (msg: { ok: boolean; text: string }) => void;
  canApprove?: boolean; onApprove?: () => void; approving?: boolean;
}) {
  const [d, setD] = useState<{ entered: Record<string, string | number | null> | null; check: Check } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/onboard/detail?rid=${rid}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(setD).catch((e) => setErr(`불러오지 못했습니다 (${e})`));
  }, [rid]);
  const e = d?.entered;
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (<div className="flex gap-3 py-1.5 border-b border-gray-100 last:border-0"><span className="w-24 shrink-0 text-gray-500">{k}</span><span className="text-gray-900 break-all">{v || <span className="text-gray-300">—</span>}</span></div>);
  const when = (x: unknown) => (x ? new Date(String(x)).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={`${name} 온보딩 상세`} onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 text-[13px]" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-start justify-between mb-3"><p className="text-[16px] font-bold text-gray-900">{name}</p><button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-[13px]">닫기</button></div>
        {err && <p className="text-red-600">{err}</p>}
        {!d && !err && <p className="text-gray-400">불러오는 중…</p>}
        {d && (<>
          {conflicts.length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-[12.5px] font-semibold text-amber-900 mb-1.5">이미 적혀 있던 값과 다른 칸 {conflicts.length}개 — 승인해도 바뀌지 않습니다. 칸마다 골라 주세요.</p>
              <ul className="divide-y divide-amber-100">
                {conflicts.map((c) => <ConflictLine key={c.field} rid={rid} c={c} actor={actor} onChanged={onChanged} />)}
              </ul>
            </div>
          )}
          <p className="text-[12px] font-semibold text-gray-500 mb-1">파트너가 적은 값</p>
          {e ? (<div className="mb-4">
            <Row k="대표자" v={e.owner_name as string} /><Row k="사업자번호" v={e.biz_no as string} /><Row k="휴대폰" v={e.phone as string} /><Row k="이메일" v={e.email as string} />
            <Row k="플랜" v={`${e.plan ?? ""}${e.fee ? ` · 월 ${Number(e.fee).toLocaleString()}원` : ""}`} /><Row k="개시일" v={e.starts_on as string} />
            <Row k="키트 받을 곳" v={e.kit_address as string} /><Row k="서명" v={e.signature as string} />
            <Row k="동의 시각" v={when(e.consent_at)} /><Row k="완료 시각" v={when(e.done_at)} />
          </div>) : <p className="text-gray-400 mb-4">아직 동의 기록이 없습니다.</p>}
          <p className="text-[12px] font-semibold text-gray-500 mb-1">등록한 것</p>
          <div className="mb-3"><CheckChips c={d.check} email={(e?.email as string) || null} /></div>
          <Row k="스탬프" v={d.check.stamp.on ? d.check.stamp.steps.map((x) => `${x.at}개 → ${x.reward}`).join(" · ") + (d.check.stamp.notes ? ` (${d.check.stamp.notes})` : "") : ""} />
          <Row k="쿠폰" v={d.check.coupons.map((c) => `${c.title}${c.subtitle ? ` (${c.subtitle})` : ""}`).join(" · ")} />
          <Row k="특별 쿠폰" v={d.check.special.map((c) => `${c.title}${c.subtitle ? ` (${c.subtitle})` : ""}${c.active === false ? " · 승인 대기" : ""}`).join(" · ")} />
          <div className="mt-3"><p className="text-gray-500 mb-1.5">사진 {d.check.photos.length}장</p>
            <div className="flex gap-2 flex-wrap">{d.check.photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="w-24 h-24 object-cover rounded-lg border border-gray-200" /></a>)}</div>
          </div>
          {canApprove && onApprove && (
            <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-3">
              <p className="text-[12px] text-gray-500">확인했으면 승인하세요. 빈 칸만 채우고, 이미 적힌 값은 건드리지 않습니다.</p>
              <Button variant="primary" disabled={approving} onClick={onApprove}>{approving ? "승인 중…" : "승인"}</Button>
            </div>
          )}
        </>)}
      </div>
    </div>
  );
}

/** 후보 탭의 칩과 같은 색 — 두 탭에서 같은 단어가 다른 색이면 다른 뜻으로 읽힌다 */
const LEAD_TONE: Record<string, ChipTone> = { "구두 합의": "amber", "계약 완료": "green", 보류: "gray", 재컨택: "amber", 거절: "red" };

const TONE: Record<Stage, ChipTone> = { 승인대기: "amber", 완료: "green", 동의: "blue", 대기: "navy", 후보: "gray", 미발급: "gray", 종이계약: "gray" };
/**
 * 단계 이름 — **누가 무엇을 해야 하나**로 부른다 (민열님 0929: "승인/완료/대기라는 표현이 너무 모호").
 * 내부 키(Stage)는 API 와 맞추느라 그대로 두고, 사람에게 보이는 말만 바꾼다.
 */
const LABEL: Record<Stage, string> = {
  후보: "매장 만들기 전", 미발급: "링크 안 보냄", 대기: "파트너 미접속", 동의: "파트너 등록 중",
  승인대기: "우리 확인 필요", 완료: "온보딩 끝", 종이계약: "종이 계약(기존)",
};
/** 흐름 순서 — 필터 알약도 이 순서로 */
const FLOW: Stage[] = ["후보", "미발급", "대기", "동의", "승인대기", "완료", "종이계약"];
const STEPS = ["링크", "동의", "등록", "승인"] as const;
const STEP_AT: Record<Stage, number> = { 후보: 0, 미발급: 0, 대기: 1, 동의: 2, 승인대기: 3, 완료: 4, 종이계약: -1 };

export default function ContractBoard({ actor, onGo }: { actor: string; onGo?: (tab: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [ledgerOn, setLedgerOn] = useState(true);
  const [filter, setFilter] = useState<Stage | "all">("all");
  /**
   * 캠퍼스 필터 + 검색 (민열님 0928). 캠퍼스 목록은 행에 실제로 있는 값에서 만든다 —
   * 상권이 하나 늘면 필터도 저절로 는다. 후보·매장 탭과 같은 규칙(allCampuses).
   */
  const [campus, setCampus] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  /**
   * 매장 추가를 **이 탭 안에서** 한다 (민열님 0923 인계 §3).
   * 전에는 파트너 매장 탭으로 보냈다 — 거기서 만들고 다시 여기로 돌아와 그 매장을 찾아야 했다.
   * 팀원이 실제로 하는 일은 "추가 → 링크 발급 → 문안 전달" 한 줄인데 화면이 그 줄을 끊고 있었다.
   */
  const [adding, setAdding] = useState(false);
  const [proposal, setProposal] = useState(false);
  const [justAdded, setJustAdded] = useState<{ rid: number; name: string } | null>(null);
  /** '후보' 행에서 매장 만들기 — 후보 탭의 "계약·매장 탭으로 보내기" 와 같은 경로(convert) */
  const [making, setMaking] = useState<string | null>(null);
  const [makeErr, setMakeErr] = useState<Record<string, string>>({});
  /**
   * 행 단위 반영 (민열님 0929: "승인대기에 반영하는 버튼이 없고 일괄 반영밖에 안 되잖아").
   * 빈 칸 채우기·제휴/플랜·후보 단계는 [반영하기] 한 번. 값이 다른 칸은 칸마다 고른다 — 기계가 덮지 않는다.
   */
  const [applying, setApplying] = useState<number | null>(null);
  const [detailOf, setDetailOf] = useState<{ rid: number; name: string } | null>(null);
  const [rowMsg, setRowMsg] = useState<Record<number, { ok: boolean; text: string }>>({});
  async function applyRow(r: Row) {
    if (r.rid === null) return;
    setApplying(r.rid);
    try {
      const res = await fetch("/api/onboard/reconcile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rids: [r.rid] }) });
      const j = (await res.json().catch(() => ({}))) as ReconcileResult;
      const a = j.applied?.[0], f = j.failed?.[0], sk = j.skipped?.[0];
      setRowMsg((m) => ({ ...m, [r.rid!]: !res.ok ? { ok: false, text: j.detail ?? `실패 (${res.status})` }
        : f ? { ok: false, text: `승인하지 못했습니다 — ${f.detail}` }
        : a ? { ok: true, text: `승인했습니다 — ${a.summary}` }
        : sk ? { ok: false, text: `승인하지 않았습니다 — ${sk.detail}` }
        : { ok: false, text: resultText(j) } }));
      reloadAll();
    } catch { setRowMsg((m) => ({ ...m, [r.rid!]: { ok: false, text: "서버에 연결하지 못했습니다." } })); }
    finally { setApplying(null); }
  }
  /** 쿠폰·스탬프 편집기 — 메인 매장 줄과 같은 것(StoreBenefitModal). 영업 기록 칸을 비우지 않게 운영 행을 먼저 읽는다. */
  const [benefitOf, setBenefitOf] = useState<StoreRow | null>(null);
  async function openBenefits(r: Row) {
    if (r.rid === null) return;
    const j = (await fetch(`/api/astro/stores/${r.rid}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null)) as { ops?: StoreOps | null } | null;
    if (!j) { setRowMsg((m) => ({ ...m, [r.rid!]: { ok: false, text: "매장 정보를 읽지 못했습니다." } })); return; }
    setBenefitOf({ restaurant_id: r.rid, name: r.name, tier: r.tier, is_affiliate: true, ops: j.ops ?? null });
  }

  const [makeDups, setMakeDups] = useState<Record<string, DupStore[]>>({});
  async function makeStore(r: Row, dup: { restaurant_id?: number; allow_new?: boolean } = {}) {
    if (!r.lead_id) return;
    setMaking(r.lead_id); setMakeErr((m) => ({ ...m, [r.lead_id!]: "" }));
    setMakeDups((m) => { const n = { ...m }; delete n[r.lead_id!]; return n; });
    try {
      const res = await fetch("/api/astro/convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id: r.lead_id, tier: r.tier, updated_by: actor, ...dup }) });
      const d = (await res.json().catch(() => ({}))) as { detail?: string; restaurant_id?: number };
      const found = dupsOf(res.status, d);
      if (found) { setMakeDups((m) => ({ ...m, [r.lead_id!]: found })); return; }
      if (!res.ok) { setMakeErr((m) => ({ ...m, [r.lead_id!]: d.detail ?? `만들지 못했습니다 (${res.status}).` })); return; }
      if (d.restaurant_id) setJustAdded({ rid: d.restaurant_id, name: r.name });
      load();
    } catch { setMakeErr((m) => ({ ...m, [r.lead_id!]: "서버에 연결하지 못했습니다." })); }
    finally { setMaking(null); }
  }

  const load = useCallback(() => {
    setBusy(true);
    fetch("/api/onboard/board", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { rows?: Row[]; count?: Record<string, number>; ledger_on?: boolean } | null) => {
        setRows(j?.rows ?? []); setLedgerOn(j?.ledger_on !== false);
      })
      .catch(() => setRows([]))
      .finally(() => setBusy(false));
  }, []);
  useEffect(load, [load]);

  /**
   * 온보딩 반영 대기 — 배너와 행의 [승인]이 **같은 것**을 본다(1208). 한 번 읽어 둘 다에 내려 준다.
   * 승인·값 고르기 뒤에는 둘 다 다시 읽는다(reloadAll).
   */
  const { items: rec, reload: loadRec } = useReconcileItems();
  const reloadAll = useCallback(() => { load(); loadRec(); }, [load, loadRec]);
  const recOf = useMemo(() => new Map((rec ?? []).map((i) => [i.rid, i])), [rec]);
  /** 행에 [승인]을 띄울지 — 반영 목록을 아직 못 읽었으면 현황판 단계로 */
  const canApprove = (r: Row) => r.rid !== null && (rec ? Boolean(recOf.get(r.rid)?.actionable) : r.stage === "승인대기");
  const conflictsOf = (r: Row): Conflict[] => (r.rid !== null && rec ? recOf.get(r.rid)?.conflicts ?? [] : r.conflicts ?? []);

  const campuses = useMemo(() => allCampuses((rows ?? []).map((r) => r.campus)), [rows]);
  const countIn = (c: string) => (rows ?? []).filter((r) => (r.campus ?? "") === c).length;
  const scoped = useMemo(() => {
    const q = search.trim();
    return (rows ?? []).filter((r) => (campus === "all" || (r.campus ?? "") === campus) && (!q || [r.name, r.owner_phone, r.lead_stage, r.stage, r.tier].some((v) => v?.includes(q))));
  }, [rows, campus, search]);
  const visible = useMemo(() => scoped.filter((r) => filter === "all" || r.stage === filter), [scoped, filter]);
  const countOf = (st: Stage) => scoped.filter((r) => r.stage === st).length;

  return (
    <>
      <PageHeader
        title="파트너 계약"
        description="매장을 추가하고, 링크를 내고, 파트너가 계약·혜택 등록을 마치기까지. 어디서 멈춰 있는지 봅니다."
        actions={
          <>
            <Button icon={<IconRefresh size={16} />} disabled={busy} onClick={reloadAll}>{busy ? "읽는 중…" : "새로고침"}</Button>
            {/* 1012 민열님: 새로고침과 파트너 추가 사이 — 허블 매장명으로 표지를 채운 제안서 PDF */}
            <Button icon={<IconFileText size={16} />} onClick={() => setProposal(true)}>제안서 만들기</Button>
            <Button variant="primary" icon={<IconPlus />} onClick={() => setAdding(true)}>파트너 추가</Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<string> label="캠퍼스" value={campus} onChange={setCampus} options={[...campuses.map((c) => ({ key: c, label: `${c} ${countIn(c)}`, icon: <CampusMark campus={c} size={15} /> })), { key: "all", label: "전체" }]} />
          <div className="relative flex-1 min-w-[12rem] w-full md:w-auto md:max-w-xs md:ml-auto">
            <IconSearch size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="매장, 연락처, 단계" aria-label="계약 현황 검색" className="pl-8" />
          </div>
        </div>
      </PageHeader>

      {!ledgerOn && (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          <b>온보딩 원장(시트)이 설정되지 않았습니다.</b> 동의·완료 여부를 읽을 수 없어 링크 발급 여부만 보입니다.
        </div>
      )}

      {/* 승인이 먼저다 — 사장님은 등록했다고 생각하는데 앱에는 안 나가고 있는 상태라 제일 급하다 */}
      <JoinApplications onDone={reloadAll} />
      <SpecialApprovals onDone={reloadAll} />
      <OnboardReconcile items={rec} actor={actor} onChanged={reloadAll} />

      {/* 1208: 제목에 수를 다시 적지 않는다 — 고른 단계 알약에 이미 있다 */}
      <Card flush title="매장"
        actions={
          <FilterPills
            label="단계"
            value={filter}
            onChange={(v) => setFilter(v as Stage | "all")}
            options={[{ key: "all", label: "전체", count: scoped.length }, ...FLOW.filter((s) => countOf(s)).map((s) => ({ key: s, label: LABEL[s], count: countOf(s) }))]}
          />
        }>
        {rows === null ? <Skeleton rows={6} cols={5} /> : visible.length === 0 ? (
          <Empty
            title={search.trim() ? `'${search.trim()}' 에 맞는 매장이 없습니다` : filter === "all" ? (campus === "all" ? "계약 사이클에 올라온 매장이 없습니다" : `${campus} 에는 아직 없습니다`) : `'${LABEL[filter as Stage]}' 인 매장이 없습니다`}
            detail={search.trim() ? "검색어를 지우거나 다른 캠퍼스를 눌러 보세요." : filter === "all" ? "파트너 후보에서 구두 합의가 되거나, 여기서 매장을 추가하고 링크를 내면 나타납니다." : "다른 단계를 눌러 보세요."}
          />
        ) : (
          <Table minWidth="52rem">
            <thead>
              <tr><Th width="13rem">매장</Th><Th width="9rem">진행</Th><Th width="14rem">등록 현황</Th><Th>다음 할 일</Th><Th width="8rem" align="right"><span className="sr-only">상세 · 종료</span></Th></tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const step = STEP_AT[r.stage];
                const n = conflictsOf(r).length;
                const todos = (r.stage === "완료" || r.stage === "종이계약") && r.check ? nextTodos(r.check, r.entered_email) : [];
                const showDetail = r.rid !== null && (r.stage === "동의" || r.stage === "승인대기" || r.stage === "완료");
                return (
                <tr key={r.rid ?? `lead:${r.lead_id}`} className="border-t border-gray-100 align-middle">
                  {/* 매장 — 이름 한 줄, 그 아래 플랜·연락처 */}
                  <Td>
                    <div className="flex items-center gap-1.5">
                      {r.campus && <CampusMark campus={r.campus} size={14} />}
                      <span className="font-semibold text-gray-900 truncate max-w-[10rem]" title={r.name}>{r.name}</span>
                      {r.is_test && <Chip tone="gray">테스트</Chip>}
                    </div>
                    <p className="text-[12px] text-gray-500 mt-0.5 whitespace-nowrap">
                      {r.tier === "FREE" || !r.tier ? "무료" : `${r.tier === "CONTENT" ? "Premium" : r.tier}${r.fee ? ` ${(r.fee / 1000).toLocaleString()}천원` : ""}`}
                      {r.owner_phone ? ` · ${r.owner_phone.replace(/(\d{3})(\d{3,4})(\d{4})/, "$1-$2-$3")}` : " · 휴대폰 없음"}
                    </p>
                  </Td>
                  {/* 진행 — 링크·동의·등록·승인 네 칸 + 지금 누가 할 차례인지 */}
                  <Td>
                    {step >= 0 ? (
                      <>
                        <div className="flex items-center gap-1" aria-hidden="true">
                          {STEPS.map((st, i) => <span key={st} className={`h-1.5 w-6 rounded-full ${i < step ? "bg-periwinkle" : "bg-gray-200"}`} />)}
                        </div>
                        <p className="mt-1 whitespace-nowrap"><Chip tone={TONE[r.stage]}>{LABEL[r.stage]}</Chip></p>
                      </>
                    ) : <Chip tone="gray">{LABEL[r.stage]}</Chip>}
                  </Td>
                  {/* 등록 현황 — 사장님이 무엇을 넣었나 */}
                  <Td>{r.check ? <CheckChips c={r.check} email={r.entered_email} /> : <span className="text-[12px] text-gray-300">—</span>}</Td>
                  {/* 다음 할 일 — 한 문장 + 버튼 하나 */}
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.stage === "후보" && <><Button size="sm" variant="primary" icon={<IconBuildingStore size={13} />} disabled={making === r.lead_id} onClick={() => makeStore(r)}>{making === r.lead_id ? "만드는 중…" : "매장 만들기"}</Button></>}
                      {r.rid !== null && r.stage === "미발급" && <OnboardLink rid={r.rid} lid={r.lead_id} name={r.name} campus={r.campus ?? "경북대"} tier={r.tier} fee={r.fee} ownerPhone={r.owner_phone} actor={actor} autoOpen={justAdded?.rid === r.rid} />}
                      {r.rid !== null && r.stage === "대기" && <><span className="text-[12.5px] text-gray-500 whitespace-nowrap">링크 열기 기다리는 중</span><OnboardLink rid={r.rid} lid={r.lead_id} name={r.name} campus={r.campus ?? "경북대"} tier={r.tier} fee={r.fee} ownerPhone={r.owner_phone} actor={actor} autoOpen={justAdded?.rid === r.rid} /></>}
                      {r.stage === "동의" && <span className="text-[12.5px] text-gray-500 whitespace-nowrap">파트너 등록 기다리는 중</span>}
                      {/* 반영 대기(빈 칸·제휴·플랜·후보 단계)가 있으면 단계와 상관없이 그 줄에서 바로 승인 */}
                      {canApprove(r) && <Button size="sm" variant="primary" disabled={applying === r.rid} onClick={() => applyRow(r)}>{applying === r.rid ? "승인 중…" : "승인"}</Button>}
                      {todos.length > 0 && (
                        <button type="button" className="whitespace-nowrap rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-gray-900 hover:bg-black/[0.03]"
                          title={`비어 있는 것: ${todos.map((t) => t.label).join(" · ")}`}
                          onClick={() => (todos[0].open === "edit" ? openBenefits(r) : setDetailOf({ rid: r.rid!, name: r.name }))}>
                          {todos[0].label}{todos.length > 1 && <span className="ml-1 font-normal text-gray-500">+{todos.length - 1}</span>}
                        </button>
                      )}
                      {(r.stage === "완료" || r.stage === "종이계약") && !todos.length && !canApprove(r) && <span className="text-[12.5px] text-gray-400 whitespace-nowrap">{r.check ? "할 일 없음" : "—"}</span>}
                      {n > 0 && <button type="button" className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800" title="이미 적힌 값과 파트너 입력값이 다른 칸 — 눌러서 칸마다 고릅니다" onClick={() => setDetailOf({ rid: r.rid!, name: r.name })}>값 다름 {n}</button>}
                    </div>
                    {r.lead_id && makeErr[r.lead_id] && <p className="text-[11.5px] text-red-600 mt-1">{makeErr[r.lead_id]}</p>}
                    {r.lead_id && makeDups[r.lead_id] && <div className="mt-1.5"><DuplicateStoreChoice dups={makeDups[r.lead_id]} campus={r.campus} busy={making === r.lead_id} onLink={(rid) => makeStore(r, { restaurant_id: rid })} onNew={() => makeStore(r, { allow_new: true })} /></div>}
                    {r.rid !== null && rowMsg[r.rid] && <p className={`text-[11.5px] mt-1 ${rowMsg[r.rid].ok ? "text-navy" : "text-red-600"}`} role="status">{rowMsg[r.rid].text}</p>}
                  </Td>
                  {/* 상세와 종료를 한 자리에 — 종료는 드물고 되돌리기 번거로워 눈에 덜 띄게(두 번 누르는 확인은 그대로) */}
                  <Td align="right">
                    <div className="flex items-center justify-end gap-1">
                      {showDetail && <Button size="sm" onClick={() => setDetailOf({ rid: r.rid!, name: r.name })}>{r.stage === "승인대기" ? "확인하기" : "상세"}</Button>}
                      {r.rid !== null && <EndContractButton rid={r.rid} name={r.name} actor={actor} onDone={reloadAll} quiet />}
                    </div>
                  </Td>
                </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {justAdded && (
        <p className="text-[12px] text-navy font-semibold mt-2">
          「{justAdded.name}」 을(를) 추가했습니다 — 아래 목록에서 링크 발급 칸이 열려 있습니다.
        </p>
      )}
      <p className="text-[11.5px] text-gray-400 mt-2">
        진행 막대는 <b>링크 → 동의 → 등록 → 승인</b> 네 단계입니다. <b>우리 확인 필요</b>는 파트너 등록이 끝나 담당자가 [상세]로 확인하고 [승인]할 차례라는 뜻입니다. 승인하면 비어 있던 칸이 채워지고, 이미 적힌 값은 바뀌지 않습니다.
        <b>종료</b>(행 오른쪽 끝)는 제휴를 끄고 종료일을 남깁니다(삭제가 아닙니다 — 파트너 매장의 '계약 종료' 칸에서 되돌립니다).
        매장 정보 수정과 발급은 <button type="button" className="underline" onClick={() => onGo?.("astro-ops")}>파트너 매장</button> 에서도 그대로 됩니다. · {actor}
      </p>
      {detailOf && (() => {
        const r = (rows ?? []).find((x) => x.rid === detailOf.rid);
        return <DetailModal rid={detailOf.rid} name={detailOf.name} onClose={() => setDetailOf(null)}
          conflicts={r ? conflictsOf(r) : []} actor={actor} onChanged={(m) => { setRowMsg((x) => ({ ...x, [detailOf.rid]: m })); reloadAll(); }}
          canApprove={r ? canApprove(r) : false} onApprove={r ? () => { applyRow(r); setDetailOf(null); } : undefined} approving={applying === detailOf.rid} />;
      })()}
      <StoreBenefitModal store={benefitOf} actor={actor} onClose={() => { setBenefitOf(null); reloadAll(); }} onGo={(t) => onGo?.(t)} />
      <ProposalMaker open={proposal} onClose={() => setProposal(false)} isAdmin />
      {adding && (
        <NewStorePanel
          actor={actor}
          campus="경북대"
          campusOptions={["경북대", "영남대", "계명대"]}
          onClose={() => setAdding(false)}
          onCreated={(made) => { setJustAdded(made); load(); }}
        />
      )}
    </>
  );
}
