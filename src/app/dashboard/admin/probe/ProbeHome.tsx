"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { IconAlertTriangle, IconBrandSlack, IconChartBar, IconCheck, IconClipboardList, IconFileDescription, IconGift } from "@tabler/icons-react";
import { TOOLS, slackUrl } from "@/lib/satellite";
import { isFailing, isSilent } from "@/lib/draft/storeMetrics";
import type { QualityIssue, StoreActivity, StoreMetric, StoreReport } from "@/lib/draft/types";
import { Button, Card, Chip, Notice, PageHeader, Skeleton, todayLocal } from "../_shared/ui";
import { fetchJson } from "../_shared/fetchJson";
import { FlowTag, Unknown, md, missingAppWarnNow, openDateOf, ownerOf, weekdayOf } from "./kit";
import HomeGoals from "../_shared/HomeGoals";
import type { StoreRow, TaxInvoice } from "@/lib/draft/types";
import { periodLocal } from "../_shared/ui";
import { flowOf, type Flow } from "@/lib/bigquery/liveShape";

/**
 * Probe · 홈 — 「오늘 할 일」(1022 목업, 기획팀 검토 D2).
 *
 * 예전 홈은 메뉴 요약 카드를 되풀이해 다음에 할 일을 못 모아 줬다. 이제 줄 하나가 일 하나이고, 버튼이 그 일을 바로 연다.
 *   오늘 추첨 · 리포트 만들 때 · 초안 입력/승인 대기 · 카톡 보낸 뒤 보냄 표시 · 앱 회차 없음 · 정합성 높음 · 사용 실패 매장
 * 아래 한 줄 지표(WAU · 쿠폰 사용 · 조용한 유료 매장 · 7일 안 만료 쿠폰)는 각 지표 화면의 입구다.
 * 1116 점검 B2 · B3: 한 줄 지표에 「지금 N명」과 견준 말(지표 탭과 같은 규칙 — flowOf), 할 일에 설문 줄(응답 받는 중 · 마감 임박 · 보상 쿠폰 꺼짐).
 * 견준 말에 쓰는 두 응답(app/trend · live/now)은 느리거나 없어도 된다 — 숫자는 먼저 뜨고 말만 빠진다.
 *
 * 못 읽은 출처는 줄을 지어내지 않는다 — 위에서 무엇을 못 읽었는지 말하고, 그 출처의 줄은 아예 만들지 않는다(0 이 아니라 모름).
 * 지난달 월간 보고서 미발송 · 식사권 정산 D-N · 캠페인 편입 기한(v4)은 기록이 아직 없어(목업에서도 「개발 중」) 줄을 두지 않았다.
 */

interface Round { id: string; date: string; weekday: string; result: "scheduled" | "drawn" | "held" | "skipped"; pool_count: number | null }
interface DayProgress { entries: number; people: number; winners: number }
interface SurveyRow { code: string; title: string; state: "live" | "scheduled" | "ended" | "off"; end_at: string | null; reward_campaign_active: boolean | null; counts: { opened: number; completed: number } }
interface Task { icon: ReactNode; title: string; n?: number; status?: ReactNode; meta: ReactNode; label: string; go: string; todo: boolean }

const R_LABEL = { scheduled: "예정", drawn: "추첨 완료", held: "보류", skipped: "미운용" } as const;
const R_TONE = { scheduled: "navy", drawn: "green", held: "red", skipped: "gray" } as const;

