"use client";

import { useEffect, useMemo, useState } from "react";
import { growth } from "@/lib/polaris";
import { isPaidTier, isUnpaidStore } from "@/lib/draft/types";
import { lastLabel } from "@/lib/lastValue";
import { billsToSend, campNow, headline, magPosts, monthUse, myTurns, notBilled, splitTodos, topUse, usualReach, type MagPost, type TopUse } from "@/lib/home";
import { md, PEOPLE, shortName } from "@/lib/teamroad";
import { periodLocal, todayLocal } from "./ui";
import { fetchJson } from "./fetchJson";
import type { SatelliteStatus } from "./useSatelliteStatus";
import { usePolaris } from "./usePolaris";
import { usePartnerDesk } from "./usePartnerDesk";
import { useLast } from "./useLast";
import { greetingFor, addressee } from "./greeting";
import Satty from "./Satty";
import HomeTodo from "./HomeTodo";
import { Axis } from "../roadmap/AllView";
import { useRoad } from "../roadmap/useRoad";
import MyTurn from "../home/MyTurn";
import { Campaigns, Change, Magazine, NumStrip, Partners, Teams, type Cell, type Flow } from "../home/cards";
import "../roadmap/roadmap.css";
import "../home/home.css";

/**
 * 세틀라이트 메인 (1228 민열님 새 홈, 정본 시안 v2).
 *
 *   인사와 방향 한 줄 → 숫자 한 줄 → 내 차례 · 함께 준비하는 것 → 팀 상황 → 파트너 현황 · 매거진 인사이트 → 지금 캠페인
 *
 * 옮긴 것: 목표 막대와 매출은 Probe 홈(HomeGoals) · 상권 탭과 매장 표, 담당 없는 매장 할 일은 영업 홈(HomeStores, HomeTodo) · F&B 동향과 뜨는 계정은 Papillon 레퍼런스.
 * 숫자 계산은 원래 있던 것을 쓴다 — usePolaris(growth), buildBlockers. 못 읽은 칸은 0 이 아니라 「–」와 이유다.
 * 새 값을 읽는 동안에는 지난번에 본 값을 옅게 먼저 보여 준다(1224, lib/lastValue).
 */

interface MarketingSummary {
  followers: number | null; growth_7d: number | null; growth_28d: number | null; spark: number[];
  posts?: { posted_at: string; topic: string; permalink: string; saved: number | null; age_days: number }[];
}
interface Win { from: string; to: string; reach: number | null; /** 참여 계정 — 못 읽으면 null, 옛 백엔드는 아예 주지 않는다 */ engaged?: number | null }
interface Reach { now?: Win; ago?: Win }
interface Trend { trend?: { points?: { permalink: string; reach?: number | null; saved?: number | null; basis: string }[] } }

const nf = new Intl.NumberFormat("ko-KR");
const pctOf = (a?: number | null, b?: number | null) => (a == null || !b ? null : Math.round(((a - b) / b) * 100));
const LOAD = "읽는 중", DOWN = "읽지 못했습니다", DENY = "이 계정에는 보이지 않는 값입니다";

/** undefined = 읽는 중, null = 못 읽음 */
function useJson<T>(url: string | null, timeout?: number): T | null | undefined {
  const [d, setD] = useState<T | null | undefined>(url ? undefined : null);
  useEffect(() => { if (url) void fetchJson<T>(url, { timeout }).then(setD); }, [url, timeout]);
  return d;
}

