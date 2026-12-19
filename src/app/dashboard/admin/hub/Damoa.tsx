"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowUpRight, IconChevronLeft, IconChevronRight, IconHeart, IconHeartFilled, IconHome, IconLayoutGrid, IconRefresh, IconShare2, IconUser } from "@tabler/icons-react";
import { focusRing, surface } from "../_shared/ui";
import type { HubItem } from "./hubApi";
import { isPopup } from "./pull";
import {
  atShort, brandName, byCat, CAT_LABEL, catOf, condLine, dayShort, heroOf, mockPool, nowRows, openCount, priceOf, shortLine, sortNotes, splitUrls, STU_VOTES, stuText,
  nearLine, nearMap, SPOTS, tileOf, TOP_HOW, TOP_LABEL, TOP_VOTES, topRow, untilText, URG_LABEL, URG_VOTES, urgText, weekRows, wonText,
  type Cat, type DamoaDoc, type DamoaItem, type DamoaNote, type NearMap, type SpotKey, type StuMode, type TopMode, type UrgMode,
} from "./damoaCalc";

/**
 * 허브 「다모아」(1218 민열님) — 앱 혜택 탭을 지금 근거대로 그리면 어떤 화면인지 눌러 보는 목업 + 그 근거 · 아직 확인할 것.
 *
 *   왼쪽 휴대폰: 틀은 민찬 「매거진 탭 종합 검수판 Rev.2」 안 C(학사력 띠 · 미션 한 줄 · 하단 탭 · 상세 시트), 순서 · 표시 방식은 지인 설문 v4.1(12/20, 29명).
 *     혜택은 허브 스냅샷의 전국 브랜드 혜택 그대로. 우리 매장 · 학생회 · 청년 칸은 제휴 매장 실명을 피하려고 가상 예시(「예시」 표시).
 *     화면 안 스크롤 · 카테고리 칩 · 카드 → 상세 시트(조건 한 줄 · 원래가 → 할인가 · 쿠폰 바로 받기 · 상세 보기 · 저장 · 공유) · 뒤로 가기가 실제로 돈다.
 *     외부 브랜드 사진은 쓰지 않는다(12/11) — 브랜드 머리글자 칸.
 *   오른쪽: 「바꿔 보기」(설문에서 갈린 것을 토글로) · 「설계 근거」 · 「확인할 것 · 고민할 것」.
 *     메모는 코드에 없다 — 백엔드 hub:damoa 를 읽는다. 허브 정본의 `hub.py damoa notes …` 와 구맥의 하루 1번 슬랙 갱신이 고친다.
 *
 * 휴대폰 안은 앱 화면이라 세틀라이트 다크 테마를 따르지 않는다 — 색을 값으로 적는다.
 */

const NAVY = "#050072", INK = "#14142B", SUB = "#6B6F85", LINE = "#ECECF4", LAV = "#EEEFFE", ACCENT = "#4B4DED", RED = "#E5484D";

/* ── 가상 예시(허브 데이터 아님) — 제휴 매장 실명을 쓰지 않으려고 만든 이름 ── */
interface Sample { key: string; brand: string; hero: string; line: string; cond: string; until: string; kind: "ours" | "council" | "youth"; tag: string }
const OURS: Sample[] = [
  { key: "o1", kind: "ours", brand: "샘플덮밥 정문점", hero: "1,000원", line: "모든 덮밥 1,000원 할인", cond: "주문할 때 쿠폰 화면 보여 주기 · 1인 1장", until: "이번 달", tag: "우주라이크" },
  { key: "o2", kind: "ours", brand: "예시김밥 북문점", hero: "무료", line: "라면 주문 시 공깃밥 무료", cond: "매장 식사만 · 다른 쿠폰과 같이 못 씀", until: "이번 달", tag: "우주라이크" },
  { key: "o3", kind: "ours", brand: "모의카페 쪽문점", hero: "스탬프", line: "아메리카노 7잔 모으면 1잔", cond: "하루 한 번 적립", until: "상시", tag: "우주라이크" },
];
const COUNCIL: Sample[] = [
  { key: "c1", kind: "council", brand: "예시치킨 북문점", hero: "10%", line: "포장 주문 10% 할인", cond: "IT대학 학생증 보여 주기", until: "2학기 동안", tag: "IT대학 학생만" },
  { key: "c2", kind: "council", brand: "샘플스터디카페", hero: "1시간", line: "시험기간 1시간 무료 이용", cond: "총학생회 제휴 · 학생증 보여 주기", until: "시험기간", tag: "경북대 학생만" },
];
const YOUTH: Sample[] = [
  { key: "y1", kind: "youth", brand: "천원의 아침밥", hero: "1,000원", line: "학생식당 아침 한 끼 1,000원", cond: "재학생 · 학기 중 평일 아침", until: "학기 중", tag: "대학생" },
  { key: "y2", kind: "youth", brand: "청년 문화예술패스", hero: "지원금", line: "공연 · 전시 관람비 지원", cond: "해당 나이 · 선착순 신청", until: "신청 기간 확인", tag: "청년" },
];

type Group = "cat" | "mc";
type PriceMode = "pair" | "pct";
type Open = { t: "item"; it: DamoaItem } | { t: "sample"; s: Sample } | null;
type Page = { title: string; rows: DamoaItem[] } | null;
type Tab = "damoa" | "home" | "my";

interface Look { stu: StuMode; urg: UrgMode; price: PriceMode }

