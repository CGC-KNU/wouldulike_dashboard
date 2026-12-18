"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { loadHub, reviewItem, type HubFeed, type HubItem, type HubLevel, type HubUsed } from "./hubApi";
import { coverage, inPath, inStudentView, levelOf, LEVEL_LABEL, regionOf, ZONE_LABEL, ROOT, sidoName, units, type Path } from "./geo";
import { audLabel, councilOnly, foldSub, linksOf, powTier, hasRange, hasUsed, inRange, isStudent, isUrgent, md, noPeriod, normRange, NO_RANGE, POPUP_TOPIC, pull, quickRange, rangeFromQuery, rangeToQuery, SUB_LABEL, subOf, SUBS, TIER_LABEL, TIERS, tierOf, type DateRange, type Sub, type Tier } from "./pull";
import { ScopeBar } from "./ScopeBar";
import { baseColor, FeatureCard, HubLinks, MaterialPlain, useBrandColors } from "./Showcase";
import { UsedBadge, UsedProvider } from "./Used";
import { SurveyStats } from "./SurveyStats";
import { Damoa } from "./Damoa";

/**
 * 허브 — 전국 20대 · 대학생이 받을 수 있는 혜택 DB (1209 「일단 세틀라이트에 붙여」 → 1211 전국판).
 * 정본 시안: CGC/최상_사내툴_개발_1203/최상_hub_1209/mock/hub_ui_mock_v2.html · docs/UI_레퍼런스_1211_v1.md (가)
 *
 *   위 범위 막대(1211 개편): 전국 → 지역 → 학교 → 학과를 칩 한 줄로 좁힌다. 시도 커버리지 · 학교 검색(운영 도구)은 「다른 지역 · 학교」에 접어 둔다.
 *   거르기 한 줄: 분야 칩 + 층 · 기간 · 정렬 선택.
 *   기본 보기(끌림 순 · 소재용, 1211 민열님 「그냥 나열」 피드백): 12/13 혜택 4단계로 구획 —
 *     대학생 · 20대(브랜드 · 팝업) → 우리 캠퍼스 · 지역 → 학생회 혜택 → 공공 · 지원사업(pull.ts tierOf, 백엔드 hub.tier).
 *     1단계는 작은 갈래 셋(12/13 19:51, pull.ts subOf) — 팝업 · 축제/행사 / 할인 프로모션 / 기타 프로모션. 갈래마다 촘촘한 카드 격자, 처음 두 줄 + 「더 보기」.
 *     모든 단계 안 순서는 앱과 같은 순서(rank). 2~4단계는 한 줄 카드 목록.
 *     학생회 혜택은 모든 대학생에게 같지 않아 따로 — 카드에 「학생회」와 「OO 학생만」을 붙인다(「대학생」 칩은 안 붙음).
 *     카드마다 「소재로 쓰기」 — 카피 한 줄 · 원문 · PNG. 마케팅팀이 여기서 소재를 가져간다.
 *   다른 정렬(앱과 같은 순서 등) · 검수 대기는 예전처럼 한 줄 카드 목록. 한 줄 카드는 「혜택 → 대상 → 기간 → 출처」 순서.
 *   같은 캠페인(group_key)은 가장 센 줄 하나로 묶고 펼치면 채널별. 검수 대기는 J/K · A · 1~4 단축키로 한 장씩.
 *
 * 데이터는 hubApi.ts 한 곳에서 읽는다 — 민열님 맥 hub 가 매 바퀴 백엔드에 올린 스냅샷. 「hub 갱신」 시각이 멈춰 있으면 맥이 꺼져 있는 것.
 * 지역 칸(region · school_code · scope_level)이 아직 없는 스냅샷이면 geo.ts 가 lv · where · school 로 짐작한다.
 */

type Row = HubItem & { kids: HubItem[]; isNew: boolean };
type Sort = "p" | "s" | "d" | "t" | "n";

const STATUS: [string, string][] = [["all", "전체"], ["마감임박", "마감 임박"], ["접수중", "받는 중"], ["상시", "상시"], ["예정", "곧 열림"], ["기간없음", "기간 표기 없음"]];
const SORT_LABEL: Record<Sort, string> = { p: "끌림 순 · 소재용", s: "앱과 같은 순서", d: "마감 가까운 순", t: "믿을 만한 순", n: "새로 들어온 순" };
const REJECT_REASONS = ["타깃 아님", "약함", "정보 틀림", "중복"];
const LEVEL_ORDER: HubLevel[] = ["nation", "region", "campus", "dept"];

/** 남색 칠 — 승인 같은 주된 행동에만. 18시 다크에서 바닥에 묻히지 않게 한 단계 밝힌다 */
const ON = "bg-navy text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0]";

