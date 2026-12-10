"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconChevronRight, IconExternalLink } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { loadHub, reviewItem, type HubFeed, type HubItem, type HubLevel } from "./hubApi";

/**
 * 허브 — 대학생 · 20대가 받을 수 있는 혜택 모음 (1209 민열님 「일단 세틀라이트에 붙여」).
 * 정본 시안: CGC/최상_사내툴_개발_1203/최상_hub_1209/mock/hub_ui_mock_v2.html (슬랙 연동 장은 화면 앱에 넣지 않는다)
 *
 *   층 사다리(전국 › 권역 › 캠퍼스 › 학과 · 학교 제휴) · 상태 · 분야 · 정렬(기본 혜택 강한 순)
 *   한 줄 카드 → 누르면 펼침. 같은 캠페인(group_key)은 가장 센 줄 하나로 묶고 펼치면 채널별.
 *
 * 데이터는 hubApi.ts 한 곳에서 읽는다 — 민열님 맥 hub 가 매 바퀴 백엔드에 올린 스냅샷. 머리의 「hub 갱신」 시각이 멈춰 있으면 맥이 꺼져 있는 것.
 */

type Row = HubItem & { kids: HubItem[]; isNew: boolean };
type Sort = "s" | "d" | "t" | "n";

const LV_KEYS: (HubLevel | "all")[] = ["all", "nation", "region", "campus", "dept"];
const STATUS: [string, string][] = [["all", "전체"], ["마감임박", "마감 임박"], ["접수중", "받는 중"], ["상시", "상시"], ["예정", "곧 열림"], ["기간없음", "기간 표기 없음"]];
const SORT_LABEL: Record<Sort, string> = { s: "앱과 같은 순서", d: "마감 가까운 순", t: "믿을 만한 순", n: "새로 들어온 순" };
const REJECT_REASONS = ["타깃 아님", "약함", "정보 틀림", "중복"];