export default function ProbeHome({ user, onGo }: { user: string; onGo: (tab: string) => void }) {
  /** 목표 막대와 이번 달 입금(1228 메인에서 옮김) — undefined 는 읽는 중, null 은 못 읽음 */
  const [goalStores, setGoalStores] = useState<StoreRow[] | null | undefined>(undefined);
  const [paidNow, setPaidNow] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    // 매장 원본이나 청구를 못 읽으면 서버가 200 에 빈 목록 · 임시 목록을 준다 — 0 이 아니라 못 읽은 것이다
    const s = fetchJson<{ stores?: StoreRow[]; restaurants_source?: string }>("/api/astro/stores");
    s.then((d) => setGoalStores(d?.restaurants_source === "unavailable" ? null : d?.stores ?? null));
    Promise.all([s, fetchJson<{ invoices?: TaxInvoice[]; draft?: boolean }>(`/api/astro/invoices?period=${periodLocal()}`)]).then(([st, d]) => setPaidNow(d?.invoices && (!d.draft || st?.restaurants_source === "preview-snapshot") ? d.invoices.filter((i) => !["CANCELED", "REJECTED"].includes(i.status) && i.paid_at).reduce((a, i) => a + (i.total ?? 0), 0) : null));
  }, []);
  const [ov, setOv] = useState<{ stores?: StoreMetric[]; stores_unreadable?: boolean } | null>(null);
  const [q, setQ] = useState<{ issues?: QualityIssue[]; backend_reachable?: boolean } | null>(null);
  const [app, setApp] = useState<{ groups?: { metrics: { key: string; value: number | null; unit?: string }[] }[] } | null>(null);
  const [ins, setIns] = useState<{ insights?: { store: string; due?: boolean; sent_report: { id: string } | null }[]; papillon_reachable?: boolean } | null>(null);
  const [reps, setReps] = useState<{ reports?: StoreReport[] } | null>(null);
  const [mil, setMil] = useState<{ rounds?: Round[]; progress?: Record<string, DayProgress> | null } | null>(null);
  const [act, setAct] = useState<{ ok?: boolean; window?: unknown; stores?: Record<string, StoreActivity> } | null>(null);
  /** 설문 목록 — null 은 읽는 중 · false 는 못 읽음 */
  const [surveys, setSurveys] = useState<SurveyRow[] | null | false>(null);
  /** 견준 말용 — 12주 추이(WAU 마지막 두 주) · 지금 몇 명. 없어도 숫자는 뜬다 */
  const [trend, setTrend] = useState<{ series?: { wau?: (number | null)[] } } | null>(null);
  const [nowUsers, setNowUsers] = useState<number | null>(null);

  /**
   * 0925: 못 읽은 것을 `{}` 로 채웠다. `{}` 는 참이라 `loading` 이 꺼지고, 화면은
   * "정합성 높음 0 · 조용한 매장 0 · 이번 달 쿠폰 사용 0" 을 **사실처럼** 찍었다.
   * 아무것도 못 읽은 그 순간에. 무엇을 못 읽었는지 위에서 말한다.
   */
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    // 런처의 현황(useSatelliteStatus)이 방금 읽은 주소는 fetchJson 이 30초 안의 값을 같이 쓴다 — 같은 걸 다시 부르지 않는다(1013)
    const j = <T,>(u: string, label: string, set: (d: T | null) => void) =>
      fetchJson<Record<string, any>>(u) // eslint-disable-line @typescript-eslint/no-explicit-any
        .then((d) => {
          if (d === null) setFailed((prev) => (prev.includes(label) ? prev : [...prev, label]));
          set((d as T | null) ?? ({} as T));
        });
    j("/api/probe/overview", "매장 지표", setOv);
    j("/api/probe/quality", "정합성", setQ);
    j("/api/probe/app", "앱 지표", setApp);
    j("/api/probe/insights", "인사이트", setIns);
    j("/api/probe/reports", "매장 리포트", setReps);
    j("/api/probe/mileage", "마일리지", setMil);
    // GA4 는 느리다 — 늦거나 실패해도 나머지 줄은 먼저 뜬다. 실패하면 「사용 실패 매장」 줄만 없다
    fetchJson<Record<string, any>>("/api/probe/store-activity").then((d) => setAct(d ?? { ok: false })); // eslint-disable-line @typescript-eslint/no-explicit-any
    // 설문 · 추이 · 지금 — 할 일 목록을 기다리게 하지 않는다
    fetchJson<{ surveys?: SurveyRow[] }>("/api/probe/surveys").then((d) => {
      setSurveys(d?.surveys ?? false);
      if (!d) setFailed((prev) => (prev.includes("설문 조사") ? prev : [...prev, "설문 조사"]));
    });
    fetchJson<{ series?: { wau?: (number | null)[] } }>("/api/probe/app/trend", { timeout: 60000, retries: 0 }).then(setTrend);
    fetchJson<{ now?: { total?: { users?: number } } | null }>("/api/probe/live/now").then((d) => setNowUsers(d?.now?.total?.users ?? null));
  }, []);

  const today = todayLocal();
  const loading = !ov || !q || !app || !ins || !reps || !mil;
  const stores = ov?.stores ?? [];
  const metric = (key: string) => app?.groups?.flatMap((g) => g.metrics).find((m) => m.key === key);

  const tasks = useMemo<Task[]>(() => {
    if (loading) return [];
    const T: Task[] = [];
    const names = (list: string[]) => (list.length > 2 ? `${list.slice(0, 2).join(" · ")} 외 ${list.length - 2}` : list.join(" · "));

    // ── 마일리지 — 오늘 추첨 · 응모가 안 열린 회차
    const rounds = mil?.rounds ?? [];
    const progress = mil?.progress ?? null;
    const todayRound = rounds.find((r) => r.date === today) ?? null;
    const next = rounds.find((r) => r.date >= today && r.result === "scheduled") ?? null;
    const prog = (d: string) => progress?.[d] ?? null;
    if (todayRound) {
      const tp = prog(todayRound.date);
      const np = next ? prog(next.date) : null;
      T.push({ icon: <IconGift size={16} />, title: `${md(todayRound.date)}(${todayRound.weekday}) 11:00 추첨`, status: <Chip tone={R_TONE[todayRound.result]}>{R_LABEL[todayRound.result]}</Chip>,
        meta: <>{tp ? `응모 ${tp.entries}건 · 당첨 ${tp.winners}명` : <>응모 <Unknown /></>}{next && next.id !== todayRound.id ? <> · 다음 {md(next.date)}({next.weekday}) 응모 {np ? `${np.entries}건` : <Unknown />}</> : null}</>,
        label: "회차", go: `probe-mileage?open=${todayRound.id}`, todo: todayRound.result === "scheduled" });
    }

    // ── 매장 리포트 — 만들 때 · 입력 승인 대기 · 보냄 표시 대기
    const reports = reps?.reports ?? [];
    const make = (ins?.insights ?? []).filter((i) => i.due && !i.sent_report);
    const draft = reports.filter((r) => r.status === "DRAFT");
    const send = reports.filter((r) => r.status === "APPROVED" || r.status === "LINKED");
    const rname = (r: StoreReport) => r.snapshot.store.name;
    if (make.length) T.push({ icon: <IconFileDescription size={16} />, title: "리포트 만들 때", n: make.length, meta: `14일차가 지났는데 리포트가 없는 게시물 — ${names(make.map((i) => i.store))}`, label: "만들기", go: "probe-reports?stage=make", todo: true });
    if (draft.length) T.push({ icon: <IconFileDescription size={16} />, title: "초안 지표 입력 · 승인 대기", n: draft.length, meta: `인스타 인사이트 숫자를 넣고 승인하면 슬랙에 PNG 가 올라갑니다 — ${names(draft.map(rname))}`, label: "이어서", go: `probe-reports?open=${draft[0].id}`, todo: true });
    if (send.length) T.push({ icon: <IconCheck size={16} />, title: "카톡 보낸 뒤 보냄 표시 대기", n: send.length, meta: `승인은 끝났고, 사장님께 보냈다는 표시가 아직 없습니다 — ${names(send.map(rname))}`, label: "보냄 표시", go: `probe-reports?open=${send[0].id}`, todo: true });

    // ── 앱 회차 없음 — 응모가 7일 안에 열려야 하는데 앱에 회차가 없다. 앱 기록을 못 읽으면 알 수 없어 줄을 만들지 않는다
    if (progress) {
      for (const r of rounds.filter((x) => x.result === "scheduled" && !progress[x.date] && missingAppWarnNow(x.date))) {
        const od = openDateOf(r.date);
        T.push({ icon: <IconGift size={16} />, title: `앱 회차 없음 ${md(r.date)}(${r.weekday})`, status: <Chip tone="amber">확인 필요</Chip>, meta: `${md(od)}(${weekdayOf(od)})에 응모가 열려야 합니다 — 앱에 회차를 만들어야 학생이 응모할 수 있습니다`, label: "만들기", go: `probe-mileage?open=${r.id}`, todo: true });
      }
    } else {
      T.push({ icon: <IconGift size={16} />, title: "앱 회차 확인 불가", status: <Unknown />, meta: "앱 마일리지 기록을 못 읽어 다음 회차가 앱에 있는지 알 수 없습니다 — 운영 시트를 확인하세요", label: "마일리지", go: "probe-mileage", todo: true });
    }

    // ── 정합성 높음 — 담당별로
    const highs = (q?.issues ?? []).filter((i) => i.severity === "high");
    if (highs.length) {
      const owners = (["운영", "개발"] as const).map((o) => [o, highs.filter((i) => ownerOf(i) === o).length] as const).filter(([, n]) => n);
      T.push({ icon: <IconAlertTriangle size={16} />, title: "정합성 높음", n: highs.length, status: <Chip tone="red" dot>높음</Chip>, meta: `담당 ${owners.map(([o, n]) => `${o} ${n}`).join(" · ")}`, label: "보기", go: "probe-quality?sev=high", todo: true });
    }

    // ── 설문 — 응답 받는 중이면 한 줄. 보상 쿠폰 캠페인이 꺼져 있거나 하루 안에 마감이면 할 일
    for (const sv of surveys ? surveys.filter((x) => x.state === "live") : []) {
      const noReward = sv.reward_campaign_active === false;
      const left = sv.end_at ? Date.parse(sv.end_at) - Date.now() : null;
      const soon = left !== null && left > 0 && left <= 24 * 3_600_000;
      const end = sv.end_at ? new Date(Date.parse(sv.end_at) + 9 * 3_600_000).toISOString() : null;
      T.push({ icon: <IconClipboardList size={16} />, title: `설문 ${sv.title}`,
        status: noReward ? <Chip tone="amber">보상 쿠폰 꺼짐</Chip> : soon ? <Chip tone="amber">오늘 마감</Chip> : <Chip tone="green" dot>응답 받는 중</Chip>,
        meta: noReward ? "설문은 열려 있는데 보상 쿠폰 캠페인이 꺼져 있습니다 — 답한 사람이 쿠폰을 못 받습니다"
          : `끝낸 사람 ${sv.counts.completed.toLocaleString()}명 · 연 사람 ${sv.counts.opened.toLocaleString()}명${end ? ` · 마감 ${+end.slice(5, 7)}/${+end.slice(8, 10)} ${end.slice(11, 16)}` : " · 마감 없음"}`,
        label: "보기", go: "probe-surveys", todo: noReward || soon });
    }

    // ── 사용 실패 매장 — GA4. 못 읽었으면 줄이 없다
    if (act?.ok && act.window && act.stores) {
      const failing = stores.filter((s) => isFailing(s, act.stores?.[String(s.restaurant_id)]));
      const unresolved = failing.reduce((a, s) => a + (act.stores?.[String(s.restaurant_id)]?.coupon_unresolved ?? 0), 0);
      if (failing.length) T.push({ icon: <IconChartBar size={16} />, title: "사용 실패 매장", n: failing.length, meta: `학생이 쿠폰 · 스탬프를 못 쓴 매장${unresolved ? ` — 아직 못 쓴 쿠폰 ${unresolved}장` : ""} · ${names(failing.map((s) => s.name))}`, label: "보기", go: "probe-metrics?scope=failing", todo: true });
    }
    return T;
  }, [loading, mil, reps, ins, q, act, stores, today, surveys]);

  const firstTodo = tasks.findIndex((t) => t.todo);
  const wau = metric("wau"), expiring = metric("coupon_expiring");
  const silentPaid = stores.filter((s) => isSilent(s) && (s.tier === "BOOST" || s.tier === "CONTENT")).length;
  /** 지표를 읽은 매장이 하나도 없으면 조용한 매장은 셀 수 없다 — 0곳이 아니라 모름(1116 점검 A4) */
  const storesRead = stores.some((s) => !s.unavailable);
  const val = (m: { value: number | null; unit?: string } | undefined, unit: string) => (!m || m.value === null ? null : `${m.value.toLocaleString()}${unit}`);
  const stat = (label: string, value: string | null, go: string, tag?: { flow: Flow; text: string } | null) => (
    <button key={label} type="button" onClick={() => onGo(go)} className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] text-[12px] text-gray-600 hover:bg-navy/[0.05] transition-colors">
      {label}{value === null ? <Unknown /> : <b className="text-[15px] text-gray-900 tabular-nums">{value}</b>}{value !== null && tag && <FlowTag small flow={tag.flow}>{tag.text}</FlowTag>}
    </button>
  );
  // 견준 말 — 앱 지표 · 매장 지표 탭과 같은 기준. WAU 는 끝난 주 둘, 쿠폰은 매장 지표의 지난달 같은 날짜까지(식사권 뺀 값)
  const wauTag = (() => {
    const v = trend?.series?.wau;
    const a = v?.[v.length - 2], b = v?.[v.length - 1];
    if (a == null || b == null) return null;
    const f = flowOf(b, a)!;
    return { flow: f, text: f === "same" ? "전주와 비슷" : `전주보다 ${b - a > 0 ? "+" : ""}${b - a}` };
  })();
  const readStores = stores.filter((s) => !s.unavailable);
  const sameAll = readStores.length > 0 && readStores.every((s) => s.prev_same);
  const couponStore = readStores.reduce((a, s) => a + s.coupon_redeemed_this_month - (s.voucher_redeemed ?? 0), 0);
  const couponPrev = sameAll ? readStores.reduce((a, s) => a + (s.prev_same!.coupon_redeemed - s.prev_same!.voucher_redeemed), 0) : null;
  const couponTag = (() => {
    if (!storesRead || couponPrev === null) return null;
    const f = flowOf(couponStore, couponPrev)!;
    return { flow: f, text: f === "same" ? "지난달 이맘때와 비슷" : `지난달 이맘때보다 ${couponStore - couponPrev > 0 ? "+" : ""}${couponStore - couponPrev}` };
  })();
  const dow = weekdayOf(today);

  return (
    <>
      <PageHeader title="오늘 할 일" description={`${md(today)}(${dow}) 기준 · 버튼을 누르면 그 일을 바로 엽니다.`}
        actions={<a href={slackUrl(TOOLS.probe)} target="_blank" rel="noreferrer"><Button icon={<IconBrandSlack />}>#{TOOLS.probe.slack.channel}</Button></a>} />

      {failed.length > 0 && !loading && <div className="mb-4"><Notice tone="amber" title="일부 출처를 읽지 못했습니다">{failed.join(" · ")} — 그 출처의 할 일 줄은 없고, 「미확인」은 0 이 아니라 모름입니다.</Notice></div>}

      <Card flush className="mb-4">
        {loading ? <Skeleton rows={4} cols={2} /> : tasks.length === 0 ? (
          <p className="px-4 py-6 text-[15px] font-semibold text-gray-900">오늘 할 일이 없습니다</p>
        ) : (
          <ul>
            {tasks.map((t, i) => (
              <li key={`${t.title}-${i}`} className={`flex flex-wrap sm:flex-nowrap items-center gap-4 p-4 ${i ? "border-t border-black/[0.06]" : ""}`}>
                <span className="w-8 h-8 rounded-[10px] bg-navy/[0.07] text-navy flex items-center justify-center shrink-0" aria-hidden="true">{t.icon}</span>
                <div className="flex-1 min-w-0">
                  <p className={`flex items-center gap-2 flex-wrap text-[15px] font-semibold leading-tight ${t.todo ? "text-gray-900" : "text-gray-600"}`}>{t.title}{t.n ? <span className="font-bold tabular-nums">{t.n}</span> : null}{t.status}</p>
                  <p className="text-[12px] text-gray-600 mt-1 leading-relaxed">{t.meta}</p>
                </div>
                <Button size="sm" variant={i === firstTodo ? "primary" : "secondary"} onClick={() => onGo(t.go)} className="ml-12 sm:ml-0">{t.label}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <section aria-label="목표" className="mb-4">
        <HomeGoals user={user} stores={goalStores} metrics={!ov ? undefined : ov.stores_unreadable ? null : ov.stores ?? null} users={!app ? undefined : metric("signups_total")?.value ?? null} onGo={onGo} />
      </section>

      <div className="flex flex-wrap gap-2" aria-label="지표 한 줄">
        {nowUsers !== null && stat("지금 앱을 쓰는 사람", `${nowUsers.toLocaleString()}명`, "probe-live")}
        {stat("주간 활성(WAU)", val(wau, "명"), "probe-app?grp=usage", wauTag)}
        {stat("이번 달 쿠폰 사용", storesRead ? `${couponStore.toLocaleString()}건` : null, "probe-metrics", couponTag)}
        {stat("조용한 유료 매장", storesRead ? `${silentPaid}곳` : null, "probe-metrics?scope=silent")}
        {stat("쿠폰 전환율", val(metric("coupon_rate"), "%"), "probe-app?grp=funnel")}
        {stat("첫 주 재방문", val(metric("retention_w1"), "%"), "probe-app?grp=usage")}
        {stat("앱에서 매장까지", val(metric("open_to_store"), "%"), "probe-app?grp=funnel")}
        {stat("이번 달 입금", paidNow == null ? null : `${paidNow.toLocaleString()}원`, "astro-billing")}
        {stat("7일 안 만료 쿠폰", val(expiring, "장"), "probe-app?grp=funnel")}
      </div>
    </>
  );
}