export function Damoa({ items, syncedAt, today }: { items: HubItem[]; syncedAt: string | null; today: string }) {
  const pool = useMemo(() => mockPool(items as DamoaItem[]), [items]);
  const [top, setTop] = useState<TopMode>("pick");
  const [group, setGroup] = useState<Group>("cat");
  const [look, setLook] = useState<Look>({ stu: "school", urg: "today", price: "pair" });
  // 「내 주변 혜택」 — 견본 자리 좌표로 앱 공개 읽기를 불러 가까운 매장(지점 · 거리)을 받는다. 그 줄을 볼 때만 부른다
  const [spot, setSpot] = useState<SpotKey>("knu");
  const [near, setNear] = useState<{ spot: SpotKey; map: NearMap } | { spot: SpotKey; error: string } | null>(null);
  useEffect(() => {
    if (top !== "near") return;
    let dead = false;
    (async () => {
      try {
        const r = await fetch(`/api/hub/near?spot=${spot}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (dead) return;
        if (!r.ok) setNear({ spot, error: (d as { detail?: string }).detail ?? `HTTP ${r.status}` });
        else setNear({ spot, map: nearMap((d as { items?: unknown }).items) });
      } catch (e) {
        if (!dead) setNear({ spot, error: (e as Error).message });
      }
    })();
    return () => { dead = true; };
  }, [top, spot]);
  const nearNow = near && near.spot === spot && "map" in near ? near.map : undefined;
  const nearState = top !== "near" ? "" : !near || near.spot !== spot ? "가까운 매장을 불러오는 중" : "error" in near ? `가까운 매장을 못 불러와 흔한 브랜드로 대신 채움(${near.error})`
    : near.map.size === 0 ? "이 자리 반경 1km 안에 매장이 있는 혜택이 없음 — 흔한 브랜드로 대신 채움" : `${SPOTS.find((s) => s.key === spot)?.label} 반경 1km 안에 매장이 있는 혜택 ${near.map.size}건`;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[388px_minmax(0,1fr)]">
      <div className="xl:sticky xl:top-4">
        <Phone pool={pool} top={top} group={group} look={look} syncedAt={syncedAt} today={today} near={nearNow} spotLabel={SPOTS.find((s) => s.key === spot)?.label ?? ""} />
        <p className="mx-auto mt-3 max-w-[372px] text-center text-[11.5px] leading-relaxed text-gray-500">
          화면 안에서 스크롤하고 칩 · 카드 · 버튼을 눌러 보세요. 혜택은 허브의 전국 브랜드 혜택 {pool.length}건 그대로이고, 「예시」가 붙은 칸은 가상입니다.
        </p>
      </div>
      <div className="min-w-0 space-y-3">
        <Switches top={top} onTop={setTop} group={group} onGroup={setGroup} look={look} onLook={setLook} spot={spot} onSpot={setSpot} nearState={nearState} />
        <Notes />
      </div>
    </div>
  );
}

/* ───────────────────────── 휴대폰 ───────────────────────── */

function Phone({ pool, top, group, look, syncedAt, today, near, spotLabel }: { pool: DamoaItem[]; top: TopMode; group: Group; look: Look; syncedAt: string | null; today: string; near?: NearMap; spotLabel: string }) {
  const [tab, setTab] = useState<Tab>("damoa");
  const [cat, setCat] = useState<Cat | "all">("all");
  const [page, setPage] = useState<Page>(null);
  const [open, setOpen] = useState<Open>(null);
  const [detail, setDetail] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [got, setGot] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((m: string) => {
    setToast(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 1800);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  /** 목록 화면을 열고 닫을 때 · 칩을 바꿀 때 맨 위로 */
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [page, tab]);

  const groups = useMemo(() => byCat(pool), [pool]);
  const topRows = useMemo(() => topRow(pool, top, 6, near), [pool, top, near]);
  const soon = useMemo(() => nowRows(pool), [pool]);
  const fresh = useMemo(() => weekRows(pool, today), [pool, today]);
  const strong = useMemo(() => pool.slice(0, 8), [pool]);
  const catRows = useMemo(() => (cat === "all" ? [] : pool.filter((i) => catOf(i) === cat)), [pool, cat]);

  const show = (it: DamoaItem) => { setDetail(false); setOpen({ t: "item", it }); };
  const showSample = (s: Sample) => { setDetail(false); setOpen({ t: "sample", s }); };
  const keyOf = (o: NonNullable<Open>) => (o.t === "item" ? `i${o.it.id}` : o.s.key);
  const toggleSave = (k: string) => setSaved((cur) => { const n = new Set(cur); if (n.has(k)) { n.delete(k); say("저장을 풀었어요"); } else { n.add(k); say("저장했어요 · 마감 전에 알려 드릴게요"); } return n; });

  const row = (it: DamoaItem) => <Row key={it.id} it={it} look={look} saved={saved.has(`i${it.id}`)} onOpen={() => show(it)} />;
  /** 묶음 하나 — 앞의 세 줄만 보이고 「전체 n」을 누르면 그 묶음의 목록 화면으로 */
  const section = (title: string, rows: DamoaItem[], all: DamoaItem[], note?: string) => rows.length > 0 && (
    <section key={title} data-sec={title} className="mt-6">
      <SecHead title={title} note={note} more={all.length > 3 ? `전체 ${all.length}` : undefined} onMore={() => setPage({ title, rows: all })} />
      <div className="mt-2 overflow-hidden rounded-[16px] bg-white" style={{ border: `1px solid ${LINE}` }}>{rows.slice(0, 3).map(row)}</div>
    </section>
  );
  const sampleSection = (title: string, note: string, rows: Sample[]) => (
    <section key={title} data-sec={title} className="mt-6">
      <SecHead title={title} note={note} sample />
      <div className="mt-2 overflow-hidden rounded-[16px] bg-white" style={{ border: `1px solid ${LINE}` }}>
        {rows.map((s) => <SampleRow key={s.key} s={s} onOpen={() => showSample(s)} />)}
      </div>
    </section>
  );
  const ours = (
    <section key="ours" data-sec="우리 매장 쿠폰" className="mt-6">
      <SecHead title="우리 매장 쿠폰" note="경북대 앞" sample />
      <div className="-mx-4 mt-2 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {OURS.map((s) => (
          <button key={s.key} type="button" onClick={() => showSample(s)} className={`w-[150px] shrink-0 rounded-[16px] bg-white p-3 text-left ${focusRing}`} style={{ border: `1px solid ${LINE}` }}>
            <span className="inline-block rounded-[6px] px-1.5 py-[2px] text-[10px] font-bold text-white" style={{ background: ACCENT }}>우주라이크</span>
            <span className="mt-2 block text-[20px] font-extrabold leading-none tracking-tight" style={{ color: NAVY }}>{s.hero}</span>
            <span className="mt-1.5 block truncate text-[12px] font-bold" style={{ color: INK }}>{s.brand}</span>
            <span className="mt-0.5 block truncate text-[11px]" style={{ color: SUB }}>{s.line}</span>
            <span className="mt-2.5 block rounded-[9px] py-1.5 text-center text-[11.5px] font-bold text-white" style={{ background: ACCENT }}>사용하기</span>
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <div data-damoa-phone className="relative mx-auto h-[780px] w-[372px] overflow-hidden rounded-[46px] bg-[#F6F6FB] shadow-[0_24px_60px_-28px_rgba(5,0,114,0.45)]" style={{ border: `9px solid #17172B`, color: INK }}>
      {/* 상태 줄 */}
      <div className="flex h-9 items-end justify-between px-7 pb-1 text-[12.5px] font-bold" style={{ color: INK }}>
        <span className="tabular-nums">9:41</span>
        <span className="flex items-center gap-1" aria-hidden="true"><i className="block h-[9px] w-[15px] rounded-[2px]" style={{ background: INK }} /><i className="block h-[10px] w-[22px] rounded-[3px]" style={{ background: INK }} /></span>
      </div>

      {tab !== "damoa" ? (
        <div className="flex h-[calc(100%-36px)] flex-col items-center justify-center px-8 pb-24 text-center">
          <p className="text-[15px] font-extrabold" style={{ color: INK }}>{tab === "home" ? "홈(지도)" : "MY"}</p>
          <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: SUB }}>이 목업은 다모아 탭만 그렸습니다. {tab === "home" ? "홈은 지금 앱의 지도 화면 그대로입니다." : "MY 는 민찬 개편안(12/16)이 따로 있습니다."}</p>
          <button type="button" onClick={() => setTab("damoa")} className={`mt-4 rounded-[10px] px-4 py-2 text-[12.5px] font-bold text-white ${focusRing}`} style={{ background: ACCENT }}>다모아로 돌아가기</button>
        </div>
      ) : (
        <div ref={scroller} data-damoa-scroll className="h-[calc(100%-36px)] overflow-y-auto overscroll-contain pb-28 [scrollbar-width:none]">
          {page ? (
            <div className="px-4">
              <div className="sticky top-0 z-10 -mx-4 flex items-center gap-1 bg-[#F6F6FB]/95 px-2 py-2 backdrop-blur">
                <button type="button" aria-label="뒤로 가기" onClick={() => setPage(null)} className={`grid h-9 w-9 place-items-center rounded-full ${focusRing}`} style={{ color: INK }}><IconChevronLeft size={22} stroke={2.2} aria-hidden="true" /></button>
                <h3 className="text-[15.5px] font-extrabold" style={{ color: INK }}>{page.title}</h3>
                <span className="ml-1 text-[12px] font-bold tabular-nums" style={{ color: SUB }}>{page.rows.length}</span>
              </div>
              <div className="overflow-hidden rounded-[16px] bg-white" style={{ border: `1px solid ${LINE}` }}>{page.rows.map(row)}</div>
            </div>
          ) : (
            <div className="px-4">
              {/* 머리 — 정식 로고 + 학교 · 단과대 칩(민찬 Rev.2: 로그인 마지막 단계에서 고른 값) */}
              <div className="flex items-center justify-between pb-3 pt-2">
                <span className="flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/symbol.png" alt="" width={25} height={24} style={{ height: 24, width: "auto" }} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/wordmark-navy.png" alt="우주라이크" width={95} height={15} style={{ height: 15, width: "auto" }} />
                </span>
                <button type="button" onClick={() => say("학교 · 단과대는 로그인 때 고른 값(민찬 Rev.2)")} className={`flex items-center gap-0.5 rounded-full bg-white py-1.5 pl-3 pr-2 text-[12px] font-bold ${focusRing}`} style={{ border: `1px solid ${LINE}`, color: INK }}>
                  경북대 · 공과대학<IconChevronRight size={14} stroke={2.4} aria-hidden="true" className="rotate-90" />
                </button>
              </div>

              {/* 학사력 띠 · 미션 한 줄 — 민찬 안 C 의 틀. 값은 예시 */}
              <button type="button" onClick={() => say("남은 학사 일정 시트가 열려요(학사력은 허브에서 수집 예정)")} className={`flex w-full items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-left ${focusRing}`} style={{ background: LAV }}>
                <span className="rounded-[7px] bg-white px-1.5 py-[3px] text-[11px] font-extrabold tabular-nums" style={{ color: RED }}>D-3</span>
                <span className="min-w-0 flex-1"><b className="block truncate text-[12.5px]" style={{ color: INK }}>종강이 다가와요</b><span className="block truncate text-[11px]" style={{ color: SUB }}>방학에 쓰기 좋은 혜택부터 보여 드려요</span></span>
                <ExTag /><IconChevronRight size={15} stroke={2.2} aria-hidden="true" style={{ color: SUB }} />
              </button>
              <button type="button" onClick={() => say("미션 카드가 펼쳐져요(지금 앱의 환영 미션)")} className={`mt-2 flex w-full items-center gap-3 rounded-[14px] bg-white px-3.5 py-2.5 text-left ${focusRing}`} style={{ border: `1px solid ${LINE}` }}>
                <span className="text-[11.5px] font-extrabold" style={{ color: ACCENT }}>2개 남음</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold" style={{ color: INK }}>미션 깨고 쿠폰 받아가세요</span>
                <ExTag /><IconChevronRight size={15} stroke={2.2} aria-hidden="true" style={{ color: SUB }} />
              </button>

              {/* 맨 위 — 설문 「맨 위에 있으면 좋은 것」. 토글로 바뀐다 */}
              <section data-sec="top" className="mt-6">
                <SecHead title={TOP_LABEL[top]} note={top === "pick" ? "공과대학 · 실속형 기준" : top === "near" && near && near.size > 0 ? `${spotLabel} 기준` : undefined} />
                <div className="-mx-4 mt-2 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                  {topRows.map((it) => <BigCard key={it.id} it={it} look={look} onOpen={() => show(it)} near={top === "near" ? nearLine(near?.get(String(it.id))) : null} />)}
                  {topRows.length === 0 && <p className="py-6 text-[12px]" style={{ color: SUB }}>지금 이 기준에 맞는 혜택이 없어요.</p>}
                </div>
              </section>

              {group === "cat" && ours}

              {/* 카테고리 칩 — 설문 순서(음식 → 카페 → 편의점 → 패션 …) */}
              <div className="sticky top-0 z-10 -mx-4 mt-5 flex gap-1.5 overflow-x-auto bg-[#F6F6FB]/95 px-4 py-2 backdrop-blur [scrollbar-width:none]" role="group" aria-label="카테고리">
                <CatChip on={cat === "all"} onClick={() => setCat("all")}>전체</CatChip>
                {groups.map((g) => <CatChip key={g.cat} on={cat === g.cat} onClick={() => setCat(g.cat)}>{CAT_LABEL[g.cat]}</CatChip>)}
              </div>

              {cat !== "all" ? (
                <section data-sec={CAT_LABEL[cat]} className="mt-2">
                  <SecHead title={CAT_LABEL[cat]} note={`${catRows.length}건`} />
                  <div className="mt-2 overflow-hidden rounded-[16px] bg-white" style={{ border: `1px solid ${LINE}` }}>{catRows.map(row)}</div>
                </section>
              ) : group === "cat" ? (
                <>
                  {groups.map((g) => section(CAT_LABEL[g.cat], g.rows, pool.filter((i) => catOf(i) === g.cat)))}
                  {sampleSection("학생회 혜택", "그 학과 · 단과대 학생만", COUNCIL)}
                  {sampleSection("청년 지원", "오래 열려 있는 공공 혜택", YOUTH)}
                </>
              ) : (
                <>
                  {section("지금 쓰기 좋은 혜택", soon, soon, "마감 3일 안")}
                  {section("이번 주 새 혜택", fresh, fresh, "최근 7일")}
                  {sampleSection("학생회 혜택", "그 학과 · 단과대 학생만", COUNCIL)}
                  {ours}
                  {section("전국 혜택", strong, pool, "대학생 · 20대 브랜드")}
                  {sampleSection("청년 지원", "오래 열려 있는 공공 혜택", YOUTH)}
                </>
              )}
              <p className="mt-6 text-center text-[10.5px]" style={{ color: SUB }}>허브 {atShort(syncedAt) || "-"} 기준 · 원문은 각 혜택 「상세 보기」에서</p>
            </div>
          )}
        </div>
      )}

      {/* 하단 탭 — 알약형 3칸(민찬 Rev.2). 탭 이름은 민열님 12/18 제안 「다모아」 */}
      <nav aria-label="앱 탭" className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white p-1.5 shadow-[0_8px_28px_-10px_rgba(5,0,114,0.35)]" style={{ border: `1px solid ${LINE}` }}>
        {([["damoa", "다모아", IconLayoutGrid], ["home", "홈", IconHome], ["my", "MY", IconUser]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); setPage(null); setOpen(null); }} className={`flex w-[76px] flex-col items-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-bold ${focusRing}`} style={tab === k ? { background: LAV, color: NAVY } : { color: "#A3A6B8" }}>
            <Icon size={19} stroke={2} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      {/* 상세 시트 */}
      {open && (
        <div className="absolute inset-0 z-30 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="혜택 상세">
          <button type="button" aria-label="닫기" onClick={() => setOpen(null)} className="absolute inset-0 bg-[#0B0B2B]/40" />
          <div data-damoa-sheet className="relative max-h-[88%] overflow-y-auto rounded-t-[26px] bg-white px-5 pb-6 pt-2 [scrollbar-width:none] motion-safe:animate-[damoaUp_.22s_ease-out]">
            <div className="mx-auto mb-1 h-1 w-9 rounded-full" style={{ background: "#D9DAE6" }} />
            <div className="flex items-center justify-between">
              <button type="button" aria-label="뒤로 가기" onClick={() => setOpen(null)} className={`-ml-2 grid h-9 w-9 place-items-center rounded-full ${focusRing}`} style={{ color: INK }}><IconChevronLeft size={22} stroke={2.2} aria-hidden="true" /></button>
              <span className="flex items-center">
                <button type="button" aria-label="저장" aria-pressed={saved.has(keyOf(open))} onClick={() => toggleSave(keyOf(open))} className={`grid h-9 w-9 place-items-center rounded-full ${focusRing}`} style={{ color: saved.has(keyOf(open)) ? RED : INK }}>
                  {saved.has(keyOf(open)) ? <IconHeartFilled size={20} aria-hidden="true" /> : <IconHeart size={20} stroke={2} aria-hidden="true" />}
                </button>
                <button type="button" aria-label="공유" onClick={() => say("링크를 복사했어요 · 친구에게 보내 보세요")} className={`-mr-2 grid h-9 w-9 place-items-center rounded-full ${focusRing}`} style={{ color: INK }}><IconShare2 size={20} stroke={2} aria-hidden="true" /></button>
              </span>
            </div>
            {open.t === "item"
              ? <ItemSheet it={open.it} look={look} detail={detail} onDetail={() => setDetail((v) => !v)} got={got.has(keyOf(open))} saved={saved.has(keyOf(open))}
                  onGet={() => { setGot((cur) => new Set(cur).add(keyOf(open))); say("쿠폰함에 담았어요"); }} onSave={() => toggleSave(keyOf(open))} onShare={() => say("링크를 복사했어요 · 친구에게 보내 보세요")} />
              : <SampleSheet s={open.s} onUse={() => say(open.s.kind === "ours" ? "직원에게 보여 주는 화면으로 넘어가요(지금 앱과 같음)" : "원문 글이 열려요")} />}
          </div>
        </div>
      )}

      {toast && <div role="status" className="pointer-events-none absolute bottom-[92px] left-1/2 z-40 w-max max-w-[300px] -translate-x-1/2 rounded-full px-4 py-2 text-center text-[12px] font-bold text-white shadow-lg" style={{ background: "#17172B" }}>{toast}</div>}
      <style>{`@keyframes damoaUp{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

function ExTag() {
  return <span className="shrink-0 rounded-[5px] px-1 py-[1px] text-[9.5px] font-bold" style={{ background: "#F0F0F5", color: "#8A8DA3" }}>예시</span>;
}

function SecHead({ title, note, more, onMore, sample }: { title: string; note?: string; more?: string; onMore?: () => void; sample?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <h3 className="text-[15.5px] font-extrabold tracking-[-0.01em]" style={{ color: INK }}>{title}</h3>
      {note && <span className="min-w-0 truncate text-[11px]" style={{ color: SUB }}>{note}</span>}
      {sample && <ExTag />}
      {more && <button type="button" onClick={onMore} className={`ml-auto flex shrink-0 items-center text-[11.5px] font-bold ${focusRing}`} style={{ color: SUB }}>{more}<IconChevronRight size={13} stroke={2.4} aria-hidden="true" /></button>}
    </div>
  );
}

function CatChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold transition-colors ${focusRing}`} style={on ? { background: NAVY, color: "#fff" } : { background: "#fff", color: SUB, border: `1px solid ${LINE}` }}>{children}</button>;
}

function Tile({ name, size = 40 }: { name: string; size?: number }) {
  const t = tileOf(name);
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-[12px] font-extrabold" style={{ width: size, height: size, background: t.bg, color: t.ink, fontSize: t.initial.length > 1 ? size * 0.3 : size * 0.4 }}>{t.initial}</span>;
}

function Badges({ it, look }: { it: DamoaItem; look: Look }) {
  const urg = urgText(it, look.urg);
  return (
    <>
      {urg && <span className="rounded-[6px] px-1.5 py-[2px] text-[10px] font-extrabold" style={{ background: "#FFECEC", color: RED }}>{urg}</span>}
      {it.student && <span className="rounded-[6px] px-1.5 py-[2px] text-[10px] font-extrabold" style={{ background: "#EEF4FF", color: "#4F46E5" }}>{stuText(look.stu)}</span>}
      {isPopup(it) && <span className="rounded-[6px] px-1.5 py-[2px] text-[10px] font-extrabold" style={{ background: "#F1ECFF", color: "#6B35B0" }}>팝업</span>}
    </>
  );
}

/** 맨 위 가로 카드 — 할인 폭이 가장 큰 글자(설문 혜택 강조 23 : 6) */
function BigCard({ it, look, onOpen, near }: { it: DamoaItem; look: Look; onOpen: () => void; near?: string | null }) {
  const price = look.price === "pair" ? priceOf(it) : null;
  return (
    <button type="button" data-damoa-card onClick={onOpen} className={`flex w-[168px] shrink-0 flex-col rounded-[18px] bg-white p-3.5 text-left ${focusRing}`} style={{ border: `1px solid ${LINE}` }}>
      <span className="flex items-center gap-2"><Tile name={brandName(it)} size={30} /><span className="min-w-0 truncate text-[12px] font-bold" style={{ color: SUB }}>{brandName(it)}</span></span>
      <span className="mt-3 block text-[30px] font-extrabold leading-none tracking-[-0.03em]" style={{ color: NAVY }}>{heroOf(it)}</span>
      {price && <span className="mt-1.5 block text-[11px] tabular-nums" style={{ color: SUB }}><s>{wonText(price.from)}</s> <b style={{ color: INK }}>{wonText(price.to)}</b></span>}
      <span className="mt-1.5 line-clamp-2 min-h-[32px] text-[12px] font-semibold leading-[1.35]" style={{ color: INK }}>{shortLine(it, 30)}</span>
      <span className="mt-2 flex min-h-[18px] flex-wrap items-center gap-1"><Badges it={it} look={look} /><span className="text-[10.5px]" style={{ color: SUB }}>{untilText(it)}</span></span>
      {near && <span data-damoa-near className="mt-1.5 block truncate text-[11px] font-bold tabular-nums" style={{ color: ACCENT }}>{near}</span>}
    </button>
  );
}

/** 목록 한 줄 — 브랜드 · 짧은 한 줄 · 오른쪽에 큰 혜택 */
function Row({ it, look, saved, onOpen }: { it: DamoaItem; look: Look; saved: boolean; onOpen: () => void }) {
  return (
    <button type="button" data-damoa-card onClick={onOpen} className={`flex w-full items-center gap-3 px-3.5 py-3 text-left ${focusRing}`} style={{ borderTop: `1px solid ${LINE}`, marginTop: -1 }}>
      <Tile name={brandName(it)} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5"><b className="truncate text-[12.5px]" style={{ color: INK }}>{brandName(it)}</b>{saved && <IconHeartFilled size={11} aria-label="저장함" style={{ color: RED }} />}</span>
        <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: SUB }}>{shortLine(it)}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1"><Badges it={it} look={look} /><span className="text-[10.5px]" style={{ color: "#9A9DB0" }}>{untilText(it)}</span></span>
      </span>
      <span className="shrink-0 text-[19px] font-extrabold tracking-[-0.02em]" style={{ color: NAVY }}>{heroOf(it)}</span>
    </button>
  );
}

function SampleRow({ s, onOpen }: { s: Sample; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`flex w-full items-center gap-3 px-3.5 py-3 text-left ${focusRing}`} style={{ borderTop: `1px solid ${LINE}`, marginTop: -1 }}>
      <Tile name={s.brand} />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[12.5px]" style={{ color: INK }}>{s.brand}</b>
        <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: SUB }}>{s.line}</span>
        <span className="mt-1 inline-block rounded-[6px] px-1.5 py-[2px] text-[10px] font-extrabold" style={s.kind === "council" ? { background: "#FFF1E3", color: "#B4591F" } : { background: "#EEF4FF", color: "#4F46E5" }}>{s.tag}</span>
      </span>
      <span className="shrink-0 text-[17px] font-extrabold tracking-[-0.02em]" style={{ color: NAVY }}>{s.hero}</span>
    </button>
  );
}

