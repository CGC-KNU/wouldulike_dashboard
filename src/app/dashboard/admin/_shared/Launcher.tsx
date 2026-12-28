"use client";

import { useEffect, useMemo, useState } from "react";
import { growth } from "@/lib/polaris";
import { buildBlockers } from "@/lib/draft/blockers";
import type { Lead, StoreMetric, StoreRow, TaxInvoice } from "@/lib/draft/types";
import { focusRing, periodLocal, todayLocal } from "./ui";
import { fetchJson } from "./fetchJson";
import type { SatelliteStatus } from "./useSatelliteStatus";
import { usePolaris } from "./usePolaris";
import { greetingFor, addressee } from "./greeting";
import Satty from "./Satty";
import HomeStores from "./HomeStores";
import HomeTodo from "./HomeTodo";
import { useLast } from "./useLast";
import RoadmapBoard from "./RoadmapBoard";
import HomeRoad from "../roadmap/HomeRoad";
import HomeGoals from "./HomeGoals";

/**
 * 세틀라이트 메인 (1121 민열님 개편).
 *
 *   1. Orbit · Atlas · Polaris 는 메인에서 뺀다.
 *   2. **현황이 맨 처음** — Probe 핵심 숫자 · 파트너 매장(막힌 일을 버튼 하나로) · 마케팅(인스타 매거진 성장 · 최근 동향)
 *   3. 앱으로 가는 길은 여기 두지 않는다(1218 「바로 가기」 삭제) — 넓으면 왼쪽 레일(AppRail), 폰이면 아래 바(AppBar).
 *
 * 숫자 계산은 원래 있던 것을 그대로 쓴다 — Probe · 매장은 usePolaris(lib/polaris growth), 막힌 일은 Astro 영업 홈과 같은 buildBlockers.
 * 못 읽은 칸은 0 이 아니라 「—」. 마케팅 요약은 백엔드 refs/summary(우리 팔로워 기록 · F&B 유행) + overview/performance(게시물 조회 흐름).
 */

interface MarketingSummary {
  followers: number | null; media_count: number | null; since: string | null;
  growth_7d: number | null; growth_28d: number | null; spark: number[];
  trends: { name: string; use: string; refs: { handle: string; permalink: string }[] }[]; trend_src: "ai" | "tags"; trends_at: string | null;
  hot: { handle: string; name: string; followers: number | null; eng_rate: number | null }[];
  /** 우리 최근 게시물 — 오래된 것부터. views 는 7일차(basis D7) 아니면 지금까지 누적. vs_median 은 D7 끼리만 */
  posts?: RecentOwnPost[];
}
interface RecentOwnPost { posted_at: string; format: string; topic: string; permalink: string; views: number | null; saved: number | null; likes: number | null; basis: string; age_days: number; vs_median: number | null }
interface Momentum { available: boolean; delta_pct?: number; direction?: "up" | "down" | "flat"; format?: string; recent_median?: number; n?: number; min_n?: number }