export default function Launcher({ userName, username = "", canStores = true, status, onGo }: { userName: string; username?: string; /** 매장 · 지표를 볼 수 있는 계정인가 */ canStores?: boolean; status?: SatelliteStatus | null; onGo?: (target: string) => void }) {
  const go = (t: string) => onGo?.(t);
  const today = todayLocal(), period = periodLocal(), month = `${+period.slice(5)}월`;
  // 서버(UTC)에서 만들면 밤에 "좋은 아침" — 브라우저 시계로 붙은 뒤 한 번 정한다 (0919)
  const [greet, setGreet] = useState<string | null>(null);
  useEffect(() => { setGreet(greetingFor()); }, []);

  /* ── 읽기 — 같은 주소는 fetchJson 이 한 번만 부른다 ── */
  const { road, state, send } = useRoad(60000);
  const desk = usePartnerDesk(), pol = usePolaris(true);
  const app = useJson<{ groups?: { metrics: { key: string; value: number | null }[] }[] }>("/api/probe/app", 45000);
  const mkt = useJson<MarketingSummary>("/api/satellite/refs/summary"), reach = useJson<Reach>("/api/probe/insights/reach"), trend = useJson<Trend>("/api/probe/insights/summary?months=1&weeks=1");
  const board = useJson<{ campaigns?: Parameters<typeof campNow>[0] }>("/api/campaign/workspace");
  const why = (v: unknown) => (v === undefined ? LOAD : canStores ? DOWN : DENY);

  /* ── 나 ── */
  const me = road?.me.name ?? shortName(userName), who = PEOPLE.includes(me) ? { name: me, suffix: "님" } : addressee(username, userName);
  const todo = useMemo(() => (desk.blockers && desk.stores ? splitTodos(desk.blockers, desk.stores, me) : null), [desk.blockers, desk.stores, me]);
  const turns = useMemo(() => (road ? myTurns(road, today) : []), [road, today]);
  const mineN = todo?.mine.length ?? 0;
  const say = headline({ now: turns.filter((t) => t.rank === 0).length + mineN, ask: turns.filter((t) => t.rank === 1).length, road: Boolean(road) && (!canStores || Boolean(todo)) });

  /* ── 숫자 — 지난 값을 먼저 ── */
  const metric = (k: string) => app?.groups?.flatMap((g) => g.metrics).find((m) => m.key === k)?.value ?? undefined;
  const wk = useMemo(() => Object.fromEntries(growth(pol.input, "week").map((g) => [g.key, g])), [pol.input]);
  const real = useMemo(() => desk.stores?.filter((s) => s.is_affiliate && !s.ops?.is_test), [desk.stores]);
  const use = useMemo(() => (desk.metrics && desk.stores ? monthUse(desk.metrics, desk.stores) : undefined), [desk.metrics, desk.stores]);
  const top = useMemo(() => (desk.metrics && desk.stores && use ? topUse(desk.metrics, desk.stores) : undefined), [desk.metrics, desk.stores, use]);
  const points = trend?.trend?.points;
  const posts = useMemo(() => (mkt?.posts ? magPosts(mkt.posts, points) : undefined), [mkt, points]);
  const flat = useLast(username, "home", {
    users: metric("signups_total"), wau: pol.input.app.wau, wauPct: wk.wau?.pct ?? undefined,
    total: real?.length, paid: real?.filter((s) => isPaidTier(s.tier)).length,
    followers: mkt?.followers ?? undefined, reach: reach?.now?.reach ?? undefined, reachPct: pctOf(reach?.now?.reach, reach?.ago?.reach) ?? undefined,
    engaged: reach?.now?.engaged ?? undefined, engagedPct: pctOf(reach?.now?.engaged, reach?.ago?.engaged) ?? undefined, posts: trend !== undefined ? posts : undefined,
  }, { keep: canStores });
  const mon = useLast<{ use?: typeof use; top?: TopUse[]; joined?: number }>(username, "home-month", { use, top, joined: metric("signups_month") }, { monthly: true, keep: canStores });
  const v = flat.value, m = mon.value, old = (k: keyof typeof v) => flat.stale.has(k);
  /** 견준 값은 견주는 숫자와 같은 때 것일 때만 — 새 숫자에 지난번 증감을 붙이지 않는다 */
  const vs = (pct: "wauPct" | "reachPct" | "engagedPct", of: "wau" | "reach" | "engaged") => (old(pct) === old(of) ? v[pct] : undefined);
  const joined = mon.stale.has("joined") === old("users") ? m.joined : undefined;
  const invs = desk.invoices && !desk.failed ? desk.invoices : undefined;

  const usage = (k: "coupon" | "stamp", unit: string, label: string): Cell => {
    const u = m.use, d = u?.prev ? u[k] - u.prev[k] : null;
    return { label, value: u && `${nf.format(u[k])}${unit}`, old: mon.stale.has("use"), go: "probe-metrics",
      sub: !u ? why(desk.stores === null || desk.metrics === null ? null : desk.stores === undefined || desk.metrics === undefined ? undefined : null)
        : <>{month} 1일부터 오늘까지{d !== null && <><br />지난달 이맘때{d === 0 ? "와 같음" : <>보다 <span className={`!inline ${d > 0 ? "hm-up" : "hm-dn"}`}>{nf.format(Math.abs(d))}{unit} {d > 0 ? "많음" : "적음"}</span></>}</>}{u.missing > 0 && <><br />{u.missing}곳은 읽지 못해 뺐습니다</>}</> };
  };
  const cells: Cell[] = [
    { label: "사용자", value: v.users === undefined ? undefined : `${nf.format(v.users)}명`, old: old("users"), go: "probe-app?grp=usage", sub: v.users === undefined ? why(app === undefined ? undefined : null) : joined === undefined ? "가입한 사람" : `${month}에 새로 ${nf.format(joined)}명` },
    { label: "주간 활성(WAU)", value: v.wau === undefined ? undefined : `${nf.format(v.wau)}명`, old: old("wau"), go: "probe-app?grp=usage", sub: v.wau === undefined ? (pol.failed.ga4 ? "앱 사용 기록을 읽지 못했습니다" : why(pol.probeLoading ? undefined : null)) : vs("wauPct", "wau") === undefined ? "최근 7일" : <>최근 7일, <Change pct={vs("wauPct", "wau")} than="4주 전" /></> },
    usage("coupon", "건", "쿠폰 사용"),
    usage("stamp", "개", "스탬프 적립"),
    { label: "계약 매장", value: v.total === undefined ? undefined : `${v.total}곳`, old: old("total"), go: "astro-ops", sub: v.total === undefined ? why(desk.stores) : `유료 ${v.paid}, 무료 ${v.total - (v.paid ?? 0)}` },
  ];

  /* ── 매거진 ── */
  const growthSub = mkt?.growth_7d != null ? <Change pct={mkt.growth_7d} than="7일 전" /> : mkt?.growth_28d != null ? <Change pct={mkt.growth_28d} than="28일 전" /> : null;
  const span = reach?.now ? `${md(reach.now.from)}부터 ${md(reach.now.to)}` : "";
  const flow: Flow | undefined = mkt?.spark && mkt.spark.length > 2 ? { values: mkt.spark, from: `${mkt.spark.length}일 전`, to: "오늘", label: "팔로워 흐름" } : undefined;
  const camps = useMemo(() => campNow(board?.campaigns ?? [], today), [board, today]);
  const unpaid = real && invs ? real.filter((s) => isPaidTier(s.tier) && isUnpaidStore(s, invs, period)) : undefined;
  const oldAt = [flat.at, mon.at].filter((x): x is number => x !== null);
  const urgent = (todo ? [...todo.mine, ...todo.free] : []).filter((b) => b.rank <= 1).length;
  const free = todo ? new Set(todo.free.map((b) => b.id.split(":")[1])).size : 0;

  return (
    <div className="pb-24 md:pb-10">
      <div className="rd hm">
        <header className="hm-hi">
          <h1>{say ? `${who.name}${who.suffix}, ${say}` : `${greet ?? "안녕하세요"}, ${who.name}${who.suffix}`}</h1>
          {road?.dir.all && <p>지금 가는 방향 <b>{road.dir.all}</b></p>}
        </header>

        <NumStrip cells={cells} onGo={go} />

        <div className="hm-g2">
          <MyTurn road={road} state={state} turns={turns} today={today} send={send} onRoad={() => go("roadmap")}
            stores={todo?.mine.length || desk.blockers ? <HomeTodo bare blockers={todo?.mine ?? []} period={desk.period} failed={desk.failed} user={username} actor={userName || username} onChanged={desk.reload} onGo={go} /> : null}
            storeN={canStores ? todo?.mine.length : 0}
            storeNote={canStores && desk.failed ? <p className="hm-non">맡은 매장의 할 일을 읽지 못했습니다. 새로 고쳐 주세요.</p> : null} />
          <section aria-labelledby="h-road" className="hm-c sat-glass">
            <div className="hm-h"><h2 id="h-road">함께 준비하는 것</h2><button type="button" className="hm-lk" onClick={() => go("roadmap")}>로드맵 열기</button></div>
            {road ? <Axis road={road} today={today} onFlow={() => go("roadmap")} me={road.me.boss ? undefined : me} />
              : <p className="hm-non">{state === "load" ? "읽는 중입니다." : state === "off" ? "로드맵이 아직 연결 전입니다. 이어지면 팀이 준비하는 큰 일과 팀마다 하는 일이 여기에 보입니다." : "로드맵을 읽지 못했습니다. 잠시 뒤 저절로 다시 읽습니다."}</p>}
          </section>
        </div>

        {road && <Teams road={road} today={today} onRoad={() => go("roadmap")} />}

        <div className="hm-g3">
          <Partners total={v.total} paid={v.paid} old={old("total")} why={why(desk.stores)} onGo={go}
            unpaid={unpaid?.length} unbilled={unpaid && invs ? notBilled(unpaid, invs, period) : 0} month={month} bills={invs && billsToSend(invs, period)}
            free={free} top={m.top} topWhy={why(desk.metrics === undefined || desk.stores === undefined ? undefined : null)} />
          <Magazine old={old("posts")} posts={v.posts as MagPost[] | undefined} usual={usualReach(points)} why={why(mkt === undefined || trend === undefined ? undefined : null)} flow={flow} onGo={go} nums={[
            { label: "팔로워", value: v.followers, old: old("followers"), sub: v.followers === undefined ? why(mkt === undefined ? undefined : null) : growthSub ?? "늘고 준 기록을 쌓는 중" },
            { label: "7일 도달", value: v.reach, old: old("reach"), sub: v.reach === undefined ? why(reach === undefined ? undefined : null) : vs("reachPct", "reach") === undefined ? span : <Change pct={vs("reachPct", "reach")} than="4주 전" /> },
            { label: "참여 계정", value: v.engaged, old: old("engaged"), sub: v.engaged === undefined ? (reach === undefined ? LOAD : reach === null ? why(null) : "아직 받아 온 값이 없습니다") : <Change pct={vs("engagedPct", "engaged")} than="4주 전" /> },
          ]} />
        </div>

        <Campaigns live={camps.live} next={camps.next} state={board === undefined ? "load" : board === null ? "down" : "ok"} onGo={go} />

        <p className="hm-src">
          쿠폰, 스탬프, 많이 쓴 매장은 {month} 1일부터 오늘까지 센 값입니다.{span && ` 7일 도달은 ${span}까지입니다.`} 글마다의 도달은 올린 뒤 지금까지 쌓인 값입니다. 「–」는 0이 아니라 읽지 못했다는 뜻입니다.
          {oldAt.length > 0 && ` 옅은 숫자는 ${lastLabel(Math.min(...oldAt))}입니다.`}
        </p>
      </div>

      {/* Satty — 막힌 일이 많으면 지친다 */}
      <Satty status={status} weekItems={urgent} onGo={onGo} />
    </div>
  );
}