/* ── 상태 칩 한 벌 — 기간 · 새로 · 승인 · 묶음 · 층이 모두 같은 모양 ── */
type Tone = "neutral" | "navy" | "urgent" | "warn" | "new" | "muted";
const TONE: Record<Tone, string> = {
  neutral: "bg-gray-100 text-gray-700",
  navy: "bg-navy/[0.07] text-navy",
  urgent: "bg-red-50 text-red-700 [:root[data-theme=dark]_&]:bg-red-400/15 [:root[data-theme=dark]_&]:text-red-200",
  warn: "bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200",
  new: "bg-red-500 text-white",
  muted: "bg-transparent text-gray-500 ring-1 ring-inset ring-gray-200",
};
function Chip({ tone = "neutral", children, className = "", title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return <span title={title} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[6px] px-1.5 py-[2px] text-[11px] font-bold leading-[1.45] tabular-nums ${TONE[tone]} ${className}`}>{children}</span>;
}
/** 층 표시점 — 칩 하나에 색 점만 달리해 네 층을 구분한다(칩 색이 넷으로 흩어지지 않게) */
const LV_DOT: Record<HubLevel, string> = { nation: "bg-gray-400", region: "bg-sky-500", campus: "bg-amber-500", dept: "bg-pink-500" };

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const okv = (v: string | null) => Boolean(v && !/^(없음|unknown|미상)$/i.test(v));
const short = (t: string | null) => { const s = String(t || "").split(/[(.,·]/)[0].trim(); return s.length > 18 ? "" : s; };
/** 세기 등급(hub_view 구간): 무료 · 1+1 90~ · 할인율 70~89 · 그 아래 */
/** 「12/9 17:05」 — 오늘이 아니면 날짜를 꼭 붙여 멈춘 게 보이게 */
const syncedLabel = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** hub 는 매시 돈다 — 3시간 넘게 멈췄으면 맥이 꺼진 것 */
const isStale = (iso: string | null) => { const t = iso ? new Date(iso).getTime() : NaN; return Number.isNaN(t) || Date.now() - t > 3 * 3600_000; };
const dd = (i: HubItem) => { const d = i.days_left !== undefined ? i.days_left : i.dday; return d == null ? 999 : d; };
/** 마감 가까운 순 정렬용 — 지난 항목(음수)은 맨 뒤 */
const ddOrd = (i: HubItem) => { const d = dd(i); return d < 0 ? 100000 - d : d; };
/** 정렬 점수 — 백엔드 rank(앱 · 슬랙과 같은 순서). 옛 백엔드면 세기 s */
const rk = (i: HubItem) => i.rank ?? i.s;
/** 받침에 따라 은/는 — 「계명대는」 「공과대학은」 */
const eunNeun = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? "은" : "는"; };
/** 층 칩 글 — 전국 · 대구 · 경북대 · IT대학 */
const placeLabel = (i: HubItem) => {
  const lv = levelOf(i);
  if (lv === "nation") return i.account === "gov24" ? "전국 · 정부" : "전국";
  if (lv === "region") { const r = regionOf(i); return r ? sidoName(r) : (i.zone && ZONE_LABEL[i.zone]) || "지역 미상"; }
  return i.where || i.school || LEVEL_LABEL[lv];
};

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
  const [path, setPath] = useState<Path>(ROOT);
  const [lvF, setLvF] = useState<HubLevel | "all">("all");
  const [student, setStudent] = useState(false);
  const [st, setSt] = useState("all");
  const [tp, setTp] = useState("all");
  const [sort, setSort] = useState<Sort>("p");
  const [usedOnly, setUsedOnly] = useState(false);   // 사용 기록 있는 것만 보기 — 표시용 선택, 기본 꺼짐
  const [pendingMode, setPendingMode] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [opened, setOpened] = useState(false);
  const [notice, setNotice] = useState("");   // 묶음 처리 부분 실패 등 — 카드가 사라져도 남는 안내
  const [moreS, setMoreS] = useState<Partial<Record<Sub, boolean>>>({});   // 1단계 작은 갈래 「더 보기」
  const [moreT, setMoreT] = useState<Partial<Record<Tier, boolean>>>({});   // 2~4단계 「더 보기」
  const [range, setRangeState] = useState<DateRange>(NO_RANGE);
  /** 날짜 범위 — URL 쿼리(from · to · basis)에 남겨 링크를 나누면 같은 결과가 나온다 */
  const setRange = useCallback((r: DateRange) => {
    const n = normRange(r);
    setRangeState(n);
    setOpen(null);
    const q = rangeToQuery(window.location.search.slice(1), n);
    window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
  }, []);
  /** 12/14 「전체 | 대학생 전용」 — 대학생이면 누구나 받는 것만(학생회 제휴 제외, pull.ts isStudent = 백엔드 student). URL ?only=student 로 새로고침해도 남는다 */
  const [stuOnly, setStuOnlyState] = useState(false);
  const setStuOnly = useCallback((v: boolean) => {
    setStuOnlyState(v);
    setOpen(null);
    const p = new URLSearchParams(window.location.search.slice(1));
    if (v) p.set("only", "student"); else p.delete("only");
    const q = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
  }, []);
  /** 12/15 「설문 통계」 — 목록 대신 지인용 혜택 설문 집계를 본다(SurveyStats). URL ?view=survey 로 새로고침해도 남는다 */
  const [survey, setSurveyState] = useState(false);
  const setSurvey = useCallback((v: boolean) => {
    setSurveyState(v);
    setOpen(null);
    const p = new URLSearchParams(window.location.search.slice(1));
    if (v) p.set("view", "survey"); else p.delete("view");
    const q = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
  }, []);
  /** 12/18 「다모아」 — 앱 혜택 탭 목업 + 설계 근거 · 확인할 것(Damoa). URL ?view=damoa */
  const [damoa, setDamoaState] = useState(false);
  const setDamoa = useCallback((v: boolean) => {
    setDamoaState(v);
    if (v) setSurveyState(false);
    setOpen(null);
    const p = new URLSearchParams(window.location.search.slice(1));
    if (v) p.set("view", "damoa"); else if (p.get("view") === "damoa") p.delete("view");
    const q = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
  }, []);
  useEffect(() => {
    const q = window.location.search.slice(1);
    setRangeState(rangeFromQuery(q));
    setStuOnlyState(new URLSearchParams(q).get("only") === "student");
    setSurveyState(new URLSearchParams(q).get("view") === "survey");
    setDamoaState(new URLSearchParams(q).get("view") === "damoa");
  }, []);

  /** 사용함 저장 · 되돌리기 응답을 그 항목에 바로 반영 — 다시 불러오지 않는다 */
  const applyUsed = useCallback((id: number, used: HubUsed[]) => {
    setFeed((cur) => cur ? { ...cur, items: cur.items.map((i) => (i.id === id ? { ...i, used } : i)) } : cur);
  }, []);

  const load = useCallback(async () => {
    setFeed(await loadHub());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const today = todayIso();
  const logos = useMemo(() => feed?.logos ?? {}, [feed]);
  const brand = useBrandColors(logos);
  /** 끌림 점수 — 로고 · 오늘 새로 · 채널 수까지 본다(pull.ts) */
  const score = useCallback((r: Row) => pull(r, { hasLogo: Boolean(logos[r.account]), isNew: r.isNew, kids: r.kids.length }), [logos]);
  const curated = !pendingMode && sort === "p";
  /** 기본: 자동 게시 · 승인 · 쓸모 2점 이상 · 마감 전 (시안과 같은 기준). 검수 대기는 따로 */
  const live = useMemo(() => (items ?? []).filter((i) => i.status !== "마감"), [items]);
  const isPub = (i: HubItem) => (i.review_state === "auto" || i.review_state === "approved") && (i.useful ?? 0) >= 2;
  /** 지금 보기(게시 중 / 검수 대기)의 항목 — 묶기 전. 커버리지 · 단위 건수는 여기서 묶음 수로 센다 */
  const pool = useMemo(() => live.filter((i) => (pendingMode ? i.review_state === "pending" : isPub(i))), [live, pendingMode]);
  const base = useMemo(() => (stuOnly ? pool.filter(isStudent) : pool), [pool, stuOnly]);
  const inView = useCallback((i: HubItem) => !stuOnly || isStudent(i), [stuOnly]);

  const isRoot = !path.region && !path.school && !path.unit;
  const cov = useMemo(() => coverage(base, feed?.geo), [base, feed?.geo]);
  const unitList = useMemo(() => (path.school ? units(base, path.school, feed?.geo) : []), [base, path.school, feed?.geo]);
  const schoolName = cov.schools.find((s) => s.key === path.school)?.name;
  const unitName = unitList.find((u) => u.key === path.unit)?.name;

  /** 경로 안(학생 시점이면 위층까지) — 범위로 먼저 거른 뒤 묶는다. 묶음의 대표가 범위 밖이라 통째로 빠지는 일이 없게 */
  const inScope = useCallback((i: HubItem) => (student && !isRoot ? inStudentView(i, path) : inPath(i, path)), [student, isRoot, path]);
  const scoped = useMemo(() => group(base.filter(inScope), today), [base, inScope, today]);
  /** 보기 전환 숫자도 고른 범위 기준 */
  const pubCount = useMemo(() => group(live.filter((i) => isPub(i) && inView(i) && inScope(i)), today).length, [live, inView, inScope, today]);
  const pendingCount = useMemo(() => group(live.filter((i) => i.review_state === "pending" && inView(i) && inScope(i)), today).length, [live, inView, inScope, today]);
  /** 「전체 | 대학생 전용」 숫자 — 지금 보기(게시 중 / 검수 대기) · 고른 범위 기준 */
  const allCount = useMemo(() => group(pool.filter(inScope), today).length, [pool, inScope, today]);
  const stuCount = useMemo(() => group(pool.filter((i) => isStudent(i) && inScope(i)), today).length, [pool, inScope, today]);

  // 처음엔 가장 센 줄 하나를 펼쳐서 보여 준다(목록 보기일 때만)
  useEffect(() => {
    if (opened || !scoped.length) return;
    setOpened(true);
    if (curated) return;   // 끌림 순(피처 카드)에선 처음부터 펴 두지 않는다 — 검수 대기로 넘어가면 J 로 첫 줄부터
    setOpen([...scoped].sort((a, b) => rk(b) - rk(a))[0].id);
  }, [scoped, opened, curated]);

  const lvCount = useMemo(() => {
    const c: Record<HubLevel, number> = { nation: 0, region: 0, campus: 0, dept: 0 };
    scoped.forEach((i) => { c[levelOf(i)] += 1; });
    return c;
  }, [scoped]);
  const inLv = useCallback((i: Row) => lvF === "all" || levelOf(i) === lvF, [lvF]);
  const topics = useMemo(() => {
    const c = new Map<string, number>();
    scoped.filter(inLv).forEach((i) => c.set(i.topic || "기타", (c.get(i.topic || "기타") ?? 0) + 1));
    const top = [...c.entries()].sort((a, b) => b[1] - a[1]);
    // 12/12 「팝업·굿즈」 칩은 건수가 적어도 늘 보이게(있을 때) — 맨 앞
    const pop = top.filter(([t]) => t === POPUP_TOPIC);
    return [...pop, ...top.filter(([t]) => t !== POPUP_TOPIC).slice(0, 7 - pop.length)];
  }, [scoped, inLv]);
  const list = useMemo(() => {
    const L = scoped.filter((i) => inLv(i) && (st === "all" || (st === "마감임박" ? isUrgent(i) : st === "기간없음" ? noPeriod(i) : i.status === st)) && (tp === "all" || (i.topic || "기타") === tp) && inRange(i, range) && (!usedOnly || hasUsed(i)));
    const cmp: Record<Sort, (a: Row, b: Row) => number> = {
      p: (a, b) => score(b) - score(a) || rk(b) - rk(a) || b.id - a.id,
      // 백엔드 sort_key 와 같게: rank → 마감 임박 먼저 → 마감 가까운 순(지난 것은 맨 뒤) → 최근 id
      s: (a, b) => rk(b) - rk(a) || Number(isUrgent(b)) - Number(isUrgent(a)) || ddOrd(a) - ddOrd(b) || b.id - a.id,
      d: (a, b) => dd(a) - dd(b) || b.s - a.s,
      t: (a, b) => (b.trust ?? 0) - (a.trust ?? 0) || b.s - a.s,
      n: (a, b) => Number(b.isNew) - Number(a.isNew) || b.id - a.id,
    };
    return L.sort(cmp[sort]);
  }, [scoped, inLv, st, tp, sort, score, range, usedOnly]);
  /** 끌림 순 보기 — 4단계 구획(12/13). 모든 단계 안은 앱과 같은 순서(rank → 마감 임박 → 마감 가까운 순), 1단계는 작은 갈래 셋으로 다시 나눈다 */
  const shelf = useMemo(() => {
    const by: Record<Tier, Row[]> = { 1: [], 2: [], 3: [], 4: [] };
    list.forEach((i) => by[tierOf(i)].push(i));
    const app = (a: Row, b: Row) => rk(b) - rk(a) || Number(isUrgent(b)) - Number(isUrgent(a)) || ddOrd(a) - ddOrd(b) || b.id - a.id;
    TIERS.forEach((k) => by[k].sort(app));
    const sub: Record<Sub, Row[]> = { popup: [], sale: [], etc: [] };
    by[1].forEach((i) => sub[subOf(i)].push(i));
    return { by, sub };
  }, [list]);
  /** 전국(경로 없음) 줄 수 — 범위 막대의 「전국」 칩 */
  const rootCount = useMemo(() => group(base, today).length, [base, today]);

  const goPath = useCallback((p: Path) => { setMoreS({}); setMoreT({}); setPath(p); setLvF("all"); setTp("all"); setOpen(null); if (!p.region && !p.school) setStudent(false); }, []);
  const resetFilters = () => { setUsedOnly(false); setLvF("all"); setSt("all"); setTp("all"); setRange(NO_RANGE); };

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
  const stale = feed ? isStale(feed.synced_at) : false;
  const filtered = usedOnly || lvF !== "all" || st !== "all" || tp !== "all" || hasRange(range);
  const placeName = (path.unit ? unitName ?? path.unit : null) ?? schoolName ?? (path.region ? sidoName(path.region) : null);
  const toggle = (id: number) => setOpen(open === id ? null : id);
  const rows = (rs: Row[]) => (
    <div className="flex flex-col gap-1.5">
      {rs.map((it) => <Card key={it.id} it={it} open={open === it.id} onToggle={() => toggle(it.id)} logo={logos[it.account]} onReviewed={afterReview} onNotice={setNotice} />)}
    </div>
  );
  /** 피처 · 타일을 누르면 그 묶음 아래에 상세를 편다(목록 줄은 줄 안에서 펼친다) */
  const openIn = (rs: Row[]) => {
    const it = rs.find((r) => r.id === open);
    if (!it) return null;
    return (
      <div className="mt-3 overflow-hidden rounded-[14px] border border-navy/25 bg-white shadow-[0_12px_32px_-20px_rgba(5,0,114,0.4)]">
        <div className="flex items-center gap-2 px-4 py-2.5">
          <b className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-gray-900">{it.one}</b>
          <button type="button" onClick={() => setOpen(null)} className={`${BTN} !py-1 !text-[12px]`}>접기</button>
        </div>
        <Detail it={it} onReviewed={afterReview} onNotice={setNotice} />
      </div>
    );
  };

  return (
    <UsedProvider value={applyUsed}>
    <div className="max-w-[1320px] mx-auto px-4 lg:px-7 pt-5 pb-24">
      {/* 머리 — 제목 · 갱신 시각 · 오늘 숫자 · 보기(게시 중 / 검수 대기) */}
      <header className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-[22px] font-bold tracking-[-0.02em] text-gray-900">
            <img src="/satellite/hub_app.svg" alt="" width={26} height={26} className="h-[26px] w-[26px] rounded-[7px] border border-black/[0.08]" aria-hidden="true" />
            허브
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-gray-500">
            <span>전국 20대 · 대학생 혜택 DB</span>
            <span aria-hidden="true" className="text-gray-300">|</span>
            <span>우리만 보는 화면</span>
            {feed && (
              <span className="inline-flex items-center gap-1.5 tabular-nums" title="민열님 맥의 hub 가 매시 수집한 뒤 올린 시각입니다. 맥이 꺼져 있으면 이 시각에서 멈춥니다.">
                <span aria-hidden="true" className="text-gray-300">|</span>
                <i aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${stale ? "bg-amber-500" : "bg-emerald-500"}`} />
                hub 갱신 {syncedLabel(feed.synced_at)}{stale && feed.synced_at ? <b className="font-semibold text-amber-700 [:root[data-theme=dark]_&]:text-amber-200"> · 멈춘 것 같음</b> : null}
              </span>
            )}
          </p>
        </div>
        {items && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Stat2 label="오늘 새로" value={scoped.filter((i) => i.isNew).length} />
            <Stat2 label="마감 임박" value={scoped.filter(isUrgent).length} warn />
            <div role="group" aria-label="보기" className="flex rounded-[11px] bg-gray-100 p-[3px]">
              {([[false, "게시 중", pubCount], [true, "검수 대기", pendingCount]] as [boolean, string, number][]).map(([pm, label, n]) => (
                <button key={label} type="button" aria-pressed={pendingMode === pm}
                  onClick={() => { if (pendingMode === pm) return; setPendingMode(pm); setOpen(null); resetFilters(); }}
                  className={`flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${focusRing} ${pendingMode === pm ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>
                  {pm && n > 0 && <i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                  {label}<b className="tabular-nums font-extrabold">{n}</b>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {notice && (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 [:root[data-theme=dark]_&]:bg-red-400/15 [:root[data-theme=dark]_&]:text-red-200">
          <span className="min-w-0 flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice("")} className={`${BTN} !py-0.5 !text-[12px]`}>닫기</button>
        </div>
      )}
      {feed === undefined && <Skeleton />}
      {feed === null && (
        <Empty title="허브 데이터를 읽지 못했습니다" body="서버가 깨어나는 중이거나 권한이 없을 수 있습니다. 잠시 뒤 다시 눌러 주세요."
          action={<button type="button" onClick={() => { setFeed(undefined); void load(); }} className={`h-9 rounded-[10px] px-4 text-[12.5px] font-bold ${ON} ${focusRing}`}>다시 읽기</button>} />
      )}
      {feed && !feed.synced_at && <Empty title="아직 hub 가 올린 혜택이 없습니다" body="민열님 맥의 hub 가 한 바퀴 돌고 나면 여기에 채워집니다." />}

      {feed && feed.synced_at && (
        <section aria-label="혜택" className="min-w-0">
          <div role="group" aria-label="대상" className="mb-3 inline-flex rounded-[11px] bg-gray-100 p-[3px]">
            {([[false, "전체", allCount], [true, "대학생 전용", stuCount]] as [boolean, string, number][]).map(([v, label, n]) => (
              <button key={label} type="button" aria-pressed={!survey && !damoa && stuOnly === v} onClick={() => { if (survey) setSurvey(false); if (damoa) setDamoa(false); if (stuOnly !== v) setStuOnly(v); }}
                className={`flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${focusRing} ${!survey && !damoa && stuOnly === v ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>
                {label}<b className="tabular-nums font-extrabold">{n}</b>
              </button>
            ))}
            <button type="button" aria-pressed={survey} onClick={() => { if (damoa) setDamoa(false); if (!survey) setSurvey(true); }}
              className={`flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${focusRing} ${survey ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>
              설문 통계
            </button>
            <button type="button" aria-pressed={damoa} onClick={() => { if (!damoa) setDamoa(true); }} title="앱 혜택 탭(다모아) 목업 · 설계 근거 · 확인할 것"
              className={`flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${focusRing} ${damoa ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>
              다모아
            </button>
          </div>
          {survey ? <SurveyStats /> : damoa ? <Damoa items={items ?? []} syncedAt={feed.synced_at} today={today} /> : (<>
          <ScopeBar cov={cov} path={path} total={rootCount} unitList={unitList} schoolName={schoolName}
            student={student} onStudent={(v) => { setStudent(v); setLvF("all"); }} onPath={goPath}
            nationalOn={isRoot && lvF === "nation"} onNational={() => { goPath(ROOT); setLvF("nation"); }} />

          {pendingMode && (
            <div className="mb-3 rounded-[12px] border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-900 [:root[data-theme=dark]_&]:border-amber-400/30 [:root[data-theme=dark]_&]:bg-amber-400/10 [:root[data-theme=dark]_&]:text-amber-100">
              <b className="font-bold">검수 대기만 보는 중</b> — 기간이 비었거나 선착순이거나 근거 문장이 원문에 없어서 사람이 봐야 하는 것들입니다. 판단하면 다음 카드가 펼쳐집니다.
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
                <span><Kbd>J</Kbd> <Kbd>K</Kbd> 이동</span>
                <span><Kbd>A</Kbd> 승인</span>
                <span>{REJECT_REASONS.map((r, i) => <span key={r} className="mr-2 whitespace-nowrap"><Kbd>{i + 1}</Kbd> {r}</span>)}</span>
              </span>
            </div>
          )}

          {/* 거르기 한 줄 — 분야 칩 + 층 · 기간 · 정렬 */}
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            {topics.length > 0 && (
              <div role="group" aria-label="분야" className="flex min-w-0 flex-wrap gap-1">
                {[["all", scoped.filter(inLv).length] as [string, number], ...topics].map(([t, n]) => (
                  <button key={t} type="button" onClick={() => setTp(t)} aria-pressed={tp === t}
                    className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${focusRing} ${tp === t ? "bg-gray-900 text-white [:root[data-theme=dark]_&]:bg-gray-100 [:root[data-theme=dark]_&]:text-gray-900" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}>
                    {t === "all" ? "분야 전체" : t}<span className="ml-1 tabular-nums opacity-60">{n}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Select label="층" value={lvF} onChange={(v) => { setLvF(v as HubLevel | "all"); setTp("all"); setOpen(null); }}
                options={(["all", ...LEVEL_ORDER] as (HubLevel | "all")[]).filter((k) => k === "all" || lvCount[k as HubLevel] > 0 || lvF === k)
                  .map((k) => [k, `${k === "all" ? "모든 층" : LEVEL_LABEL[k]} ${k === "all" ? scoped.length : lvCount[k]}`])} />
              <Select label="기간" value={st} onChange={setSt} options={STATUS} />
              <button type="button" aria-pressed={usedOnly} onClick={() => { setUsedOnly(!usedOnly); setOpen(null); }}
                className={`rounded-[9px] border px-2.5 py-1.5 text-[12.5px] font-semibold ${focusRing} ${usedOnly ? "border-navy/30 bg-navy/[0.06] text-navy" : "border-gray-200 bg-white text-gray-900"}`}>사용 기록 있는 것</button>
              <Select label="정렬" value={sort} onChange={(v) => setSort(v as Sort)} options={(Object.keys(SORT_LABEL) as Sort[]).map((k) => [k, SORT_LABEL[k]])} />
            </div>
          </div>
          <RangeBar range={range} onChange={setRange} shown={list.length} />

          {list.length === 0 ? (
            scoped.length === 0 && placeName ? (
              <Empty compact title={`${placeName}${eunNeun(placeName)} 아직 ${pendingMode ? "검수 대기가" : "혜택이"} 없습니다`}
                body={pendingMode ? "게시 중 보기로 돌아가면 이미 올라간 혜택이 보입니다." : "이 지역 · 학교의 학생회 · 학교 계정을 hub sources 에 넣으면 다음 바퀴부터 채워집니다. 학생 시점을 켜면 이곳 학생이 함께 보게 될 전국 · 시도 혜택이 보입니다."}
                action={<div className="flex flex-wrap justify-center gap-1.5">
                  {!student && !pendingMode && <button type="button" onClick={() => setStudent(true)} className={BTN}>학생 시점 켜기</button>}
                  <button type="button" onClick={() => goPath(ROOT)} className={BTN}>전국으로</button>
                </div>} />
            ) : (
              <Empty compact title={pendingMode && !filtered ? "검수 대기가 비었습니다" : "조건에 맞는 혜택이 없습니다"}
                body={pendingMode && !filtered ? "오늘 판단할 것을 모두 마쳤습니다." : "기간이나 분야, 층 조건을 풀어 보세요."}
                action={filtered ? <button type="button" onClick={resetFilters} className={BTN}>조건 풀기</button> : undefined} />
            )
          ) : curated ? (
            <>
              {/* 1단계 대학생 · 20대 — 작은 갈래 셋(팝업 · 축제/행사 / 할인 / 기타), 갈래마다 촘촘한 카드 격자 */}
              {shelf.by[1].length > 0 && (
                <section aria-labelledby="hub-tier-1" className="mb-9">
                  <ShelfHead id="hub-tier-1" tier={1} n={shelf.by[1].length} />
                  {SUBS.map((k) => (
                    <SubGrid key={k} id={`hub-sub-${k}`} label={SUB_LABEL[k]} rs={shelf.sub[k]} more={Boolean(moreS[k])} onMore={() => setMoreS((m) => ({ ...m, [k]: !m[k] }))}
                      card={(it, n) => (
                        <Fragment key={it.id}>
                          <FeatureCard it={it} index={n} logo={logos[it.account]} color={baseColor(it, brand)} open={open === it.id} onOpen={() => toggle(it.id)} />
                          {/* 펼친 상세는 그 카드 바로 다음 줄에 — 남는 칸은 dense 로 뒤 카드가 채움 */}
                          {open === it.id && <div className="col-span-full">{openIn([it])}</div>}
                        </Fragment>
                      )} />
                  ))}
                </section>
              )}
              {/* 2~4단계 — 우리 캠퍼스 · 지역 / 학생회 혜택 / 공공 · 지원사업. 앱과 같은 순서 목록 */}
              {([2, 3, 4] as Tier[]).filter((k) => shelf.by[k].length > 0).map((k) => (
                <section key={k} aria-labelledby={`hub-tier-${k}`} className="mb-9">
                  <ShelfHead id={`hub-tier-${k}`} tier={k} n={shelf.by[k].length} />
                  {rows(moreT[k] ? shelf.by[k] : shelf.by[k].slice(0, LIST_SHOWN))}
                  {shelf.by[k].length > LIST_SHOWN && <More open={Boolean(moreT[k])} n={shelf.by[k].length - LIST_SHOWN} onClick={() => setMoreT((m) => ({ ...m, [k]: !m[k] }))} />}
                </section>
              ))}
            </>
          ) : (
            <>
              {/* 목록 머리 — 카드 칸 이름(넓을 때만) */}
              <div className="mb-1.5 hidden grid-cols-[64px_minmax(0,1fr)_104px_minmax(0,176px)_16px] gap-4 px-3.5 text-[11px] font-bold tracking-[0.04em] text-gray-400 md:grid">
                <span className="text-center">세기</span><span>혜택 · 대상</span><span className="text-right">기간</span><span>출처</span><span />
              </div>
              {rows(list)}
              <p className="mt-2 px-1 text-[11.5px] text-gray-400">{list.length}줄 · {SORT_LABEL[sort]} · 같은 캠페인은 한 줄로 묶고, 펼치면 채널별로 보입니다</p>
            </>
          )}

          <p className="mt-8 max-w-[760px] text-[11.5px] leading-relaxed text-gray-500">
            혜택은 4단계로 나눕니다 — 대학생 · 20대(브랜드 · 팝업 · 결제사 쿠폰) → 우리 캠퍼스 · 지역(상권 · 지역 행사 · 학교 공지) → 학생회 혜택(그 학생회 학생만) → 공공 · 지원사업(특정 집단 장학금은 맨 끝). 우리 매장은 늘 맨 앞입니다.
            대학생 · 20대 칸은 팝업 · 축제/행사 · 할인 프로모션(무료 · 1+1 · 할인율 · 금액 · 결제사 할인) · 기타 프로모션(증정 · 적립 · 응모 · 추첨 등) 셋으로 나눠 카드로 봅니다. 모든 칸이 앱 혜택 탭과 같은 순서입니다.
            앱 순서는 같은 단계 안에서 대학생이면 누구나 받는 혜택(학우 · 재학 · 학생증 인증)이 먼저, 그다음 혜택 강한 순이고, 대학생 · 20대 칸은 마감 7일 이내 · 선착순 · 곧 오픈하는 급한 혜택을 한 등급 남짓까지 올립니다.
            「대학생 전용」은 대학생이면 누구나 받는 혜택만 같은 4단계로 보여 줍니다(학생회 제휴는 빠짐). 「거리 있음」은 쓸모는 있지만 대학생이 당장 누릴 혜택과 거리가 있어 같은 단계 맨 뒤로 보낸 것입니다.
            「다른 지역 · 학교」의 시도 커버리지에서 점선 칸은 아직 출처가 없는 곳입니다 — 그곳 학생회 · 학교 · 지자체 계정을 넣는 것이 다음 할 일입니다.
          </p>
          </>)}
        </section>
      )}
    </div>
    </UsedProvider>
  );
}

/** 끌림 순 목록에서 처음 보이는 줄 수 — 나머지는 「더 보기」 */
const LIST_SHOWN = 8;

/** 선택 칸 — 층 · 기간 · 정렬. 칩 줄이 넷이던 것을 하나로 줄이려고 둘째 조건은 선택으로 */
/** 날짜 범위 — 키보드로 쓰거나 달력으로 고른다. 기준은 혜택 기간(겹침) 또는 수집일 */
function RangeBar({ range, onChange, shown }: { range: DateRange; onChange: (r: DateRange) => void; shown: number }) {
  const on = hasRange(range);
  const field = `rounded-[9px] border px-2 py-1.5 text-[12.5px] font-semibold tabular-nums ${focusRing} ${on ? "border-navy/30 bg-navy/[0.06] text-navy" : "border-gray-200 bg-white text-gray-900"}`;
  const quick: [string, "week" | "month" | "next" | "last30"][] = [["이번 주", "week"], ["이번 달", "month"], ["다음 달", "next"], ["지난 30일", "last30"]];
  return (
    <div role="group" aria-label="날짜 범위" className="mb-4 -mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-gray-500">
      <label className="flex items-center gap-1.5">시작
        <input type="date" value={range.from} onChange={(e) => onChange({ ...range, from: e.target.value })} className={field} />
      </label>
      <span aria-hidden>~</span>
      <label className="flex items-center gap-1.5">끝
        <input type="date" value={range.to} onChange={(e) => onChange({ ...range, to: e.target.value })} className={field} />
      </label>
      <label className="flex items-center gap-1.5">기준
        <select value={range.basis} onChange={(e) => onChange({ ...range, basis: e.target.value === "seen" ? "seen" : "period" })} className={field}>
          <option value="period">혜택 기간이 겹침</option>
          <option value="seen">수집일</option>
        </select>
      </label>
      <label className={`flex items-center gap-1.5 ${range.basis === "seen" ? "opacity-50" : ""}`}>
        <input type="checkbox" checked={range.always} disabled={range.basis === "seen"} onChange={(e) => onChange({ ...range, always: e.target.checked })} />
        상시 포함
      </label>
      <span className="flex flex-wrap gap-1">
        {quick.map(([n, k]) => (
          <button key={k} type="button" onClick={() => onChange({ ...range, ...quickRange(k, new Date()) })}
            className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${focusRing}`}>{n}</button>
        ))}
        <button type="button" onClick={() => onChange(NO_RANGE)} disabled={!on}
          className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40 ${focusRing}`}>지우기</button>
      </span>
      {on && <span aria-live="polite" className="tabular-nums">{shown}줄</span>}
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const on = value !== options[0]?.[0];
  return (
    <label className="flex items-center gap-1.5 text-[12px] text-gray-500">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className={`rounded-[9px] border px-2 py-1.5 text-[12.5px] font-semibold ${focusRing} ${on ? "border-navy/30 bg-navy/[0.06] text-navy" : "border-gray-200 bg-white text-gray-900"}`}>
        {options.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </select>
    </label>
  );
}

const SHELF: Record<Tier, { sub: string; bar: string }> = {
  1: { sub: "브랜드 · 팝업 · 결제사 쿠폰 — 혜택 강하고 급한 것 먼저, 끌리는 것일수록 크게", bar: "bg-[#E8590C]" },
  2: { sub: "상권 · 지역 행사 · 학교 공지 — 이 캠퍼스 · 지역 학생이 받는 것", bar: "bg-sky-600" },
  3: { sub: "학생회 제휴 — 그 학교 · 단과대 · 학과 학생만 받습니다. 모든 대학생에게 같지 않습니다", bar: "bg-amber-500" },
  4: { sub: "정부24 · 온통청년 · 지자체 지원 — 특정 집단 대상 장학금은 맨 끝", bar: "bg-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]" },
};
function ShelfHead({ id, tier: k, n }: { id: string; tier: Tier; n: number }) {
  const h = SHELF[k];
  return (
    <div className="mb-3 flex items-end gap-3">
      <span aria-hidden="true" className={`h-7 w-1.5 rounded-full ${h.bar}`} />
      <h2 id={id} className="font-display text-[22px] leading-none tracking-[-0.02em] text-gray-900">{TIER_LABEL[k]}</h2>
      <span className="pb-0.5 text-[13px] font-bold tabular-nums text-gray-400">{n}</span>
      <span className="hidden pb-0.5 text-[12px] text-gray-500 sm:inline">{h.sub}</span>
    </div>
  );
}

function More({ open, n, onClick }: { open: boolean; n: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open}
      className={`mt-1.5 w-full rounded-[10px] border border-dashed border-gray-300 py-2 text-[12.5px] font-bold text-gray-600 hover:border-navy/30 hover:text-navy ${focusRing}`}>
      {open ? "접기" : `${n}건 더 보기`}
    </button>
  );
}

/** 격자 열 수 — 칸 폭이 화면 따라 바뀌므로 그려진 격자에서 잰다(「더 보기」 전 보일 줄 수 계산용) */
function useCols(fallback: number, dep: number): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length));
    f();
    const ro = new ResizeObserver(f);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dep]);
  return [ref, cols];
}

/**
 * 대학생 · 20대 안 작은 갈래 하나(12/13) — 이름 · 건수 · 카드 두 묶음.
 * 12/13 21:37 민열님 「사진 없는 카드가 큰 글자 · 단색 칸만 차지한다」 → 사진 카드(4:5) 격자를 먼저, 그 아래 사진 없는 카드는
 * 압축형(가로 타일) 목록으로 2~4열 촘촘히. 둘 다 rank 순서 그대로(foldSub). 처음엔 사진 2줄 + 압축형 2줄, 나머지는 「N건 더 보기」
 */
function SubGrid({ id, label, rs, more, onMore, card }: { id: string; label: string; rs: Row[]; more: boolean; onMore: () => void; card: (it: Row, index: number) => React.ReactNode }) {
  const [photoGrid, photoCols] = useCols(6, rs.length);
  const [plainGrid, plainCols] = useCols(3, rs.length);
  const short = foldSub(rs, photoCols, plainCols), all = foldSub(rs, photoCols, plainCols, true);
  const { photo, plain } = more ? all : short;
  return (
    <div role="group" aria-labelledby={id} className="mt-5 [&:nth-child(2)]:mt-0">
      <h3 id={id} className="mb-2 flex items-baseline gap-2 text-[14px] font-extrabold tracking-[-0.01em] text-gray-800">
        {label}<span className="text-[12.5px] font-bold tabular-nums text-gray-400">{rs.length}</span>
      </h3>
      {rs.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-gray-200 px-3 py-2 text-[12.5px] text-gray-500">아직 없음</p>
      ) : (
        <>
          {all.photo.length > 0 && (
            <div ref={photoGrid} className="grid grid-flow-dense grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2.5">
              {photo.map((it, k) => card(it, Math.min(k, 11)))}
            </div>
          )}
          {all.plain.length > 0 && (
            <div ref={plainGrid} className={`grid grid-flow-dense grid-cols-[repeat(auto-fill,minmax(min(100%,max(272px,calc((100%_-_24px)/4))),1fr))] gap-2 ${all.photo.length ? "mt-2.5" : ""}`}>
              {plain.map((it, k) => card(it, Math.min(photo.length + k, 11)))}
            </div>
          )}
          {short.hidden > 0 && <More open={more} n={short.hidden} onClick={onMore} />}
        </>
      )}
    </div>
  );
}

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-[5px] border border-amber-300/80 bg-white px-1 font-sans text-[10.5px] font-bold text-amber-900 shadow-[0_1px_0_rgba(0,0,0,0.06)] [:root[data-theme=dark]_&]:border-amber-300/30 [:root[data-theme=dark]_&]:text-amber-100">{children}</kbd>
);

function Stat2({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <span className="flex items-baseline gap-1.5 rounded-[11px] border border-gray-200 bg-white px-3 py-1.5 text-[12px] text-gray-500">
      {label}<b className={`text-[15px] font-extrabold tabular-nums ${warn && value > 0 ? "text-red-600 [:root[data-theme=dark]_&]:text-red-300" : "text-gray-900"}`}>{value}</b>
    </span>
  );
}

function Empty({ title, body, action, compact }: { title: string; body: string; action?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={`rounded-[14px] border border-dashed border-gray-300 bg-white text-center ${compact ? "px-6 py-9" : "px-6 py-14"}`}>
      <p className="text-[14px] font-bold text-gray-800">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[440px] text-[12.5px] leading-relaxed text-gray-500">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** 읽는 중 — 실제 배치(왼쪽 탐색기 + 오른쪽 카드 줄)와 같은 모양으로 */
function Skeleton() {
  const bar = "rounded-md bg-gray-100 animate-pulse";
  return (
    <div aria-busy="true" aria-label="허브 읽는 중" className="grid items-start gap-5 lg:grid-cols-[272px_minmax(0,1fr)]">
      <div className="flex flex-col gap-3 rounded-[16px] border border-gray-200 bg-white p-4">
        <div className={`h-9 ${bar}`} />
        <div className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map((i) => <div key={i} className={`h-12 ${bar}`} />)}</div>
        <div className="grid grid-cols-3 gap-1.5">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={`h-12 ${bar}`} />)}</div>
        {[0, 1, 2, 3].map((i) => <div key={i} className={`h-7 ${bar}`} />)}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className={`mb-2 h-[86px] !rounded-[14px] ${bar}`} />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="grid grid-cols-[64px_minmax(0,1fr)_104px] items-center gap-4 rounded-[12px] border border-gray-200 bg-white px-3.5 py-3" style={{ opacity: 1 - i * 0.11 }}>
            <div className={`h-8 ${bar}`} />
            <div className="flex flex-col gap-1.5"><div className={`h-4 w-3/5 ${bar}`} /><div className={`h-3 w-2/5 ${bar}`} /></div>
            <div className={`ml-auto h-6 w-16 ${bar}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** 출처 로고 — 좁을 때 18px, 넓을 때 28px. 한 번만 그린다 */
function Logo({ it, src }: { it: HubItem; src?: string }) {
  const box = "h-[18px] w-[18px] rounded-[5px] md:h-7 md:w-7 md:rounded-[8px]";
  if (src) return <img src={src} alt="" width={28} height={28} className={`shrink-0 border border-black/[0.06] object-cover ${box}`} />;
  const t = it.account === "gov24" ? "정부" : (it.org || it.provider || "?").slice(0, 2);
  return <span className={`grid shrink-0 place-items-center bg-navy/[0.08] text-[8px] font-extrabold tracking-[-0.04em] text-navy md:text-[10.5px] ${box}`}>{t}</span>;
}

function Pow({ s, sl, small }: { s: number; sl: string; small?: boolean }) {
  const t = powTier(s);
  const cls = t === 3 ? ON : t === 2 ? "bg-navy/[0.08] text-navy" : "bg-gray-100 text-gray-600";
  return <span className={`block w-[64px] rounded-[8px] text-center font-extrabold tracking-[-0.03em] tabular-nums ${small ? "py-0.5 text-[12.5px]" : "py-1 text-[15px]"} ${cls}`}>{sl}</span>;
}

function Meter({ s }: { s: number }) {
  const f = Math.max(1, Math.round(s / 20));
  return (
    <span className="flex gap-0.5" aria-label={`혜택 세기 ${s}`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={`h-[3px] w-[11px] rounded-sm ${i <= f ? `bg-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]` : "bg-gray-200"}`} />)}
    </span>
  );
}

/** 층 칩 — 색 점 + 이름(전국 · 대구 · 경북대 · IT대학) */
function Place({ it }: { it: HubItem }) {
  const lv = levelOf(it);
  return (
    <span title={LEVEL_LABEL[lv]} className="inline-flex min-w-0 max-w-full items-center gap-1 text-[11.5px] text-gray-500">
      <i aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${LV_DOT[lv]}`} />
      <span className="truncate">{placeLabel(it)}</span>
    </span>
  );
}

/** 기간 칩 — 마감 · D-n · 곧 열림 · 상시 · 기간 표기 없음 · 받는 중 */
function Period({ it }: { it: HubItem }) {
  const d = it.days_left !== undefined ? it.days_left : it.dday, until = md(it.apply_until);
  const [b, tone, sub]: [string, Tone, string] =
    d != null && d < 0 ? ["마감", "muted", until ? `${until}까지였음` : ""]
    : isUrgent(it) ? [d === 0 ? "오늘 마감" : `D-${d}`, "urgent", until ? `${until}까지` : ""]
      : it.status === "예정" ? ["곧 열림", "warn", it.apply_from ? `${md(it.apply_from)} 오픈` : ""]
        : it.status === "상시" ? ["상시", "neutral", ""]
          : noPeriod(it) ? ["기간 표기 없음", "neutral", "원문 확인 필요"]   // 12/18 설문 v4: 기간 미상도 다른 혜택과 같은 무게로(경고색 뺌)
            : [d != null ? `D-${d}` : "받는 중", "neutral", until ? `${until}까지` : ""];
  return (
    <span className="flex flex-col items-end text-right">
      <Chip tone={tone} className="!text-[11.5px] !px-2 !py-[3px]">{b}</Chip>
      {sub && <small className="mt-0.5 text-[10.5px] tabular-nums text-gray-400">{sub}</small>}
    </span>
  );
}

/** 묶음 안에서 대표와 같은 혜택 · 같은 학교인가 — 글자만 비교(공백 무시) */
const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, "");
const sameOffer = (a: HubItem, b: HubItem) => norm(a.benefit || a.one) === norm(b.benefit || b.one) && norm(a.school) === norm(b.school);