const nf = new Intl.NumberFormat("ko-KR");
const won = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000) / 10}만` : nf.format(n));
const pctTxt = (p: number | null | undefined) => (p === null || p === undefined ? null : `${p > 0 ? "+" : ""}${p}%`);
const tile = "sat-glass rounded-[16px]";

export default function Launcher({ userName, username = "", userTitle, status, onGo }: { userName: string; username?: string; userTitle?: string | null; status?: SatelliteStatus | null; onGo?: (target: string) => void }) {
  const go = (t: string) => onGo?.(t);
  // 서버(UTC)에서 만들면 밤에 "좋은 아침" — 브라우저 시계로 붙은 뒤 한 번 정한다 (0919)
  const [greet, setGreet] = useState<string | null>(null);
  useEffect(() => { setGreet(greetingFor()); }, []);
  const who = addressee(username, userName);

  /* ── Probe · 매장 숫자 — Polaris 가 하던 계산 그대로 ── */
  const pol = usePolaris(true);
  const wk = useMemo(() => Object.fromEntries(growth(pol.input, "week").map((g) => [g.key, g])), [pol.input]);

  /* ── 파트너 매장 막힌 일 — 영업 홈 「지금 막힌 것」과 같은 계산. fetchJson 이라 위 훅과 같은 주소는 한 번만 부른다 ── */
  const [astro, setAstro] = useState<{ stores: StoreRow[] | null; leads: Lead[] | null; invoices: TaxInvoice[] | null; period: string; ok: boolean } | null>(null);
  const [astroTick, setAstroTick] = useState(0);   // 팝업에서 매장 정보를 고치면 다시 읽는다
  useEffect(() => {
    let alive = true;
    const fresh = astroTick > 0;
    const period = periodLocal();
    Promise.all([fetchJson<{ stores: StoreRow[]; draft?: boolean; restaurants_source?: string }>("/api/astro/stores", { fresh }), fetchJson<{ leads: Lead[] }>("/api/astro/leads"), fetchJson<{ invoices: TaxInvoice[]; draft?: boolean }>(`/api/astro/invoices?period=${period}`, { fresh })])
      // 못 읽은 것은 null 로 둔다. 다시 읽다 실패하면 먼저 읽어 둔 것을 지우지 않는다
      .then(([s, l, i]) => {
        if (!alive) return;
        // 할 일은 **이번에 다 읽었을 때만** 센다 — 옛 목록이나 임시 저장소 값으로 세면 이미 끝낸 매장을 다시 누르게 된다
        const ok = Boolean(s && i) && (s!.restaurants_source === "preview-snapshot" || (s!.restaurants_source === "backend" && !s!.draft && !i!.draft));
        setAstro((old) => ({ stores: s?.stores ?? old?.stores ?? null, leads: l?.leads ?? old?.leads ?? null, invoices: i?.invoices ?? old?.invoices ?? null, period, ok }));
      });
    return () => { alive = false; };
  }, [astroTick]);
  /** 매장이나 청구를 못 읽으면 null — 청구를 모른 채 세면 유료 매장이 전부 「청구 안 됨」으로 뜨고, 이제 그걸 한 번에 누를 수 있다 */
  const blockers = useMemo(() => (astro?.ok && astro.stores && astro.invoices ? buildBlockers(astro.stores, astro.leads ?? [], astro.invoices, astro.period, todayLocal()) : null), [astro]);
  const urgent = (blockers ?? []).filter((b) => b.rank <= 1).length;
  const todoN = blockers?.filter((b) => b.kind !== "lead").length;
  /** 이번 달 입금 — 위 목록과 같은 청구에서 센다. 한 번에 처리하면 이 숫자도 같이 움직인다 */
  const paidNow = astro?.invoices?.filter((i) => !["CANCELED", "REJECTED"].includes(i.status) && i.paid_at).reduce((a, i) => a + (i.total ?? 0), 0);
  /** 실사용자(누적 가입자) — Probe 앱 지표의 signups_total. usePolaris 와 같은 주소라 한 번만 부른다 */
  const [appUsers, setAppUsers] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    fetchJson<{ groups?: { metrics: { key: string; value: number | null }[] }[] }>("/api/probe/app", { timeout: 45000 }).then((d) => {
      const v = d?.groups?.flatMap((g) => g.metrics).find((m) => m.key === "signups_total")?.value;
      setAppUsers(typeof v === "number" ? v : null);
    });
  }, []);
  /** 매장별 이번 달 쿠폰 · 스탬프 — Probe 매장 지표와 같은 응답(usePolaris 와 같은 주소라 한 번만 부른다). null = 못 읽음 */
  const [metrics, setMetrics] = useState<StoreMetric[] | null | undefined>(undefined);
  useEffect(() => { fetchJson<{ stores: StoreMetric[] }>("/api/probe/overview").then((d) => setMetrics(d ? d.stores : null)); }, []);

  /* ── 마케팅 ── */
  const [mkt, setMkt] = useState<MarketingSummary | null | undefined>(undefined);
  const [mom, setMom] = useState<Momentum | null | undefined>(undefined);
  useEffect(() => {
    fetchJson<MarketingSummary>("/api/satellite/refs/summary").then(setMkt);
    fetchJson<{ momentum_by_format?: Momentum[] }>("/api/satellite/overview/performance").then((d) =>
      setMom(d ? (d.momentum_by_format ?? []).find((m) => m.format === "carousel") ?? null : null));
  }, []);

  /* ── 지난 값 먼저(1224) — 새 값이 오기 전에는 지난번에 본 숫자를 옅게 보여 준다. 규칙은 lib/lastValue ── */
  const last = useLast(username, "pulse", {
    wau: pol.input.app.wau, wauPct: wk.wau?.pct ?? undefined, coupon: pol.input.coupon.rate, ret: pol.input.app.retentionW1, open: pol.input.app.openToStore,
    reach: pol.input.reach.last7, reachPct: wk.reach?.pct ?? undefined, meetings: status?.leads?.meetings,
  });
  const lastPaid = useLast(username, "paid", { paid: paidNow }, { monthly: true });
  const lastMkt = useLast<{ mkt?: MarketingSummary; mom?: Momentum }>(username, "mkt", { mkt: mkt ?? undefined, mom: mom ?? undefined });
  const v = last.value, mk = lastMkt.value.mkt, mo = lastMkt.value.mom;
  const dim = (k: keyof typeof v) => (last.stale.has(k) ? "opacity-55" : "");

  return (
    <div className="max-w-6xl mx-auto px-5 pt-6 md:pt-8 pb-28 md:pb-16">
      <header className="mb-6 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-[13px] font-semibold text-navy tracking-wide inline-flex items-center gap-1.5">
            <img src="/satellite/satellite_app.svg" alt="" width={18} height={18} className="w-[18px] h-[18px] rounded-[5px]" aria-hidden="true" />
            Satellite
          </p>
          <h1 className="text-[28px] md:text-[32px] font-bold text-gray-900 tracking-[-0.02em] leading-[1.15] mt-1 text-balance break-keep">
            {greet ?? "안녕하세요"}, <span className="bg-[linear-gradient(90deg,#050072,#6366E0)] bg-clip-text text-transparent">{who.name}</span>{who.suffix}.
            {userTitle && <span className="ml-2 align-middle text-[14px] font-bold text-gray-500 tracking-[-0.01em]">{userTitle}</span>}
          </h1>
        </div>
        <p className="hidden sm:block text-[12.5px] text-gray-500">어디서든 <kbd className="px-1.5 py-0.5 rounded-md bg-black/[0.06] text-[11px] font-semibold text-gray-700">⌘K</kbd> 로 매장 · 화면 찾기</p>
      </header>

      {/* ① Probe 핵심 숫자 */}
      {/* ① 현황 — 목표 대비(1121 2차). 목표 표는 「목표 보기」 팝업 */}
      <section aria-label="현황">
        <HomeGoals user={username} stores={astro ? astro.stores : undefined} metrics={metrics} users={appUsers} onGo={go} />
        {/* 앱 지표는 목표 칸 밑에 한 줄로 — 목표 표에는 없지만 매주 보는 숫자 */}
        <p className="mt-2 text-[12px] text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
          <span>WAU <b className={`text-gray-800 tabular-nums ${dim("wau")}`}>{v.wau ?? "—"}</b>{pctTxt(v.wauPct) && <span className="ml-1 tabular-nums">{pctTxt(v.wauPct)}</span>}</span>
          <span>쿠폰 전환율 <b className={`text-gray-800 tabular-nums ${dim("coupon")}`}>{v.coupon ?? "—"}%</b></span>
          <span>첫 주 재방문 <b className={`text-gray-800 tabular-nums ${dim("ret")}`}>{v.ret ?? "—"}%</b></span>
          <span>앱 → 매장 <b className={`text-gray-800 tabular-nums ${dim("open")}`}>{v.open ?? "—"}%</b></span>
          <span>이번 달 입금 <b className={`text-gray-800 tabular-nums ${lastPaid.stale.has("paid") ? "opacity-55" : ""}`}>{lastPaid.value.paid === undefined ? "—" : `${won(lastPaid.value.paid)}원`}</b></span>
        </p>
      </section>

      {/* ② 오늘 할 일 — 종류로 묶어 한 번에 (1224) */}
      <HomeTodo blockers={blockers} period={astro?.period ?? null} failed={astro !== null && !blockers} user={username} actor={userName || username} onChanged={() => setAstroTick((n) => n + 1)} onGo={go} />

      {/* 팀 로드맵 짧은 판(1228) — 방향 한 줄과 준비하는 것 */}
      <HomeRoad onGo={go} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* ② 파트너 매장 — 상권 탭 · 매장별 쿠폰 · 스탬프 · 할 일 (1121 2차) */}
        <section aria-labelledby="h-stores" className={`${tile} p-4 min-w-0`}>
          <SectionHead id="h-stores" title="파트너 매장" note={todoN === undefined ? undefined : `할 일 ${todoN}건`} action={{ label: "Astro 열기", onClick: () => go("astro-home") }} inner />
          <HomeStores user={username} stores={astro ? astro.stores : undefined} metrics={metrics} blockers={blockers ?? []} meetings={v.meetings} onGo={go} actor={userName || username} onStoresChanged={() => setAstroTick((n) => n + 1)} />
        </section>

        {/* ③ 마케팅 — 인스타 매거진 성장 · 최근 동향 */}
        <section aria-labelledby="h-mkt" className={`${tile} p-4 min-w-0`}>
          <SectionHead id="h-mkt" title="마케팅 · 인스타 매거진" note="@w_ouldulike" action={{ label: "Papillon 열기", onClick: () => go("satellite") }} inner />
          <div className="grid grid-cols-3 gap-2">
            <Mini label="팔로워" value={mk?.followers ?? undefined} dim={!mkt} sub={!mk ? (mkt === undefined ? "읽는 중" : "읽지 못했습니다") : mk.growth_28d !== null && mk.growth_28d !== undefined ? `28일 ${pctTxt(mk.growth_28d)}` : mk.growth_7d !== null && mk.growth_7d !== undefined ? `7일 ${pctTxt(mk.growth_7d)}` : "성장률은 기록 쌓는 중"} />
            <Mini label="7일 도달" value={v.reach} dim={last.stale.has("reach")} sub={v.reachPct !== undefined ? `4주 전 대비 ${pctTxt(v.reachPct)}` : wk.reach?.note ?? ""} title={wk.reach?.hint} />
            <Mini label="게시물 조회 흐름" value={mo?.available ? `${(mo.delta_pct ?? 0) > 0 ? "+" : ""}${mo.delta_pct}%` : undefined} dim={!mom} sub={!mo && mom === undefined ? "읽는 중" : mo?.available ? "카드뉴스 최근 절반 vs 앞 절반" : "표본 모으는 중"} />
          </div>
          {mk?.spark && mk.spark.length > 2 && <Spark values={mk.spark} />}
          {mk?.posts && mk.posts.length > 0 && <PostFlow posts={mk.posts} onMore={() => go("satellite?screen=post-list")} />}
          <div className="mt-3 pt-3 border-t border-black/[0.06]">
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <p className="text-[11.5px] font-semibold text-gray-500">요즘 F&B 동향 {mk?.trend_src === "tags" && "· 늘어난 해시태그"}</p>
              <button type="button" onClick={() => go("satellite?screen=refs")} className={`shrink-0 text-[12px] font-semibold text-navy hover:underline rounded ${focusRing}`}>레퍼런스 열기 →</button>
            </div>
            {!mk?.trends?.length ? (
              <p className="text-[12.5px] text-gray-500">{mkt === undefined ? "읽는 중…" : "아직 정리된 동향이 없습니다 — 매일 새벽 갱신됩니다."}</p>
            ) : (
              <ol className="space-y-1.5">
                {mk.trends.map((t, i) => (
                  <li key={i} className="text-[13px] leading-snug">
                    <span className="font-semibold text-gray-900">{t.name}</span>
                    {t.use && <span className="block text-[12px] text-gray-600 line-clamp-2">{t.use}</span>}
                  </li>
                ))}
              </ol>
            )}
            {mk?.hot && mk.hot.length > 0 && (
              <p className="mt-2.5 text-[12px] text-gray-500">뜨는 계정 · {mk.hot.map((h) => (
                <a key={h.handle} href={`https://instagram.com/${h.handle}`} target="_blank" rel="noreferrer" className="text-navy font-semibold hover:underline mr-2">@{h.handle}</a>
              ))}</p>
            )}
          </div>
        </section>
      </div>

      {/* 유스타티아 로드맵 — 업무 대시보드(1121) 자리. 정본은 리브라, 바뀌면 따라온다 (1216) */}
      <RoadmapBoard />

      {/* Satty — 막힌 일이 많으면 지친다 */}
      <Satty status={status} weekItems={urgent} onGo={onGo} />
    </div>
  );
}