function Cond({ text }: { text: string }) {
  return (
    <div className="mt-4 flex items-start gap-2.5 rounded-[14px] px-3.5 py-3" style={{ background: LAV }}>
      <span className="mt-[1px] shrink-0 rounded-[6px] bg-white px-1.5 py-[2px] text-[10.5px] font-extrabold" style={{ color: NAVY }}>조건</span>
      <span data-damoa-cond className="text-[13px] font-bold leading-[1.45]" style={{ color: INK }}>{text}</span>
    </div>
  );
}

function ItemSheet({ it, look, detail, onDetail, got, saved, onGet, onSave, onShare }: {
  it: DamoaItem; look: Look; detail: boolean; onDetail: () => void; got: boolean; saved: boolean; onGet: () => void; onSave: () => void; onShare: () => void;
}) {
  const price = priceOf(it);
  const popup = isPopup(it);
  const link = it.link_best ?? it.coupon_url ?? it.detail_url ?? it.source_url;
  return (
    <div>
      <div className="mt-1 flex items-center gap-2.5"><Tile name={brandName(it)} size={36} /><b className="text-[13.5px]" style={{ color: INK }}>{brandName(it)}</b><span className="flex items-center gap-1"><Badges it={it} look={look} /></span></div>
      <p className="mt-3 text-[40px] font-extrabold leading-none tracking-[-0.03em]" style={{ color: NAVY }}>{heroOf(it)}</p>
      {look.price === "pair" && price && (
        <p data-damoa-price className="mt-2 flex items-center gap-2 text-[14px] tabular-nums">
          <s style={{ color: "#9A9DB0" }}>{wonText(price.from)}</s><span aria-hidden="true" style={{ color: "#9A9DB0" }}>→</span><b style={{ color: INK }}>{wonText(price.to)}</b>
        </p>
      )}
      <p className="mt-2 text-[15px] font-bold leading-[1.4]" style={{ color: INK }}>{it.one}</p>
      <Cond text={condLine(it)} />
      <p className="mt-2.5 text-[12px]" style={{ color: SUB }}>기간 <b style={{ color: INK }}>{untilText(it)}</b></p>

      {popup ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" data-damoa-primary onClick={onSave} className={`rounded-[14px] py-3.5 text-[14px] font-extrabold text-white ${focusRing}`} style={{ background: ACCENT }}>{saved ? "저장함" : "저장해 두기"}</button>
          <button type="button" onClick={onShare} className={`rounded-[14px] py-3.5 text-[14px] font-extrabold ${focusRing}`} style={{ background: LAV, color: NAVY }}>친구에게 공유</button>
        </div>
      ) : (
        <button type="button" data-damoa-primary onClick={onGet} disabled={got} className={`mt-4 w-full rounded-[14px] py-3.5 text-[14.5px] font-extrabold text-white ${focusRing}`} style={{ background: got ? "#A9ABD6" : ACCENT }}>{got ? "쿠폰함에 담았어요" : "쿠폰 바로 받기"}</button>
      )}
      <button type="button" data-damoa-detail aria-expanded={detail} onClick={onDetail} className={`mt-2 w-full rounded-[14px] py-3 text-[13px] font-bold ${focusRing}`} style={{ border: `1px solid ${LINE}`, color: INK }}>{detail ? "상세 접기" : "상세 보기"}</button>

      {detail && (
        <dl className="mt-3 space-y-2.5 rounded-[14px] px-3.5 py-3 text-[12px] leading-[1.55]" style={{ background: "#F7F7FB", color: INK }}>
          {([["혜택", it.benefit], ["대상", it.audience_label ?? it.audience], ["받는 법", it.how_to], ["확인", it.verify_method]] as [string, string | null | undefined][]).filter(([, v]) => (v ?? "").trim()).map(([k, v]) => (
            <div key={k} className="flex gap-2.5"><dt className="w-10 shrink-0 font-bold" style={{ color: SUB }}>{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>
          ))}
          {link && <a href={link} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-0.5 font-bold ${focusRing}`} style={{ color: ACCENT }}>원문 열기<IconArrowUpRight size={13} stroke={2.2} aria-hidden="true" /></a>}
        </dl>
      )}
    </div>
  );
}

function SampleSheet({ s, onUse }: { s: Sample; onUse: () => void }) {
  return (
    <div>
      <div className="mt-1 flex items-center gap-2.5"><Tile name={s.brand} size={36} /><b className="text-[13.5px]" style={{ color: INK }}>{s.brand}</b><ExTag /></div>
      <p className="mt-3 text-[40px] font-extrabold leading-none tracking-[-0.03em]" style={{ color: NAVY }}>{s.hero}</p>
      <p className="mt-2 text-[15px] font-bold leading-[1.4]" style={{ color: INK }}>{s.line}</p>
      <Cond text={s.cond} />
      <p className="mt-2.5 text-[12px]" style={{ color: SUB }}>기간 <b style={{ color: INK }}>{s.until}</b> · 대상 <b style={{ color: INK }}>{s.tag}</b></p>
      <button type="button" data-damoa-primary onClick={onUse} className={`mt-4 w-full rounded-[14px] py-3.5 text-[14.5px] font-extrabold text-white ${focusRing}`} style={{ background: ACCENT }}>{s.kind === "ours" ? "사용하기" : "출처 글 보기"}</button>
      <p className="mt-3 text-[11px] leading-relaxed" style={{ color: SUB }}>가상 예시입니다. 실제 화면에서는 {s.kind === "ours" ? "우리 제휴 매장 쿠폰" : s.kind === "council" ? "허브가 모은 학생회 제휴" : "허브의 공공 혜택"}이 들어갑니다.</p>
    </div>
  );
}

/* ───────────────────────── 바꿔 보기 ───────────────────────── */

function Seg<T extends string>({ label, value, onChange, opts }: { label: string; value: T; onChange: (v: T) => void; opts: [T, string, string?][] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="w-[68px] shrink-0 text-[12px] font-bold text-gray-500">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {opts.map(([v, text, n]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors ${focusRing} ${value === v ? "bg-navy text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0]" : "bg-gray-100 text-gray-600 hover:text-gray-900"}`}>
            {text}{n && <b className={`tabular-nums font-extrabold ${value === v ? "text-white/70" : "text-gray-400"}`}>{n}</b>}
          </button>
        ))}
      </div>
    </div>
  );
}