/** 18시 다크에서 남색 칸이 바닥에 묻히지 않게 한 단계 밝힌다 */
const ON = "bg-navy text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0]";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const md = (iso: string | null) => (iso ? iso.slice(5, 10).replace("-", "/") : "");
const okv = (v: string | null) => Boolean(v && !/^(없음|unknown|미상)$/i.test(v));
const short = (t: string | null) => { const s = String(t || "").split(/[(.,·]/)[0].trim(); return s.length > 18 ? "" : s; };
/** 세기 등급(hub_view 구간): 무료 · 1+1 90~ · 할인율 70~89 · 그 아래 */
const tier = (s: number) => (s >= 90 ? 3 : s >= 70 ? 2 : 1);
/** 마감 임박(3일 이내) — 백엔드 urgent, 옛 백엔드면 스냅샷 상태 */
const isUrgent = (i: HubItem) => i.urgent ?? i.status === "마감임박";
/** 기간을 알 수 없는 것 — 상시도 곧 열림도 아니고 마감일도 없다. 「받는 중」으로 보이면 검수자가 믿고 승인한다 */
const noPeriod = (i: HubItem) => {
  const d = i.days_left !== undefined ? i.days_left : i.dday;
  return d == null && i.status !== "상시" && i.status !== "예정" && i.status !== "마감";
};
/** 「12/9 17:05」 — 오늘이 아니면 날짜를 꼭 붙여 멈춘 게 보이게 */
const syncedLabel = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const dd = (i: HubItem) => { const d = i.days_left !== undefined ? i.days_left : i.dday; return d == null ? 999 : d; };
/** 마감 가까운 순 정렬용 — 지난 항목(음수)은 맨 뒤 */
const ddOrd = (i: HubItem) => { const d = dd(i); return d < 0 ? 100000 - d : d; };
/** 정렬 점수 — 백엔드 rank(앱 · 슬랙과 같은 순서). 옛 백엔드면 세기 s */
const rk = (i: HubItem) => i.rank ?? i.s;
/** 「대상」 줄 — 백엔드 audience_label, 없으면 같은 규칙으로 */
const audLabel = (i: HubItem) => i.audience_label ?? ((i.audience ?? "").trim() || "원문에 없음");

/** 같은 캠페인은 가장 센 줄 하나 + 나머지는 펼침 안에 */
function group(items: HubItem[], today: string): Row[] {
  const g = new Map<string, HubItem[]>();
  const out: Row[] = [];
  const isNew = (i: HubItem) => (i.created_at ?? "").slice(0, 10) === today;
  for (const it of items) {
    if (it.group_key) g.set(it.group_key, [...(g.get(it.group_key) ?? []), it]);
    else out.push({ ...it, kids: [], isNew: isNew(it) });
  }
  for (const a of g.values()) {
    const s = [...a].sort((x, y) => rk(y) - rk(x));
    out.push({ ...s[0], kids: s.slice(1), isNew: s.some(isNew) });
  }
  return out;
}

export default function Hub() {
  const [feed, setFeed] = useState<HubFeed | null | undefined>(undefined);   // undefined 읽는 중 · null 못 읽음
  const items = feed?.items;
  const [lv, setLv] = useState<HubLevel | "all">("all");
  const [st, setSt] = useState("all");
  const [tp, setTp] = useState("all");
  const [sort, setSort] = useState<Sort>("s");
  const [pendingMode, setPendingMode] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [opened, setOpened] = useState(false);
  const [notice, setNotice] = useState("");   // 묶음 처리 부분 실패 등 — 카드가 사라져도 남는 안내

  const load = useCallback(async () => {
    setFeed(await loadHub());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const today = todayIso();
  /** 기본: 자동 게시 · 승인 · 쓸모 2점 이상 · 마감 전 (시안과 같은 기준). 검수 대기는 따로 */
  const live = useMemo(() => (items ?? []).filter((i) => i.status !== "마감"), [items]);
  const pendingCount = useMemo(() => live.filter((i) => i.review_state === "pending").length, [live]);
  const ALL = useMemo(() => group(live.filter((i) => (pendingMode
    ? i.review_state === "pending"
    : (i.review_state === "auto" || i.review_state === "approved") && (i.useful ?? 0) >= 2)), today), [live, pendingMode, today]);

  // 처음엔 가장 센 줄 하나를 펼쳐서 보여 준다
  useEffect(() => {
    if (opened || !ALL.length) return;
    setOpened(true);
    setOpen([...ALL].sort((a, b) => rk(b) - rk(a))[0].id);
  }, [ALL, opened]);

  const inLv = useCallback((i: Row) => lv === "all" || i.lv === lv, [lv]);
  const topics = useMemo(() => {
    const c = new Map<string, number>();
    ALL.filter(inLv).forEach((i) => c.set(i.topic || "기타", (c.get(i.topic || "기타") ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);
  }, [ALL, inLv]);
  const list = useMemo(() => {
    const L = ALL.filter((i) => inLv(i) && (st === "all" || (st === "마감임박" ? isUrgent(i) : st === "기간없음" ? noPeriod(i) : i.status === st)) && (tp === "all" || (i.topic || "기타") === tp));
    const cmp: Record<Sort, (a: Row, b: Row) => number> = {
      // 백엔드 sort_key 와 같게: rank → 마감 임박 먼저 → 마감 가까운 순(지난 것은 맨 뒤) → 최근 id
      s: (a, b) => rk(b) - rk(a) || Number(isUrgent(b)) - Number(isUrgent(a)) || ddOrd(a) - ddOrd(b) || b.id - a.id,
      d: (a, b) => dd(a) - dd(b) || b.s - a.s,
      t: (a, b) => (b.trust ?? 0) - (a.trust ?? 0) || b.s - a.s,
      n: (a, b) => Number(b.isNew) - Number(a.isNew) || b.id - a.id,
    };
    return L.sort(cmp[sort]);
  }, [ALL, inLv, st, tp, sort]);

  /** 승인 · 반려 · 고치기 뒤 — 승인은 그 자리에서, 반려는 목록에서 뺀다. 검수 대기 모드에서는 다음 카드를 자동으로 펼친다 */
  const afterReview = useCallback((id: number, action: "approve" | "reject" | "fix", reason?: string) => {
    if (pendingMode && action !== "fix") {
      const idx = list.findIndex((r) => r.id === id);   // 묶음의 나머지 줄(대표가 아닌 id)은 건드리지 않는다
      if (idx >= 0) setOpen((list[idx + 1] ?? list[idx - 1])?.id ?? null);
    }
    setFeed((cur) => cur ? {
      ...cur,
      items: action === "reject" ? cur.items.filter((i) => i.id !== id)
        : cur.items.map((i) => (i.id === id ? (action === "approve" ? { ...i, review_state: "approved" } : { ...i, fix_note: reason }) : i)),
    } : cur);
  }, [pendingMode, list]);

  // 검수 대기 단축키: J/K 이동 · A 승인 · 1~4 반려 사유. 입력칸에 포커스가 있으면 동작하지 않는다
  const keyBusy = useRef(false);
  useEffect(() => {
    if (!pendingMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;   // 키를 꾹 눌러도 한 번만 · 한글 조합 중엔 무시
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.code;   // 물리 키 — 한글 자판에서도 같은 자리면 동작한다
      const idx = list.findIndex((r) => r.id === open);
      if (k === "KeyJ" || k === "KeyK") {
        const n = idx < 0 ? list[0] : list[idx + (k === "KeyJ" ? 1 : -1)];
        if (n) setOpen(n.id);
        e.preventDefault();
        return;
      }
      const cur = list[idx];
      const reason = /^Digit[1-4]$/.test(k) ? REJECT_REASONS[Number(k.slice(5)) - 1] : undefined;
      if (!cur || keyBusy.current || (k !== "KeyA" && !reason)) return;
      e.preventDefault();
      keyBusy.current = true;
      const action = k === "KeyA" ? "approve" : "reject";
      void reviewItem(cur.id, action, reason).then((ok) => { if (ok) afterReview(cur.id, action, reason); }).finally(() => { keyBusy.current = false; });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingMode, list, open, afterReview]);
  const logos = feed?.logos ?? {};

  return (
    <div className="max-w-[1180px] mx-auto px-4 lg:px-7 pt-5 pb-24">
      <header className="flex flex-wrap items-end gap-x-3.5 gap-y-2 mb-4">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-gray-900 inline-flex items-center gap-2">
          <img src="/satellite/hub_app.svg" alt="" width={26} height={26} className="w-[26px] h-[26px] rounded-[7px] border border-black/[0.08]" aria-hidden="true" />
          허브
        </h1>
        <span className="text-[13px] text-gray-500 pb-0.5">대학생 · 20대가 받을 수 있는 혜택 모음 · 우리만 보는 화면</span>
        {feed && (
          <span className="text-[12px] text-gray-400 pb-0.5 tabular-nums" title="민열님 맥의 hub 가 매시 수집한 뒤 올린 시각입니다. 맥이 꺼져 있으면 이 시각에서 멈춥니다.">
            hub 갱신 {syncedLabel(feed.synced_at)}
          </span>
        )}
        {items && (
          <div className="ml-auto flex gap-2">
            <Kpi label="오늘 새로" value={ALL.filter((i) => i.isNew).length} />
            <Kpi label="마감 임박" value={ALL.filter(isUrgent).length} warn />
            <button type="button" onClick={() => { setPendingMode((v) => !v); setOpen(null); setLv("all"); setSt("all"); setTp("all"); }} aria-pressed={pendingMode}
              className={`rounded-[10px] border px-3 py-1.5 text-[12px] ${focusRing} ${pendingMode ? `${ON} border-transparent` : "bg-white border-gray-200 text-gray-500 hover:border-navy/30"}`}>
              검수 대기<b className={`ml-1 text-[14px] tabular-nums ${pendingMode ? "text-white" : "text-gray-900"}`}>{pendingCount}</b>
            </button>
          </div>
        )}
      </header>

      {notice && (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 [:root[data-theme=dark]_&]:bg-red-400/15 [:root[data-theme=dark]_&]:text-red-200">
          <span className="min-w-0 flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice("")} className={`${BTN} !py-0.5 !text-[12px]`}>닫기</button>
        </div>
      )}
      {feed === undefined && <div className="h-64 rounded-[14px] bg-white border border-gray-200 animate-pulse" />}
      {feed === null && (
        <div className="rounded-[14px] border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
          <p className="text-[14px] font-bold text-gray-800">허브 데이터를 읽지 못했습니다</p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-gray-500">서버가 깨어나는 중이거나 권한이 없을 수 있습니다. 잠시 뒤 다시 눌러 주세요.</p>
          <button type="button" onClick={() => { setFeed(undefined); void load(); }} className={`mt-4 h-9 px-4 rounded-[10px] text-[12.5px] font-bold ${ON} ${focusRing}`}>다시 읽기</button>
        </div>
      )}
      {feed && !feed.synced_at && (
        <div className="rounded-[14px] border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
          <p className="text-[14px] font-bold text-gray-800">아직 hub 가 올린 혜택이 없습니다</p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-gray-500">민열님 맥의 hub 가 한 바퀴 돌고 나면 여기에 채워집니다.</p>
        </div>
      )}

      {feed && feed.synced_at && (
        <>
          {pendingMode && <p className="mb-3 text-[12.5px] text-gray-500">검수 대기만 보는 중입니다. 기간이 비었거나 선착순이거나 근거 문장이 원문에 없어서 사람이 봐야 하는 것들입니다. 단축키: J/K 이동 · A 승인 · 1~4 반려 사유({REJECT_REASONS.map((r, i) => `${i + 1} ${r}`).join(" · ")}). 판단하면 다음 카드가 펼쳐집니다.</p>}
          <Ladder rows={ALL} lv={lv} onPick={(k) => { setLv(k); setTp("all"); setOpen(null); }} />

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div role="group" aria-label="상태" className="flex rounded-[10px] border border-gray-200 bg-white p-[3px]">
              {STATUS.map(([k, n]) => (
                <button key={k} type="button" onClick={() => setSt(k)} aria-pressed={st === k}
                  className={`rounded-[7px] px-2.5 py-1 text-[12.5px] font-semibold ${focusRing} ${st === k ? ON : "text-gray-500 hover:text-gray-900"}`}>{n}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[["all", 0] as [string, number], ...topics].map(([t, n]) => (
                <button key={t} type="button" onClick={() => setTp(t)} aria-pressed={tp === t}
                  className={`rounded-full border px-2.5 py-1 text-[12.5px] font-semibold ${focusRing} ${tp === t ? "bg-navy/[0.07] border-navy/25 text-navy" : "bg-white border-gray-200 text-gray-700 hover:border-navy/25"}`}>
                  {t === "all" ? "분야 전체" : `${t} ${n}`}
                </button>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-1.5 text-[12px] text-gray-500">정렬
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}
                className={`rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[12.5px] font-bold text-gray-900 ${focusRing}`}>
                {(Object.keys(SORT_LABEL) as Sort[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
              </select>
            </label>
          </div>

          <div className="flex justify-between items-center text-[12px] text-gray-500 mx-0.5 mb-2">
            <span>{list.length}줄 · {SORT_LABEL[sort]}</span>
            <span className="hidden sm:inline">같은 캠페인은 한 줄로 묶고, 펼치면 채널별로 보입니다</span>
          </div>

          <div className="flex flex-col gap-1.5">
            {list.length ? list.map((it) => (
              <Card key={it.id} it={it} open={open === it.id} onToggle={() => setOpen(open === it.id ? null : it.id)} logo={logos[it.account]} onReviewed={afterReview} onNotice={setNotice} />
            )) : (
              <div className="rounded-[12px] border border-dashed border-gray-300 bg-white px-6 py-7 text-center text-[13px] leading-relaxed text-gray-500">
                {lv === "campus" || lv === "dept"
                  ? <>이 층은 아직 비어 있습니다.<br />계명대 · 영남대 학생회 계정을 넣으면 채워집니다.</>
                  : "조건에 맞는 혜택이 없습니다."}
              </div>
            )}
          </div>

          <p className="mt-6 text-[11.5px] leading-relaxed text-gray-500">
            기본 순서는 앱 혜택 탭과 같습니다 — 우리 매장 쿠폰을 맨 앞에(아직 없음), 그다음 혜택 강한 순(무료 · 1+1 › 할인율 › 금액 › 증정 › 적립 › 대출 › 응모 · 추첨).
            마감 3일 이내는 같은 등급 안에서만 위로 올립니다 — 마감이 가까워도 응모가 무료 · 1+1 위로 오지는 않습니다.
            할인율은 클수록, 금액 할인은 액수가 클수록 위이고, 정가에서 판매가로 바뀐 것은 깎인 폭을 할인율로 바꿔 계산합니다.
            캠퍼스와 학과 · 학교 제휴 층은 앱에서 더해지는 층입니다. 지금 학생회 계정은 경북대만 있고, 계명대 · 영남대는 계정 목록을 만드는 중입니다.
          </p>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <span className="rounded-[10px] border border-gray-200 bg-white px-3 py-1.5 text-[12px] text-gray-500">
      {label}<b className={`ml-1 text-[14px] tabular-nums ${warn ? "text-red-600" : "text-gray-900"}`}>{value}</b>
    </span>
  );
}

/** 층 사다리 — 전국 › 권역 › 캠퍼스 › 학과 · 학교 제휴 (3 · 4층은 앱에서 더해짐) */
function Ladder({ rows, lv, onPick }: { rows: Row[]; lv: HubLevel | "all"; onPick: (k: HubLevel | "all") => void }) {
  const c = (k: HubLevel | "all") => rows.filter((i) => k === "all" || i.lv === k).length;
  const steps: Record<HubLevel | "all", { k: string; v: string; subs: [string, boolean][]; app?: boolean }> = {
    all: { k: "모두", v: "전체", subs: [] },
    nation: { k: "1층 · 전국", v: "20대 · 대학생", subs: [["브랜드", true], ["정부 · 청년 정책", true], ["온라인", false]] },
    region: { k: "2층 · 권역", v: "대구", subs: [["대구", true], ["수도권", false], ["부울경", false], ["충청", false], ["호남", false]] },
    campus: { k: "3층 · 캠퍼스", v: "경북대", subs: [["경북대", true], ["계명대 0", false], ["영남대 0", false]], app: true },
    dept: { k: "4층 · 확보되면", v: "학과 · 학교 제휴", subs: [["학부 · 학과 학생회", true]], app: true },
  };
  return (
    <div className="mb-3 overflow-x-auto rounded-[14px] border border-gray-200 bg-white [scrollbar-width:none]">
      <div className="grid min-w-[860px] grid-cols-[auto_1fr_1fr_1fr_1fr]">
        {LV_KEYS.map((k, idx) => {
          const s = steps[k];
          const on = lv === k;
          return (
            <button key={k} type="button" onClick={() => onPick(k)} aria-pressed={on}
              className={`relative min-h-[64px] text-left py-2.5 ${idx === 0 ? "pl-4 pr-4 min-w-[86px]" : "pl-6 pr-4 border-l border-gray-200"} ${focusRing} ${on ? ON : "hover:bg-gray-50"}`}>
              <div className={`text-[11px] font-bold tracking-[0.02em] ${on ? "text-white/60" : "text-gray-400"}`}>
                {s.k}
                {s.app && <span className={`ml-1 inline-block rounded-[5px] px-1.5 py-px align-[1px] text-[10px] font-bold bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/20 [:root[data-theme=dark]_&]:text-amber-200`}>앱에서 더해짐</span>}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 text-[14.5px] font-extrabold">
                {s.v}<small className={`text-[12px] font-semibold ${on ? "text-white/75" : "text-gray-500"}`}>{c(k)}건</small>
              </div>
              {s.subs.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {s.subs.map(([t, live]) => (
                    <i key={t} className={`not-italic rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${on
                      ? (live ? "bg-white text-navy" : "bg-white/15 text-white/70")
                      : (live ? "bg-navy/[0.07] text-navy" : "bg-gray-100 text-gray-500")}`}>{t}</i>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Logo({ it, src }: { it: HubItem; src?: string }) {
  if (src) return <img src={src} alt="" width={40} height={40} className="w-10 h-10 rounded-[11px] object-cover border border-black/[0.06] shrink-0" />;
  const t = it.account === "gov24" ? "정부" : (it.org || "?").slice(0, 2);
  return <span className="w-10 h-10 rounded-[11px] bg-navy text-white text-[12px] font-extrabold tracking-[-0.03em] grid place-items-center shrink-0">{t}</span>;
}

function Pow({ s, sl, small }: { s: number; sl: string; small?: boolean }) {
  const t = tier(s);
  const cls = t === 3 ? ON : t === 2 ? "bg-navy/[0.08] text-navy" : "bg-gray-100 text-gray-600";
  return <span className={`block w-[66px] text-center rounded-lg font-extrabold tracking-[-0.03em] tabular-nums ${small ? "py-0.5 text-[12.5px]" : "py-1 text-[15px]"} ${cls}`}>{sl}</span>;
}

function Meter({ s }: { s: number }) {
  const f = Math.max(1, Math.round(s / 20));
  return (
    <span className="flex gap-0.5" aria-label={`혜택 세기 ${s}`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={`h-[3px] w-[11px] rounded-sm ${i <= f ? `bg-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]` : "bg-gray-200"}`} />)}
    </span>
  );
}

const LV_CHIP: Record<HubLevel, string> = {
  nation: "bg-gray-100 text-gray-600",
  region: `bg-sky-50 text-sky-800 [:root[data-theme=dark]_&]:bg-sky-400/15 [:root[data-theme=dark]_&]:text-sky-200`,
  campus: `bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200`,
  dept: `bg-pink-50 text-pink-800 [:root[data-theme=dark]_&]:bg-pink-400/15 [:root[data-theme=dark]_&]:text-pink-200`,
};
function LvChip({ it }: { it: HubItem }) {
  const n = it.lv === "nation" ? (it.account === "gov24" ? "전국 · 정부" : "전국") : it.lv === "region" ? "대구" : it.where;
  return <span className={`justify-self-start max-w-[150px] truncate rounded-[7px] px-2 py-1 text-[11.5px] font-bold ${LV_CHIP[it.lv]}`}>{n}</span>;
}

const URGENT = `bg-red-50 text-red-700 [:root[data-theme=dark]_&]:bg-red-400/15 [:root[data-theme=dark]_&]:text-red-200`;
function Stat({ it }: { it: HubItem }) {
  const d = it.days_left !== undefined ? it.days_left : it.dday, until = md(it.apply_until);
  const [b, cls, sub] =
    d != null && d < 0 ? ["마감", "bg-gray-100 text-gray-500", until ? `${until}까지였음` : ""]
    : isUrgent(it) ? [d === 0 ? "오늘 마감" : `D-${d}`, URGENT, until ? `${until}까지` : ""]
      : it.status === "예정" ? ["곧 열림", `bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200`, it.apply_from ? `${md(it.apply_from)} 오픈` : ""]
        : it.status === "상시" ? ["상시", "bg-gray-100 text-gray-500", ""]
          : noPeriod(it) ? ["기간 표기 없음", `bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200`, "원문 확인 필요"]
            : [d != null ? `D-${d}` : "받는 중", "bg-gray-100 text-gray-600", until ? `${until}까지` : ""];
  return (
    <span className="justify-self-end text-right">
      <b className={`inline-block rounded-[7px] px-2 py-1 text-[12px] font-extrabold tabular-nums ${cls}`}>{b}</b>
      <small className="block mt-0.5 text-[10.5px] text-gray-400 min-h-[14px]">{sub}</small>
    </span>
  );
}

/** 묶음 안에서 대표와 같은 혜택 · 같은 학교인가 — 글자만 비교(공백 무시) */
const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, "");
const sameOffer = (a: HubItem, b: HubItem) => norm(a.benefit || a.one) === norm(b.benefit || b.one) && norm(a.school) === norm(b.school);

type OnReviewed = (id: number, a: "approve" | "reject" | "fix", reason?: string) => void;

function Card({ it, open, logo, onToggle, onReviewed, onNotice }: { it: Row; open: boolean; logo?: string; onToggle: () => void; onReviewed: OnReviewed; onNotice: (m: string) => void }) {
  return (
    <div className={`rounded-[12px] border bg-white overflow-hidden ${open ? "border-navy/30" : "border-gray-200"}`}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className={`w-full grid items-center gap-3 sm:gap-3.5 py-2.5 pl-3 pr-3.5 text-left hover:bg-gray-50 ${focusRing} grid-cols-[40px_66px_minmax(0,1fr)_72px] md:grid-cols-[40px_66px_minmax(0,1fr)_150px_96px_18px]`}>
        <Logo it={it} src={logo} />
        <span className="flex flex-col items-center gap-1"><Pow s={it.s} sl={it.sl} /><Meter s={it.s} /></span>
        <span className="min-w-0">
          <span className="block truncate text-[14.5px] font-bold tracking-[-0.015em] text-gray-900">{it.one}</span>
          <span className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] text-gray-500">
            <span className="font-bold text-gray-700 truncate">{it.org || it.provider}</span>
            {okv(it.verify_method) && <><Dot /><span>{short(it.verify_method)}</span></>}
            {it.kids.length > 0 && <span className="shrink-0 rounded-[5px] bg-navy/[0.07] px-1.5 py-px text-[11px] font-bold text-navy">채널 {it.kids.length + 1}곳</span>}
            {it.isNew && <span className="shrink-0 rounded-[5px] bg-red-500 px-1.5 py-px text-[10.5px] font-extrabold text-white">새로</span>}
            {it.review_state === "approved" && <span className="shrink-0 rounded-[5px] bg-gray-100 px-1.5 py-px text-[10.5px] font-bold text-gray-600">승인됨</span>}
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-gray-500" title={audLabel(it)}>
            <b className="mr-1 font-semibold text-gray-400">대상</b>{audLabel(it)}
          </span>
        </span>
        <span className="hidden md:block"><LvChip it={it} /></span>
        <Stat it={it} />
        <IconChevronRight size={18} stroke={2.2} aria-hidden="true" className={`hidden md:block transition-transform duration-150 ${open ? "rotate-90 text-navy" : "text-gray-400"}`} />
      </button>
      {open && <Detail it={it} onReviewed={onReviewed} onNotice={onNotice} />}
    </div>
  );
}

const Dot = () => <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-gray-400" />;

function Steps({ how }: { how: string }) {
  const p = how.split(/\s*\d\)\s*/).filter(Boolean);
  if (p.length < 2) return <p className="text-[13px] leading-relaxed text-gray-800">{how}</p>;
  return (
    <ol className="space-y-1.5 text-[13px] leading-[1.55] text-gray-800">
      {p.map((x, i) => (
        <li key={i} className="relative pl-6">
          <span className="absolute left-0 top-0.5 grid h-[17px] w-[17px] place-items-center rounded-full bg-navy/[0.08] text-[10.5px] font-extrabold text-navy">{i + 1}</span>{x}
        </li>
      ))}
    </ol>
  );
}

const H4 = ({ children }: { children: React.ReactNode }) => <h4 className="mb-1 text-[11px] font-extrabold tracking-[0.03em] text-gray-400">{children}</h4>;
const BTN = `rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12.5px] font-bold text-gray-900 hover:border-navy/30 disabled:opacity-50 ${focusRing}`;

function Detail({ it, onReviewed, onNotice }: { it: Row; onReviewed: OnReviewed; onNotice: (m: string) => void }) {
  const [mode, setMode] = useState<"" | "reject" | "edit">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  /** 묶음 전체 판단 — 고른 뒤 「N건에 적용」 확인을 한 번 거친다 */
  const [bulk, setBulk] = useState<{ action: "approve" | "reject"; reason?: string } | null>(null);
  const [bulkPick, setBulkPick] = useState(false);
  const all = useMemo(() => [it, ...it.kids], [it]);
  /** 확인 창에서 체크한 줄 — 혜택 글이나 학교가 대표와 다른 줄은 기본으로 뺀다(같은 묶음에 다른 혜택이 섞여 있다) */
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const n = picked.size;
  const startBulk = (b: { action: "approve" | "reject"; reason?: string }) => {
    setPicked(new Set(all.filter((x) => sameOffer(x, it)).map((x) => x.id)));
    setBulk(b);
  };

  const ver = okv(it.verify_method) ? it.verify_method : /unknown|미상/i.test(it.verify_method ?? "") ? "원문에 없음" : "필요 없음";
  const kv: [string, string | null][] = ([["대상", it.audience], ["인증", ver], ["기간", it.deadline_raw || (it.status === "상시" ? "상시" : "")], ["수량", it.quota], ["범위", it.scope]] as [string, string | null][]).filter((x) => x[1]);

  async function review(action: "approve" | "reject" | "fix", reason?: string) {
    setBusy(true); setErr("");
    const ok = await reviewItem(it.id, action, reason);
    setBusy(false);
    if (ok) { setMode(""); onReviewed(it.id, action, reason); } else setErr("저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.");
  }

  /** 체크한 줄에 같은 판단을 기존 review API 로 하나씩 보낸다. 다 끝난 뒤에 화면에 반영하고(다음 카드 이동은 그 뒤),
   *  실패는 카드가 사라져도 남도록 Hub 상위 안내로 올린다 */
  async function reviewAll() {
    if (!bulk || !picked.size) return;
    setBusy(true); setErr("");
    const done: number[] = [];
    let fail = 0;
    for (const x of all.filter((r) => picked.has(r.id))) {
      if (await reviewItem(x.id, bulk.action, bulk.reason)) done.push(x.id); else fail += 1;
    }
    setBusy(false);
    setBulk(null);
    if (fail) onNotice(`묶음 ${done.length + fail}건 중 ${fail}건은 저장하지 못했습니다. 저장된 ${done.length}건은 반영했습니다. 남은 줄을 다시 확인해 주세요.`);
    for (const id of done) onReviewed(id, bulk.action, bulk.reason);
  }

  return (
    <div className="grid gap-5 border-t border-gray-200 bg-gray-50/60 px-4 py-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:pl-[132px] md:pr-5">
      <div className="min-w-0">
        <H4>혜택</H4>
        <p className="mb-3.5 text-[15px] font-bold leading-normal text-gray-900">{it.benefit || it.title}</p>
        <dl className="mb-3.5 grid grid-cols-[62px_1fr] gap-x-2.5 gap-y-1.5 text-[13px] leading-normal">
          {kv.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-gray-500">{k}</dt><dd className="text-gray-800">{v}</dd></div>)}
        </dl>
        {it.how_to && <><H4>받는 법</H4><Steps how={it.how_to} /></>}
      </div>
      <div className="min-w-0">
        {it.evidence && <><H4>원문 근거</H4><p className="mb-3.5 border-l-[3px] border-navy/25 pl-2.5 text-[12.5px] leading-relaxed text-gray-700">{it.evidence}</p></>}
        {it.fix_note && <><H4>고칠 것{it.reviewed_by ? ` · ${it.reviewed_by}` : ""}</H4><p className="mb-3.5 text-[12.5px] leading-relaxed text-amber-800 [:root[data-theme=dark]_&]:text-amber-200">{it.fix_note}</p></>}
        {it.verify_note && <><H4>2차 검증 메모</H4><p className="mb-3.5 text-[12.5px] leading-relaxed text-gray-500">{it.verify_note}</p></>}
        <div className="mb-3.5 flex items-center gap-2 text-[12px] text-gray-500">
          신뢰도<span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200"><i className={`block h-full bg-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]`} style={{ width: `${it.trust ?? 0}%` }} /></span><b className="text-gray-900 tabular-nums">{it.trust ?? "—"}</b>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy || it.review_state === "approved"} onClick={() => review("approve")} className={`rounded-lg px-3 py-1.5 text-[12.5px] font-bold disabled:opacity-50 ${ON} ${focusRing}`}>{it.review_state === "approved" ? "승인됨" : "승인"}</button>
          <button type="button" disabled={busy} onClick={() => { setNote(it.fix_note ?? ""); setMode(mode === "edit" ? "" : "edit"); }} aria-expanded={mode === "edit"} className={BTN}>고치기</button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === "reject" ? "" : "reject")} aria-expanded={mode === "reject"} className={`${BTN} !text-red-600`}>반려</button>
          {it.source_url && <a href={it.source_url} target="_blank" rel="noreferrer" className={`${BTN} inline-flex items-center gap-1`}>원본 글<IconExternalLink size={13} aria-hidden="true" /></a>}
        </div>
        {it.kids.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-gray-500">묶음 {all.length}건</span>
            <button type="button" disabled={busy} onClick={() => { setBulkPick(false); startBulk({ action: "approve" }); }} className={`${BTN} !py-1 !text-[12px]`}>묶음 전체 승인</button>
            <button type="button" disabled={busy} onClick={() => { setBulk(null); setBulkPick(!bulkPick); }} aria-expanded={bulkPick} className={`${BTN} !py-1 !text-[12px] !text-red-600`}>묶음 전체 반려</button>
            {bulkPick && REJECT_REASONS.map((r) => <button key={r} type="button" disabled={busy} onClick={() => { setBulkPick(false); startBulk({ action: "reject", reason: r }); }} className={`${BTN} !py-1 !text-[12px]`}>{r}</button>)}
          </div>
        )}
        {bulk && (
          <div className="mt-2 rounded-[10px] border border-navy/25 bg-white p-2.5 text-[12px] text-gray-800">
            <p className="mb-1.5 font-bold">{bulk.action === "approve" ? "승인" : `반려(${bulk.reason})`} — 적용할 줄을 고르세요</p>
            <ul className="mb-2 flex flex-col gap-1">
              {all.map((x) => {
                const same = sameOffer(x, it);
                return (
                  <li key={x.id}>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" checked={picked.has(x.id)} disabled={busy} className="mt-0.5"
                        onChange={(e) => setPicked((p) => { const q = new Set(p); if (e.target.checked) q.add(x.id); else q.delete(x.id); return q; })} />
                      <span className="min-w-0">
                        <b>{x.org || x.provider || "-"}</b>{x.school ? ` · ${x.school}` : ""}
                        <span className="block text-gray-600">{x.benefit || x.one}</span>
                        {!same && <span className="text-[11px] font-semibold text-amber-700 [:root[data-theme=dark]_&]:text-amber-200">대표와 혜택 또는 학교가 다릅니다</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={busy || !n} onClick={() => void reviewAll()} className={`rounded-md px-2 py-0.5 text-[12px] font-bold disabled:opacity-50 ${ON} ${focusRing}`}>{n}건에 적용</button>
              <button type="button" disabled={busy} onClick={() => setBulk(null)} className={`${BTN} !px-2 !py-0.5 !text-[12px]`}>취소</button>
            </div>
          </div>
        )}
        {mode === "reject" && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-gray-500">반려 사유</span>
            {REJECT_REASONS.map((r) => <button key={r} type="button" disabled={busy} onClick={() => review("reject", r)} className={`${BTN} !py-1 !text-[12px]`}>{r}</button>)}
          </div>
        )}
        {err && <p role="alert" className="mt-2 text-[12px] font-semibold text-red-600">{err}</p>}
      </div>

      {mode === "edit" && (
        <form className="md:col-span-2 flex flex-col gap-2 rounded-[10px] border border-gray-200 bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (note.trim()) void review("fix", note.trim()); }}>
          <label className="flex flex-col gap-1 text-[11.5px] font-bold text-gray-500">
            무엇이 틀렸나요 — 다음 바퀴에 hub 가 가져가 검수 대기로 돌리고 고칩니다
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 마감은 12/20, 대상은 경북대 재학생만" maxLength={400}
              className={`rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] font-normal text-gray-900 ${focusRing}`} />
          </label>
          <div className="flex gap-1.5">
            <button type="submit" disabled={busy || !note.trim()} className={`rounded-lg px-3 py-1.5 text-[12.5px] font-bold disabled:opacity-50 ${ON} ${focusRing}`}>남기기</button>
            <button type="button" onClick={() => setMode("")} className={BTN}>취소</button>
          </div>
        </form>
      )}

      {it.kids.length > 0 && (
        <div className="md:col-span-2 border-t border-dashed border-gray-200 pt-3">
          <H4>같은 캠페인 · 다른 채널 {it.kids.length}곳</H4>
          {it.kids.map((k) => (
            <div key={k.id} className="grid grid-cols-[66px_1fr_auto] sm:grid-cols-[66px_1fr_110px_80px] items-center gap-3 py-1 text-[12.5px]">
              <Pow s={k.s} sl={k.sl} small />
              <span className="min-w-0 truncate text-gray-800">{k.one}<span className="ml-1.5 text-gray-400">{k.org}</span></span>
              <span className="hidden sm:block text-gray-500">{k.apply_until ? `${md(k.apply_until)}까지` : ""}</span>
              {k.source_url ? <a href={k.source_url} target="_blank" rel="noreferrer" className="text-right font-bold text-navy hover:underline">원본 글</a> : <span />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