function SectionHead({ id, title, note, action, inner }: { id: string; title: string; note?: string; action?: { label: string; onClick: () => void }; inner?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${inner ? "mb-3" : "mb-2.5"}`}>
      <h2 id={id} className="text-[15px] font-bold text-gray-900 tracking-[-0.01em]">{title}{note && <span className="ml-2 text-[12px] font-medium text-gray-500">{note}</span>}</h2>
      {action && <button type="button" onClick={action.onClick} className={`shrink-0 text-[12px] font-semibold text-navy hover:underline rounded ${focusRing}`}>{action.label} →</button>}
    </div>
  );
}

function Mini({ label, value, sub, alert, onClick, title, dim }: { dim?: boolean; label: string; value: number | string | undefined; sub?: string; alert?: boolean; onClick?: () => void; title?: string }) {
  const hot = alert && typeof value === "number" && value > 0;
  const body = (
    <>
      <span className="block text-[11.5px] font-semibold text-gray-500 truncate">{label}</span>
      <span className={`block text-[18px] font-bold tabular-nums leading-tight ${hot ? "text-red-600" : "text-gray-900"} ${dim ? "opacity-55" : ""}`}>{value === undefined ? "—" : typeof value === "number" ? nf.format(value) : value}</span>
      {sub && <span className="block text-[11px] text-gray-500 truncate">{sub}</span>}
    </>
  );
  const cls = `rounded-[12px] px-3 py-2 text-left min-w-0 ${hot ? "bg-red-500/[0.06]" : "bg-black/[0.03]"}`;
  return onClick
    ? <button type="button" onClick={onClick} title={title} className={`${cls} hover:bg-black/[0.06] ${focusRing}`}>{body}</button>
    : <div className={cls} title={title}>{body}</div>;
}

/** 팔로워 28일 — 점 하나하나가 하루. 축 없이 흐름만. */
function Spark({ values }: { values: number[] }) {
  const w = 280, h = 36, min = Math.min(...values), max = Math.max(...values), span = Math.max(1, max - min);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 w-full h-9" role="img" aria-label={`팔로워 최근 ${values.length}일 흐름 ${nf.format(values[0])}에서 ${nf.format(values[values.length - 1])}`}>
      <polyline points={pts} fill="none" stroke="#3B37C8" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={w} cy={pts.split(" ").pop()!.split(",")[1]} r="3" fill="#3B37C8" />
    </svg>
  );
}

/**
 * 우리 최근 게시물 흐름(1121) — 막대 하나가 한 편, 왼쪽이 오래된 것. 높이 = 조회.
 * 7일차가 찬 글은 진한 남색, 아직 차는 중(누적)인 글은 옅게 — 둘을 같은 잣대로 보면 새 글이 늘 못나 보인다.
 */
function PostFlow({ posts, onMore }: { posts: RecentOwnPost[]; onMore: () => void }) {
  const max = Math.max(1, ...posts.map((p) => p.views ?? 0));
  const last = posts[posts.length - 1];
  return (
    <div className="mt-3 pt-3 border-t border-black/[0.06]">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <p className="text-[11.5px] font-semibold text-gray-500">우리 최근 게시물 {posts.length}편 · 조회 <span className="font-normal">(진한 막대 = 7일차 · 옅은 막대 = 아직 차는 중)</span></p>
        <button type="button" onClick={onMore} className={`shrink-0 text-[12px] font-semibold text-navy hover:underline rounded ${focusRing}`}>게시물 상세 열기 →</button>
      </div>
      <ol className="flex items-end gap-1.5 h-20" aria-label="최근 게시물 조회">
        {posts.map((p, i) => {
          const h = p.views === null ? 4 : Math.max(4, Math.round(((p.views ?? 0) / max) * 72));
          const d7 = p.basis === "D7";
          return (
            <li key={i} className="flex-1 min-w-0 h-full flex flex-col justify-end">
              <a href={p.permalink || undefined} target="_blank" rel="noreferrer" title={`${p.posted_at.slice(5, 10).replace("-", "/")} · ${p.topic}\n조회 ${p.views === null ? "아직 없음" : nf.format(p.views)}${p.saved !== null ? ` · 저장 ${p.saved}` : ""}${d7 ? " · 7일차" : ` · 게시 ${p.age_days}일째 누적`}${p.vs_median !== null ? ` · 평소의 ${p.vs_median}배` : ""}`}
                className={`block w-full rounded-t-[5px] ${d7 ? "bg-[#3B37C8]" : "bg-[#3B37C8]/35"} hover:opacity-80 ${focusRing}`} style={{ height: h }}>
                <span className="sr-only">{p.topic} 조회 {p.views ?? "없음"}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <div className="flex gap-1.5 mt-1">
        {posts.map((p, i) => <span key={i} className="flex-1 min-w-0 text-center text-[10px] text-gray-400 tabular-nums">{p.posted_at.slice(5, 10).replace("-", "/")}</span>)}
      </div>
      {last && (
        <p className="mt-1.5 text-[12px] text-gray-600 truncate">
          최근 · <a href={last.permalink || undefined} target="_blank" rel="noreferrer" className="font-semibold text-gray-900 hover:underline">{last.topic || "(제목 없음)"}</a>
          {" "}조회 {last.views === null ? "—" : nf.format(last.views)}{last.basis !== "D7" && ` (${last.age_days}일째)`}
        </p>
      )}
    </div>
  );
}