function Switches({ top, onTop, group, onGroup, look, onLook, spot, onSpot, nearState }: { top: TopMode; onTop: (v: TopMode) => void; group: Group; onGroup: (v: Group) => void; look: Look; onLook: (v: Look) => void; spot: SpotKey; onSpot: (v: SpotKey) => void; nearState: string }) {
  return (
    <section aria-label="바꿔 보기" className={`${surface} px-5 py-4`}>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h3 className="text-[14px] font-extrabold text-gray-900">바꿔 보기</h3>
        <p className="text-[12px] text-gray-500">설문에서 갈렸거나 아직 안 정한 것 — 눌러서 휴대폰 화면을 비교합니다. 숫자는 지인 설문 v4.1(12/20, 29명)에서 고른 사람 수.</p>
      </div>
      <div className="mt-3.5 space-y-2.5">
        <Seg label="맨 위" value={top} onChange={onTop} opts={(["pick", "near", "hot", "soon"] as TopMode[]).map((k) => [k, TOP_LABEL[k], String(TOP_VOTES[k])])} />
        {top === "near" && <Seg label="견본 자리" value={spot} onChange={onSpot} opts={SPOTS.map((s) => [s.key, s.label])} />}
        <Seg label="목록 묶음" value={group} onChange={onGroup} opts={[["cat", "카테고리별", "22"], ["mc", "민찬 안 C 순서"]]} />
        <Seg label="학생 배지" value={look.stu} onChange={(stu) => onLook({ ...look, stu })} opts={(["school", "student", "id"] as StuMode[]).map((k) => [k, stuText(k), String(STU_VOTES[k])])} />
        <Seg label="마감 배지" value={look.urg} onChange={(urg) => onLook({ ...look, urg })} opts={(["today", "dday", "soon", "first"] as UrgMode[]).map((k) => [k, URG_LABEL[k], String(URG_VOTES[k])])} />
        <Seg label="가격 표기" value={look.price} onChange={(price) => onLook({ ...look, price })} opts={[["pair", "원래가 → 할인가", "22"], ["pct", "퍼센트만", "7"]]} />
      </div>
      <p className="mt-3 text-[11.5px] leading-relaxed text-gray-500">
        지금 맨 위 줄: {TOP_HOW[top]}.{nearState ? ` ${nearState}.` : ""} {group === "mc" ? "안 C 는 띠 → 미션 → 지금 → 이번 주 → 학생회 → 우리 매장 → 전국 → 청년 순서(12/13)." : "카테고리별은 음식 → 카페 → 편의점 → 패션 순서, 그 뒤는 임시."}
      </p>
    </section>
  );
}