type OnReviewed = (id: number, a: "approve" | "reject" | "fix", reason?: string) => void;

/** 한 줄 카드 — 혜택 → 대상 → 기간 → 출처 */
function Card({ it, open, logo, onToggle, onReviewed, onNotice }: { it: Row; open: boolean; logo?: string; onToggle: () => void; onReviewed: OnReviewed; onNotice: (m: string) => void }) {
  const src = it.org || it.provider || it.account;
  return (
    <div className={`overflow-hidden rounded-[12px] border bg-white transition-shadow ${open ? "border-navy/25 shadow-[0_8px_24px_-16px_rgba(5,0,114,0.35)]" : "border-gray-200 hover:border-gray-300"}`}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className={`grid w-full items-center gap-x-3 gap-y-1 px-3.5 py-3 text-left md:gap-x-4 md:gap-y-0 ${focusRing} grid-cols-[64px_minmax(0,1fr)_auto] md:grid-cols-[64px_minmax(0,1fr)_104px_minmax(0,176px)_16px]`}>
        <span className="row-span-2 flex flex-col items-center gap-1 md:row-span-1"><Pow s={it.s} sl={it.sl} /><Meter s={it.s} /></span>

        {/* 혜택 · 대상 */}
        <span className="col-start-2 row-start-1 min-w-0">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14.5px] font-bold tracking-[-0.015em] text-gray-900">{it.one}</span>
            {it.isNew && <Chip tone="new">새로</Chip>}
            {tierOf(it) === 3 && <Chip tone="warn">학생회</Chip>}
            {it.kids.length > 0 && <Chip tone="navy">채널 {it.kids.length + 1}곳</Chip>}
            <UsedBadge it={it} interactive={false} />
            {it.review_state === "approved" && <Chip tone="muted">승인됨</Chip>}
            {it.review_state === "pending" && <Chip tone="warn">검수 대기</Chip>}
            {it.fit === "far" && <Chip tone="muted" className="!font-semibold !text-gray-400" title="쓸모는 있지만 대학생이 당장 누릴 혜택과는 거리가 있어 같은 단계 맨 뒤로 보냅니다">거리 있음</Chip>}
          </span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-gray-500" title={audLabel(it)}>
            <b className="shrink-0 font-semibold text-gray-400">대상</b>
            {councilOnly(it) && <b className="shrink-0 font-extrabold text-amber-800 [:root[data-theme=dark]_&]:text-amber-200">{councilOnly(it)}</b>}
            <span className={`truncate ${audLabel(it) === "원문에 없음" ? "italic text-gray-400" : "text-gray-700"}`}>{audLabel(it)}</span>
            {okv(it.verify_method) && short(it.verify_method) && <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex"><Dot />{short(it.verify_method)}</span>}
          </span>
        </span>

        <span className="col-start-3 row-start-1"><Period it={it} /></span>

        {/* 출처 — 좁을 때는 둘째 줄, 넓을 때는 넷째 칸. 같은 요소 하나를 자리만 옮긴다 */}
        <span className="col-span-2 col-start-2 row-start-2 flex min-w-0 items-center gap-1.5 md:col-span-1 md:col-start-4 md:row-start-1 md:gap-2">
          <Logo it={it} src={logo} />
          <span className="flex min-w-0 items-center gap-1.5 md:flex-col md:items-start md:gap-0">
            <span className="truncate text-[12px] font-semibold text-gray-700 md:text-[12.5px] md:text-gray-800">{src}</span>
            <Place it={it} />
          </span>
        </span>
        <IconChevronRight size={16} stroke={2.2} aria-hidden="true" className={`hidden transition-transform duration-150 md:col-start-5 md:row-start-1 md:block ${open ? "rotate-90 text-navy" : "text-gray-300"}`} />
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

/** 묶음 줄 끝의 링크 — 대표 링크 하나, 글은 갈래 이름 */
function KidLink({ it }: { it: HubItem }) {
  const { main } = linksOf(it);
  if (!main) return <span />;
  return <a href={main.href} target="_blank" rel="noopener noreferrer" title={main.href} className={`truncate text-right hover:underline ${main.kind === "source" ? "font-semibold text-gray-500 hover:text-navy" : "font-bold text-navy [:root[data-theme=dark]_&]:text-[#C9CAFF]"}`}>{main.label}<span className="sr-only"> (새 창)</span></a>;
}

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
    <div className="grid gap-5 border-t border-gray-200 bg-gray-50/60 px-4 py-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:pl-[94px] md:pr-5">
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
        </div>
        {/* 12/14 링크 — 대표 링크(쿠폰 · 신청 → 상세 → 원문) 하나 + 다를 때만 보조 */}
        <div className="mt-3.5"><H4>링크</H4><HubLinks it={it} /></div>
        <div className="mt-3 rounded-[10px] bg-white px-2.5 py-2 ring-1 ring-inset ring-gray-200"><MaterialPlain it={it} /><UsedBadge it={it} className="mt-1.5" /></div>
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
            <div key={k.id} className="grid grid-cols-[64px_1fr_auto] sm:grid-cols-[64px_1fr_110px_80px] items-center gap-3 py-1 text-[12.5px]">
              <Pow s={k.s} sl={k.sl} small />
              <span className="min-w-0 truncate text-gray-800">{k.one}<span className="ml-1.5 text-gray-400">{k.org}</span></span>
              <span className="hidden sm:block text-gray-500">{k.apply_until ? `${md(k.apply_until)}까지` : ""}</span>
              <KidLink it={k} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