/* ───────────────────────── 설계 근거 · 확인할 것 ───────────────────────── */

type Load = { s: "loading" } | { s: "error"; detail: string } | { s: "ok"; doc: DamoaDoc };

function Notes() {
  const [load, setLoad] = useState<Load>({ s: "loading" });
  const [filter, setFilter] = useState<"open" | "decided" | "all">("open");
  const read = useCallback(async () => {
    setLoad({ s: "loading" });
    try {
      const r = await fetch("/api/hub/damoa", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !Array.isArray(d.notes)) { setLoad({ s: "error", detail: d?.detail ?? `서버가 ${r.status} 응답을 냈습니다.` }); return; }
      setLoad({ s: "ok", doc: d as DamoaDoc });
    } catch (e) {
      setLoad({ s: "error", detail: (e as Error).message });
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  if (load.s === "loading") return <div className={`${surface} h-40 animate-pulse motion-reduce:animate-none`} aria-busy="true" />;
  if (load.s === "error") {
    return (
      <div role="alert" className="rounded-[14px] border border-dashed border-black/[0.1] bg-white px-5 py-8 text-center">
        <p className="text-[13.5px] font-bold text-gray-900">메모를 읽지 못했습니다</p>
        <p className="mx-auto mt-1 max-w-[420px] text-[12px] leading-relaxed text-gray-500">{load.detail}</p>
        <button type="button" onClick={() => void read()} className={`mt-3 h-8 rounded-[9px] bg-navy px-3.5 text-[12px] font-bold text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0] ${focusRing}`}>다시 읽기</button>
      </div>
    );
  }
  const { doc } = load;
  const basis = sortNotes(doc.notes, "basis");
  const todo = [...sortNotes(doc.notes, "check"), ...sortNotes(doc.notes, "think")];
  const shown = todo.filter((n) => filter === "all" || n.status === filter).sort((a, b) => Number(a.status === "decided") - Number(b.status === "decided"));
  const nOpen = openCount(doc.notes), nDone = todo.length - nOpen;

  return (
    <>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <section aria-label="설계 근거" className={`${surface} px-5 py-4`}>
          <div className="flex items-baseline gap-2">
            <h3 className="text-[14px] font-extrabold text-gray-900">설계 근거</h3>
            <span className="text-[12px] tabular-nums text-gray-500">{basis.length}</span>
          </div>
          <p className="mt-0.5 text-[12px] text-gray-500">목업의 각 결정이 어디서 왔는지 — 설문 수치 · 민찬 자료 · 민열님 결정.</p>
          {basis.length === 0 ? <EmptyNotes /> : <ul className="mt-3 divide-y divide-black/[0.06]">{basis.map((n) => <NoteRow key={n.id} n={n} />)}</ul>}
        </section>

        <section aria-label="확인할 것 · 고민할 것" className={`${surface} px-5 py-4`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            <h3 className="text-[14px] font-extrabold text-gray-900">확인할 것 · 고민할 것</h3>
            <div role="group" aria-label="상태" className="ml-auto inline-flex rounded-[10px] bg-gray-100 p-[3px]">
              {([["open", `열림 ${nOpen}`], ["decided", `결정됨 ${nDone}`], ["all", "전체"]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                  className={`rounded-[7px] px-2.5 py-1 text-[12px] font-semibold tabular-nums transition-colors ${focusRing} ${filter === k ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>{label}</button>
              ))}
            </div>
          </div>
          <p className="mt-0.5 text-[12px] text-gray-500">설문에서 갈린 것, 민찬 자료 · 슬랙에서 아직 안 정한 것, 1월 앱에서 실제 클릭으로 볼 것.</p>
          {shown.length === 0 ? <EmptyNotes text={todo.length ? "이 상태인 메모가 없습니다." : undefined} /> : <ul className="mt-3 divide-y divide-black/[0.06]">{shown.map((n) => <NoteRow key={n.id} n={n} todo />)}</ul>}
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11.5px] leading-relaxed text-gray-500">
        <span>메모 {doc.notes.length}개{doc.updated_at ? ` · ${atShort(doc.updated_at)} 갱신` : ""} · 매일 08:30 슬랙(#development · #sat-astro · #sat-hub)을 읽어 새 고민을 더하고 결정된 것을 닫습니다. 직접 넣기는 허브 정본에서 <code className="rounded bg-gray-100 px-1 py-[1px] text-[11px] text-gray-700">hub.py damoa notes add</code>.</span>
        <button type="button" onClick={() => void read()} className={`inline-flex items-center gap-1 font-semibold text-gray-600 hover:text-gray-900 ${focusRing}`}><IconRefresh size={13} stroke={2} aria-hidden="true" />다시 읽기</button>
      </div>
    </>
  );
}

function EmptyNotes({ text }: { text?: string }) {
  return <p className="mt-3 rounded-[10px] border border-dashed border-black/[0.1] px-4 py-6 text-center text-[12px] text-gray-500">{text ?? "아직 올라온 메모가 없습니다. 허브 정본에서 hub.py damoa notes seed 를 돌리면 채워집니다."}</p>;
}

function NoteRow({ n, todo }: { n: DamoaNote; todo?: boolean }) {
  const decided = n.status === "decided";
  return (
    <li data-note={n.id} className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-1.5">
        {todo && <span className={`rounded-[6px] px-1.5 py-[2px] text-[11px] font-bold ${decided ? "bg-gray-100 text-gray-500" : "bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200"}`}>{decided ? "결정됨" : "열림"}</span>}
        {todo && <span className="rounded-[6px] bg-transparent px-1.5 py-[2px] text-[11px] font-bold text-gray-500 ring-1 ring-inset ring-gray-200">{n.sec === "think" ? "고민" : "확인"}</span>}
        {n.where && <span className="rounded-[6px] bg-navy/[0.07] px-1.5 py-[2px] text-[11px] font-bold text-navy [:root[data-theme=dark]_&]:bg-white/10 [:root[data-theme=dark]_&]:text-gray-200">{n.where}</span>}
        {n.by === "auto" && <span className="rounded-[6px] bg-transparent px-1.5 py-[2px] text-[11px] font-bold text-gray-500 ring-1 ring-inset ring-gray-200">자동</span>}
      </div>
      <p className={`mt-1.5 text-[13px] font-bold leading-snug ${decided ? "text-gray-500" : "text-gray-900"}`}>{n.title}</p>
      {n.body && <p className="mt-1 text-[12.5px] leading-[1.6] text-gray-600">{n.body}</p>}
      {decided && n.decision && (
        <p className="mt-1.5 rounded-[8px] bg-gray-100 px-2.5 py-1.5 text-[12.5px] leading-[1.55] text-gray-800">
          <b className="mr-1">결정</b>
          {splitUrls(n.decision).map((p, k) => (p.url ? <a key={k} href={p.text} target="_blank" rel="noreferrer" className={`font-semibold text-navy underline underline-offset-2 [:root[data-theme=dark]_&]:text-[#A9ABFF] ${focusRing}`}>링크</a> : <span key={k}>{p.text}</span>))}
        </p>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-gray-500">
        {n.url ? <a href={n.url} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-0.5 underline-offset-2 hover:text-gray-800 hover:underline ${focusRing}`}>{n.source || "출처"}<IconArrowUpRight size={12} stroke={2} aria-hidden="true" /></a> : <span>{n.source}</span>}
        {n.updated && <span className="tabular-nums">· {dayShort(n.updated)} 갱신</span>}
      </p>
    </li>
  );
}
