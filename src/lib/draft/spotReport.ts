import type { ReportData, ReportManual, ReportSnapshot, StoreReport } from "./types";

/**
 * 스팟 제작 릴스 리포트 — 7일차 · 14일차 (1210 민찬: 「스팟릴스_보고서_수정안_초안_1102.html」 Rev.4 를 스팟 보고서로).
 *
 * 정기(제휴 매장) 게시물 리포트와 다른 점 — 그 양식은 손대지 않는다:
 *   · 두 번 보낸다. 7일차는 「14일차에 볼 것」으로 끝나고, 14일차는 7일차 값과 나란히 놓는다.
 *   · 작은 숫자도 그대로 쓴다(정기 리포트의 「10 미만은 안 쓴다」 「평균 시청 시간은 절반 이상일 때만」을 끈다).
 *   · 팔로워 대비 도달(도달 ÷ 측정일 우리 계정 팔로워 수) · 공유율(공유 ÷ 도달)을 쓴다. 우리 계정 다른 게시물과는 견주지 않는다.
 *   · 카드 순서: 얼마나 봤나 → (14일차: 7일차 이후 달라진 것) → 누구에게 닿았나 → 얼마나 퍼졌나 → (7일차: 언제 쌓였나)
 *     → 숫자 전부 → 정리. 카드마다 해석 한 줄, 정리는 한 줄 결론으로 시작한다.
 *
 * 어느 릴스인지는 Astro 스팟 제작 건의 「게시된 릴스」(SpotJob.plan_id)가 정한다. 숫자는 백엔드 report-data?day=7|14 —
 * 그날 **제때 잰** 값만. 「누구에게 닿았나」의 팔로워 아님 · 18~34세 비중은 인스타 API 가 게시물 단위로 주지 않아서
 * (`Incompatible breakdowns (follow_type)`, 1002) 사람이 인스타 앱에서 옮긴다(manual). 비어 있으면 그 카드 · 칸 · 문장이 빠진다.
 *
 * 화면은 문장을 저장하지 않고 **그릴 때 숫자로 만든다** — 틀은 고정, 숫자만 바뀐다(Rev.4 「문장 틀」). 모든 숫자는 스냅샷 값이다.
 */

export const SPOT_DAYS = [7, 14] as const;
export type SpotDay = (typeof SPOT_DAYS)[number];

type Num = number | null;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const one = (v: number) => Math.round(v * 10) / 10;

export interface SpotNumbers {
  day: SpotDay;
  posted_at: string | null;
  measured_at: string | null;
  views: Num; reach: Num; likes: Num; saved: Num; shares: Num; comments: Num;
  /** 반응 수 = 좋아요 + 저장 + 공유 + 댓글 (정기 리포트와 같은 정의). 하나라도 없으면 인스타 total_interactions */
  interactions: Num;
  avg_watch_sec: Num;
  total_watch_ms: Num;
  followers: Num;
  followers_on: string | null;
  /** 도달 ÷ 팔로워 — 소수 한 자리 */
  reach_ratio: Num;
  /** 공유 ÷ 도달 × 100 — 소수 한 자리 */
  share_rate: Num;
  non_follower_pct: Num;
  age_18_34: Num;
  /** 1일 · 7일 · 14일 중 이 리포트 날까지 찍힌 것 */
  series: { day: number; views: Num; interactions: Num }[];
  /** 7일차: 1일 조회 ÷ 7일 조회 × 100 */
  first_day_pct: Num;
  /** 14일차: 7일 조회 ÷ 14일 조회 × 100 */
  first_week_pct: Num;
  /** 14일차만 — 7일차 값(백엔드 previous + 7일차 리포트에 굳힌 팔로워 · 손 입력) */
  d7: null | {
    views: Num; reach: Num; interactions: Num; shares: Num; saved: Num;
    reach_ratio: Num; share_rate: Num; non_follower_pct: Num; age_18_34: Num;
  };
}

type Metrics = Partial<Record<string, number | null>>;

function interactionsOf(m: Metrics | null | undefined): Num {
  if (!m) return null;
  const parts = [m.likes, m.saved, m.shares, m.comments];
  if (parts.every(isNum)) return (parts as number[]).reduce((a, b) => a + b, 0);
  return isNum(m.total_interactions) ? m.total_interactions : null;
}
const ratio = (reach: Num, followers: Num): Num => (isNum(reach) && isNum(followers) && followers > 0 ? one(reach / followers) : null);
const rate = (shares: Num, reach: Num): Num => (isNum(shares) && isNum(reach) && reach > 0 ? one((shares / reach) * 100) : null);
const ageSum = (m: ReportManual | null | undefined): Num => (m?.age ? one(m.age.p18_24 + m.age.p25_34) : null);
const nf = (m: ReportManual | null | undefined): Num => (isNum(m?.non_follower_pct) ? m!.non_follower_pct! : null);

export function spotDayOf(s: ReportSnapshot): SpotDay {
  return s.spot?.day === 14 ? 14 : 7;
}

/** 스냅샷 → 리포트가 쓰는 숫자 한 벌. 계산해서 나온 숫자(배 · % · 늘어난 만큼)도 전부 여기서만 만든다. */
export function spotNumbers(s: ReportSnapshot): SpotNumbers {
  const day = spotDayOf(s);
  const rd: ReportData | null = s.report_data?.available ? s.report_data : null;
  const m: Metrics = rd?.metrics ?? {};
  const val = (k: string): Num => (isNum(m[k]) ? (m[k] as number) : null);
  const followers = s.spot?.followers ?? null;
  const reach = val("reach"), shares = val("shares");
  const series = (rd?.series ?? [])
    .filter((p) => p.day <= day)
    .map((p) => ({ day: p.day, views: isNum(p.views) ? p.views : null, interactions: interactionsOf(p as Metrics) }));
  const at = (d: number) => series.find((p) => p.day === d)?.views ?? null;
  const pct = (a: Num, b: Num): Num => (isNum(a) && isNum(b) && b > 0 ? one((a / b) * 100) : null);

  let d7: SpotNumbers["d7"] = null;
  if (day === 14 && rd?.previous) {
    const p = rd.previous as Metrics;
    const pv = (k: string): Num => (isNum(p[k]) ? (p[k] as number) : null);
    const f7 = s.spot?.d7?.followers?.followers ?? null;
    d7 = {
      views: pv("views"), reach: pv("reach"), interactions: interactionsOf(p), shares: pv("shares"), saved: pv("saved"),
      reach_ratio: ratio(pv("reach"), f7), share_rate: rate(pv("shares"), pv("reach")),
      non_follower_pct: nf(s.spot?.d7?.manual), age_18_34: ageSum(s.spot?.d7?.manual),
    };
  }
  const avg = val("avg_watch_ms");
  return {
    day,
    posted_at: rd?.post?.posted_at ?? s.post.posted_at ?? null,
    measured_at: rd?.measured_at ?? null,
    views: val("views"), reach, likes: val("likes"), saved: val("saved"), shares, comments: val("comments"),
    interactions: interactionsOf(m),
    avg_watch_sec: isNum(avg) ? one(avg / 1000) : null,
    total_watch_ms: val("total_watch_ms"),
    followers: followers?.followers ?? null,
    followers_on: followers?.on ?? null,
    reach_ratio: ratio(reach, followers?.followers ?? null),
    share_rate: rate(shares, reach),
    non_follower_pct: nf(s.manual),
    age_18_34: ageSum(s.manual),
    series,
    first_day_pct: day === 7 ? pct(at(1), at(7)) : null,
    first_week_pct: day === 14 ? pct(at(7), at(14)) : null,
    d7,
  };
}

/** 승인 전에 꼭 있어야 하는 값 — 없으면 리포트가 말이 안 된다 */
export function spotMissing(r: Pick<StoreReport, "snapshot">): string[] {
  const s = r.snapshot;
  const out: string[] = [];
  if (!s.spot) out.push("스팟 건 정보");
  if (!s.report_data?.available) out.push(`게시 ${spotDayOf(s)}일차 인스타그램 수치`);
  else {
    if (s.report_data.day !== spotDayOf(s)) out.push(`게시 ${spotDayOf(s)}일차 수치(지금 값은 ${s.report_data.day ?? "?"}일차)`);
    const n = spotNumbers(s);
    if (!isNum(n.views)) out.push("조회수");
    if (!isNum(n.reach)) out.push("도달");
  }
  return out;
}

// ─────────────────────────────────────────── 글자

const n = (v: number) => v.toLocaleString("ko-KR");
const p1 = (v: number) => v.toFixed(1);
const dot = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).replace(/-/g, ".") : "");

/** 9시간 53분 · 42분 · 35초 */
export function watchText(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return `${Math.round(ms / 1000)}초`;
  const h = Math.floor(min / 60), mm = min % 60;
  return h ? `${h}시간${mm ? ` ${mm}분` : ""}` : `${mm}분`;
}

/** 「9시간 53분을」 · 「35초를」 — 받침 있는 글자 뒤 을, 없으면 를 */
function eul(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  const batchim = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  return `${word}${batchim ? "을" : "를"}`;
}

/** 공유율을 사람 말로 — 도달 100명당 1번꼴 · 1,000명당 4번꼴. 공유가 없으면 null */
export function perReach(shares: Num, reach: Num): string | null {
  if (!isNum(shares) || !isNum(reach) || reach <= 0 || shares <= 0) return null;
  const per100 = (shares / reach) * 100;
  // 0.9% 도 「100명당 1번꼴」(Rev.4 견본) — 반올림해 1 이 되는 0.5 부터. 그 아래는 1,000명 단위로
  if (per100 >= 0.5) return `도달 100명당 ${Math.round(per100)}번꼴`;
  return `도달 1,000명당 ${Math.max(1, Math.round(per100 * 10))}번꼴`;
}

/** 7일차 → 14일차 늘어난 만큼 */
function delta(a: Num, b: Num, unit = "", digits = 0): { text: string; up: boolean } {
  if (!isNum(a) || !isNum(b)) return { text: "-", up: false };
  const d = digits ? one(b - a) : b - a;
  if (d === 0) return { text: "같음", up: false };
  const abs = digits ? p1(Math.abs(d)) : n(Math.abs(d));
  return { text: `${d > 0 ? "+" : "−"}${abs}${unit}`, up: d > 0 };
}

/** 두 비중이 「거의 같다」 — 3%p 안 */
const near = (a: Num, b: Num) => isNum(a) && isNum(b) && Math.abs(a - b) < 3;

export interface SpotText {
  watch: string;
  who: string | null;
  spread: string;
  timing: string | null;
  change: string | null;
  headline: string;
  story: string[];
  next: string[];
}

/** 카드마다 해석 한 줄 · 결론 · 「14일차에 볼 것」 — HTML 이 섞인 문자열(숫자만 들어가고 사람이 쓴 글은 없다) */
export function spotText(s: ReportSnapshot): SpotText {
  const x = spotNumbers(s);
  const store = esc(s.store.name);
  const b = (v: string) => `<b>${v}</b>`;
  const d14 = x.day === 14;

  // 얼마나 봤나
  const watchParts: string[] = [];
  if (isNum(x.reach) && isNum(x.views)) watchParts.push(`${b(`${n(x.reach)}명`)}에게 닿아 ${b(`${n(x.views)}번`)} 재생됐습니다.`);
  else if (isNum(x.views)) watchParts.push(`${b(`${n(x.views)}번`)} 재생됐습니다.`);
  const avgPart = isNum(x.avg_watch_sec) ? `한 번 볼 때 평균 ${b(`${p1(x.avg_watch_sec)}초`)}` : null;
  const totalPart = isNum(x.total_watch_ms) && x.total_watch_ms > 0 ? `모두 합치면 ${eul(watchText(x.total_watch_ms))} 봤습니다` : null;
  if (avgPart && totalPart) watchParts.push(`${avgPart}, ${totalPart}.`);
  else if (avgPart) watchParts.push(`${avgPart}입니다.`);
  else if (totalPart) watchParts.push(`${totalPart}.`);
  const watch = watchParts.join(" ");

  // 누구에게 닿았나
  let who: string | null = null;
  if (isNum(x.non_follower_pct) || isNum(x.age_18_34)) {
    if (d14 && x.d7 && (isNum(x.d7.non_follower_pct) || isNum(x.d7.age_18_34))) {
      const same = (!isNum(x.non_follower_pct) || near(x.non_follower_pct, x.d7.non_follower_pct)) && (!isNum(x.age_18_34) || near(x.age_18_34, x.d7.age_18_34));
      const both = isNum(x.non_follower_pct) && isNum(x.age_18_34);
      // 조사 — 「팔로워가 아닌 사람이」 · 「18~34세가」 · 둘이면 「…과 18~34세가」
      const names = both ? `${b("팔로워가 아닌 사람")}과 ${b("18~34세")}가` : isNum(x.non_follower_pct) ? `${b("팔로워가 아닌 사람")}이` : `${b("18~34세")}가`;
      who = same
        ? `${both ? "두 비중 모두" : "비중이"} 7일차와 거의 같습니다. 2주가 지나도 ${names} 중심이라는 점은 바뀌지 않았습니다.`
        : [
            isNum(x.non_follower_pct) && isNum(x.d7.non_follower_pct) ? `팔로워가 아닌 사람의 비중은 7일차 ${p1(x.d7.non_follower_pct)}%에서 ${b(`${p1(x.non_follower_pct)}%`)}가 됐습니다.` : null,
            isNum(x.age_18_34) && isNum(x.d7.age_18_34) ? `18~34세 비중은 7일차 ${p1(x.d7.age_18_34)}%에서 ${b(`${p1(x.age_18_34)}%`)}가 됐습니다.` : null,
          ].filter(Boolean).join(" ") || null;
    }
    if (!who) {
      const parts: string[] = [];
      if (isNum(x.non_follower_pct)) {
        const tenth = Math.round(x.non_follower_pct / 10);
        parts.push(tenth >= 1 && tenth <= 9
          ? `조회 10번 중 ${tenth}번은 ${b("우주라이크를 팔로우하지 않는 사람")}에게서 나왔습니다.`
          : `조회의 ${p1(x.non_follower_pct)}%가 ${b("우주라이크를 팔로우하지 않는 사람")}에게서 나왔습니다.`);
        if (x.non_follower_pct >= 50) parts.push("원래 우주라이크를 보던 사람 밖으로 퍼졌다는 뜻입니다.");
      }
      if (isNum(x.age_18_34)) parts.push(`도달한 사람의 ${p1(x.age_18_34)}%는 18~34세였습니다.`);
      who = parts.join(" ");
    }
  }

  // 얼마나 퍼졌나
  const spreadParts: string[] = [];
  if (isNum(x.reach_ratio) && isNum(x.followers)) {
    spreadParts.push(x.reach_ratio >= 1
      ? `우주라이크 팔로워 수의 ${b(`${p1(x.reach_ratio)}배`)}에 닿았습니다.`
      : `도달 ${n(x.reach!)}명은 우주라이크 팔로워 수(${n(x.followers)}명)의 ${b(`${Math.round((x.reach! / x.followers) * 100)}%`)} 규모입니다.`);
  }
  if (d14 && x.d7 && isNum(x.shares) && isNum(x.d7.shares)) {
    const more = x.shares - x.d7.shares;
    const rateWord = isNum(x.share_rate) && isNum(x.d7.share_rate)
      ? (x.share_rate === x.d7.share_rate ? `${p1(x.share_rate)}%로 그대로입니다` : `${p1(x.d7.share_rate)}%에서 ${p1(x.share_rate)}%가 됐습니다`)
      : null;
    spreadParts.push(`공유는 ${b(`${n(x.shares)}회`)}로 ${more > 0 ? `7일차보다 ${n(more)}회 늘었${rateWord ? "고" : "습니다"}` : `7일차와 같${rateWord ? "고" : "습니다"}`}${rateWord ? `, 공유율은 ${rateWord}` : ""}.`);
  } else if (isNum(x.shares)) {
    const per = perReach(x.shares, x.reach);
    spreadParts.push(x.shares > 0
      ? `공유 ${b(`${n(x.shares)}회`)}는 영상을 본 사람이 다른 사람에게 직접 보낸 횟수${per ? `로, ${per}입니다` : "입니다"}.`
      : "공유는 아직 없었습니다.");
  }
  if (isNum(x.saved)) spreadParts.push(d14 ? `저장은 ${b(`${n(x.saved)}회`)}였습니다.` : `나중에 다시 보려고 담아 둔 저장은 ${b(`${n(x.saved)}회`)}였습니다.`);
  const spread = spreadParts.join(" ");

  // 언제 쌓였나 (7일차)
  let timing: string | null = null;
  const v1 = x.series.find((p) => p.day === 1)?.views ?? null, v7 = x.series.find((p) => p.day === 7)?.views ?? null;
  if (!d14 && isNum(x.first_day_pct) && isNum(v1) && isNum(v7)) {
    const rest = v7 - v1;
    timing = `7일 조회수의 ${b(`${p1(x.first_day_pct)}%`)}가 첫날 나왔고, 나머지 ${b(`${n(rest)}회`)}는 2~7일에 쌓였습니다.` +
      (rest >= v1 && v1 > 0 ? " 첫날 뒤 6일 동안에도 첫날만큼의 조회가 더 붙었습니다." : "");
  }

  // 7일차 이후 달라진 것 (14일차)
  let change: string | null = null;
  const v14 = x.series.find((p) => p.day === 14)?.views ?? null;
  if (d14 && isNum(v7) && isNum(v14)) {
    const more = v14 - v7;
    const fw = x.first_week_pct;
    const head = isNum(fw) ? (fw >= 50 ? `조회의 대부분(${b(`${p1(fw)}%`)})은 첫 주에 나왔습니다.` : `조회의 ${b(`${p1(fw)}%`)}가 첫 주에, 나머지는 2주차에 나왔습니다.`) : "";
    const tail = more > 0
      ? (isNum(fw) && fw >= 50 ? ` 2주차에는 속도가 줄었지만 멈추지 않고 ${b(`${n(more)}회`)}가 더 붙었습니다.` : ` 2주차에 조회 ${b(`${n(more)}회`)}가 더 붙었습니다.`)
      : " 2주차에는 조회가 더 늘지 않았습니다.";
    change = (head + tail).trim();
  }

  // 정리
  const big = isNum(x.reach_ratio) && x.reach_ratio >= 1;
  const headline = big
    ? `${d14 ? "2주 동안 " : ""}팔로워의 <em>${p1(x.reach_ratio!)}배</em>, ${n(x.reach!)}명에게 닿았습니다`
    : isNum(x.reach) ? `${d14 ? "2주 동안 " : ""}<em>${n(x.reach)}명</em>에게 닿았습니다` : `${d14 ? "2주 동안의" : "게시 7일차"} 성과입니다`;
  const story: string[] = [];
  story.push(d14 ? `${store}만 담은 단독 릴스의 게시 14일차, 마지막 성과입니다.` : `${store}만 담은 단독 릴스의 게시 7일차 성과입니다.`);
  if (isNum(x.reach) && isNum(x.views)) {
    let line = `${d14 ? "2주" : "7일"} 동안 ${b(`${n(x.reach)}명`)}에게 닿아 ${b(`${n(x.views)}번`)} 재생됐습니다.`;
    if (d14 && x.d7 && isNum(x.d7.reach_ratio) && isNum(x.reach_ratio)) line += ` 팔로워 대비 도달은 7일차 ${p1(x.d7.reach_ratio)}배에서 ${b(`${p1(x.reach_ratio)}배`)}${x.reach_ratio > x.d7.reach_ratio ? "로 올랐습니다" : "입니다"}.`;
    else if (big && isNum(x.followers)) line += ` 닿은 사람 수가 우주라이크 팔로워 ${n(x.followers)}명의 ${b(`${p1(x.reach_ratio!)}배`)}입니다.`;
    story.push(line);
  }
  if (d14 && isNum(x.first_week_pct) && isNum(v7) && isNum(v14)) {
    const more = v14 - v7, moreReach = x.d7 && isNum(x.d7.reach) && isNum(x.reach) ? x.reach - x.d7.reach : null;
    story.push(`조회의 ${p1(x.first_week_pct)}%는 첫 주에 나왔습니다.` + (more > 0 ? ` 2주차에는 조회 ${n(more)}회${isNum(moreReach) && moreReach > 0 ? `, 도달 ${n(moreReach)}명` : ""}이 더해졌습니다.` : ""));
  }
  if (isNum(x.non_follower_pct) || isNum(x.age_18_34)) {
    const lead = d14 ? (x.d7 && near(x.non_follower_pct, x.d7.non_follower_pct) ? "보는 사람은 7일차와 같았습니다. " : "") : (big ? "그만큼 팔로워 밖으로 나갔습니다. " : "");
    const a = isNum(x.non_follower_pct) ? `조회의 ${b(`${p1(x.non_follower_pct)}%`)}가 우주라이크를 팔로우하지 않는 사람에게서 나왔${isNum(x.age_18_34) ? "고" : "습니다."}` : "";
    const c = isNum(x.age_18_34) ? `${a ? ", " : ""}도달한 사람의 ${p1(x.age_18_34)}%는 18~34세였습니다.` : "";
    story.push(lead + a + c);
  }
  const acts = [isNum(x.shares) ? `공유 ${n(x.shares)}회` : null, isNum(x.saved) ? `저장 ${n(x.saved)}회` : null, isNum(x.comments) ? `댓글 ${n(x.comments)}회` : null].filter(Boolean) as string[];
  if (acts.length) {
    const any = (x.shares ?? 0) + (x.saved ?? 0) + (x.comments ?? 0) > 0;
    if (!any) story.push("공유 · 저장 · 댓글은 아직 남지 않았습니다.");
    else {
      const per = perReach(x.shares, x.reach);
      const rateLine = isNum(x.share_rate)
        ? (d14 && x.d7 && isNum(x.d7.share_rate)
          ? `, 공유율은 ${b(`${p1(x.share_rate)}%`)}로 ${x.share_rate === x.d7.share_rate ? "7일차와 같습니다" : `7일차 ${p1(x.d7.share_rate)}%에서 바뀌었습니다`}`
          : `, 공유율은 ${b(`${p1(x.share_rate)}%`)}${per ? `로 ${per}입니다` : "입니다"}`)
        : "";
      story.push(`${d14 ? "" : "보는 데서 끝나지 않은 경우도 있었습니다. "}${acts.join(", ")}가 ${rateLine ? `남았고${rateLine}.` : "남았습니다."}`);
    }
  }
  if (!d14 && isNum(x.first_day_pct)) {
    const fd = x.first_day_pct;
    story.push(fd >= 40 && fd <= 60 ? "조회의 절반은 첫날에, 나머지 절반은 그 뒤 6일 동안 나왔습니다."
      : fd > 60 ? `조회의 ${p1(fd)}%가 첫날에 나왔습니다.` : `첫날 조회는 ${p1(fd)}%였고, 나머지는 그 뒤 6일 동안 쌓였습니다.`);
  }
  if (d14) story.push("이번 릴스의 성과 보고는 이 리포트로 마칩니다.");

  const next = d14 ? [] : [
    "2주차에도 조회가 더 쌓이는지",
    ...(isNum(x.reach_ratio) ? [`팔로워 대비 도달 ${b(`${p1(x.reach_ratio)}배`)}가 얼마나 올라가는지`] : []),
    ...(isNum(x.share_rate) ? [`공유율 ${b(`${p1(x.share_rate)}%`)}가 그대로 가는지`] : []),
  ];
  return { watch, who, spread, timing, change, headline, story, next };
}

/** 한 줄 요약 — 리포트 목록 · 카톡 미리보기 설명. 태그 없이 */
export function spotSummary(s: ReportSnapshot): string {
  return `${s.store.name} 스팟 릴스 게시 ${spotDayOf(s)}일차 — ${spotText(s).headline.replace(/<[^>]+>/g, "")}`;
}

/** 파일 이름 — 미리보기 띠의 PNG · HTML 저장 */
export function spotFilename(r: StoreReport): string {
  const x = spotNumbers(r.snapshot);
  return `${r.snapshot.store.name}_스팟릴스리포트_${x.day}일차_${(x.measured_at ?? "").replace(/-/g, "")}`.replace(/[\\/:*?"<>|\s]+/g, "_");
}

// ─────────────────────────────────────────── HTML

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** PNG 장 나누기 — 1장 표지 · 2장 카드 · 3장 숫자 전부와 정리 (reportDownload.ts) */
export const SPOT_PNG_PAGES = [
  { no: 1, ids: ["s-head", "s-post"] },
  { no: 2, ids: ["s-watch", "s-change", "s-who", "s-spread", "s-time"] },
  { no: 3, ids: ["s-all", "s-pitch", "s-next", "s-foot"] },
];
export const SPOT_BODY_TAG = "<body data-spot-report>";

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--navy:#0C1030;--navy3:#1B2150;--pri:#312E81;--acc:#6366F1;--peri:#A5B0FC;--soft:#EEF1FF;--soft2:#F6F7FF;--gold:#E1B53E;
--ink:#191F28;--tx:#4E5968;--sub:#6B7684;--line:#E7E9EF;--bg:#F1F2F7;--me:#4B47C4;color-scheme:light}
body{background:var(--bg);color:var(--ink);line-height:1.55;-webkit-font-smoothing:antialiased;
font-family:"Pretendard",-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;
-webkit-text-size-adjust:100%;word-break:keep-all;overflow-wrap:break-word;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.wrap{max-width:640px;margin:0 auto;padding:0 0 32px}
.bar{background:#fff;border-bottom:1px solid var(--line);padding:13px 16px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:13.5px;font-weight:700;letter-spacing:-.2px}
.dot{width:14px;height:14px;border-radius:50%;background:var(--acc);flex:none}
.bar span{color:var(--sub);font-weight:600}
.in{padding:0 16px}
.head{padding:18px 4px}
.head .store{display:inline-block;font-size:12px;font-weight:700;color:var(--me);background:var(--soft);padding:4px 10px;border-radius:999px}
.head h1{font-size:21px;font-weight:800;letter-spacing:-.6px;line-height:1.4;margin-top:10px}
.head .sub{margin-top:4px;font-size:13px;color:var(--sub)}
.card{background:#fff;border-radius:16px;margin-bottom:12px;overflow:hidden}
.pad{padding:20px}
.card h2{font-size:13px;font-weight:700;color:var(--sub);margin-bottom:14px;letter-spacing:-.1px}
.post .shot{display:block;width:100%;max-height:520px;object-fit:cover;background:var(--soft2)}
.post .cap{font-size:13.5px;color:var(--tx);white-space:pre-line;line-height:1.7}
.post a{display:inline-block;margin-top:12px;font-size:13px;font-weight:700;color:var(--me);text-decoration:none}
.note{margin-top:12px;font-size:12px;color:var(--sub);line-height:1.6}
.keys{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.key{background:var(--soft2);border-radius:12px;padding:14px 14px 12px}
.key .k{font-size:13px;font-weight:700;color:var(--tx)}
.key .v{margin-top:4px;font-size:28px;font-weight:800;letter-spacing:-.8px;font-variant-numeric:tabular-nums;white-space:nowrap}
.key .v small{font-size:14px;font-weight:600;color:var(--sub);margin-left:2px;letter-spacing:0}
.key .s{margin-top:2px;font-size:11.5px;color:var(--sub);line-height:1.5}
.key.hl{background:var(--soft)}
.key.hl .v{color:var(--me)}
.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.tile{background:var(--soft2);border-radius:10px;padding:10px 12px}
.tile .k{font-size:12px;color:var(--tx)}
.tile .v{margin-top:1px;font-size:16px;font-weight:800;letter-spacing:-.3px;font-variant-numeric:tabular-nums}
.cmp{background:var(--soft2);border-radius:12px;padding:16px;margin-bottom:10px}
.cmp .hd{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:var(--sub);margin-bottom:12px}
.cmp .hd b{color:var(--ink);font-size:13px}
.row{display:grid;grid-template-columns:44px 1fr 64px;align-items:center;gap:10px;margin-bottom:8px}
.row:last-child{margin-bottom:0}
.row .lb{font-size:12.5px;color:var(--tx)}
.row.me .lb{font-weight:700;color:var(--ink)}
.bg{height:8px;background:#E3E6F0;border-radius:4px;overflow:hidden}
.bg i{display:block;height:100%;background:#C3C8D6;border-radius:4px}
.row.me .bg i{background:var(--acc)}
.row .nm{text-align:right;font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--sub)}
.row.me .nm{color:var(--me);font-weight:800}
.read{margin-top:12px;font-size:13.5px;line-height:1.75;color:var(--tx)}
.read b{color:var(--ink)}
.keys+.read{margin-top:14px}
table.chg{width:100%;border-collapse:collapse;font-size:14px;margin-top:4px}
.chg th{font-size:11.5px;color:var(--sub);font-weight:600;text-align:right;padding-bottom:9px;white-space:nowrap}
.chg th:first-child{text-align:left}
.chg td{padding:11px 0;border-top:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.chg td:first-child{text-align:left;font-weight:600}
.chg td.up{color:var(--me);font-weight:700}
.chg td.flat{color:var(--sub)}
.pitch{background:linear-gradient(165deg,var(--navy3),var(--navy));color:#fff;border-radius:16px;margin-bottom:12px}
.pitch .pad{padding:24px 20px}
.pitch .lead{font-size:12.5px;color:var(--peri);font-weight:600;margin-bottom:10px}
.pitch h2{font-size:19px;font-weight:800;letter-spacing:-.5px;line-height:1.5;color:#fff;margin:0}
.pitch h2 em{font-style:normal;color:var(--gold)}
.pitch p{margin-top:12px;font-size:14px;line-height:1.8;color:#C9CDEA}
.pitch p b{color:#fff}
.close{background:var(--soft);border-radius:12px;padding:16px 18px;margin-bottom:12px;font-size:13.5px;line-height:1.8;color:var(--tx)}
.close .lt{font-size:12.5px;font-weight:700;color:var(--me);margin-bottom:6px}
.close ul{list-style:none}
.close li{position:relative;padding-left:14px}
.close li::before{content:"·";position:absolute;left:2px;color:var(--me);font-weight:800}
.close b{color:var(--ink)}
.foot{padding:6px 4px 0;font-size:12px;color:var(--sub);line-height:1.7}
@media (max-width:420px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.key .v{font-size:24px}}
@media print{body{background:#fff}.card,.pitch,.close{break-inside:avoid}}
`;

const key = (k: string, v: string, unit: string, sub: string, hl = false) =>
  `<div class="key${hl ? " hl" : ""}"><div class="k">${k}</div><div class="v">${v}<small>${unit}</small></div><div class="s">${sub}</div></div>`;
const tile = (k: string, v: string) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
function bars(title: string, unit: string, rows: { lb: string; v: number; me?: boolean }[]): string {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return `<div class="cmp"><div class="hd"><b>${title}</b><span>${unit}</span></div>` +
    rows.map((r) => `<div class="row${r.me ? " me" : ""}"><div class="lb">${r.lb}</div><div class="bg"><i style="width:${p1((r.v / max) * 100)}%"></i></div><div class="nm">${n(r.v)}</div></div>`).join("") +
    `</div>`;
}
const card = (id: string, title: string, body: string) => `<section class="card" id="${id}"><div class="pad"><h2>${title}</h2>${body}</div></section>`;

/**
 * 리포트 한 장(HTML) — 스크립트 없이 다 그려진 문서. 미리보기 띠 · 열람 비콘은 부르는 쪽이 붙인다(reportPage.ts).
 * `img` 는 표지 그림 주소를 화면용으로 바꾸는 함수(메타 CDN 은 우리 /api/img 를 거친다).
 */
export function spotReportHtml(r: StoreReport, opts: { img?: (url: string) => string; headTags?: string } = {}): string {
  const s = r.snapshot;
  const x = spotNumbers(s);
  const t = spotText(s);
  const rd = s.report_data?.available ? s.report_data : null;
  const name = esc(s.store.name);
  const d14 = x.day === 14;
  const parts: string[] = [];

  parts.push(`<div class="bar"><i class="dot"></i>우주라이크 <span>· 스팟 제작 리포트</span></div>`);
  parts.push(`<div class="in">`);
  parts.push(`<header class="head" id="s-head"><div class="store">${name}</div><h1>「${name}」 스팟 릴스</h1>` +
    `<div class="sub">${dot(x.posted_at)} 게시 · ${dot(x.measured_at)} 측정 (게시 ${x.day}일차)</div></header>`);

  // 1장 — 릴스 표지 · 캡션 · 인스타그램 링크
  const cover = s.post.cover_url ? (opts.img ? opts.img(s.post.cover_url) : s.post.cover_url) : "";
  const caption = (rd?.post?.caption ?? s.post.caption ?? "").trim();
  const link = rd?.post?.permalink ?? s.post.permalink ?? "";
  parts.push(`<section class="card post" id="s-post">${cover ? `<img class="shot" src="${esc(cover)}" alt="${name} 스팟 릴스 표지">` : ""}<div class="pad">` +
    (caption ? `<div class="cap">${esc(caption.length > 280 ? `${caption.slice(0, 280)}…` : caption)}</div>` : "") +
    (/^https?:\/\//i.test(link) ? `<a href="${esc(link)}">인스타그램에서 보기 →</a>` : "") + `</div></section>`);

  // 얼마나 봤나
  parts.push(card("s-watch", "얼마나 봤나",
    `<div class="keys">${key("조회수", isNum(x.views) ? n(x.views) : "-", "회", "릴스가 재생된 횟수", true)}` +
    `${key("반응 수", isNum(x.interactions) ? n(x.interactions) : "-", "회", "좋아요 · 저장 · 공유 · 댓글을 합친 수")}</div>` +
    (t.watch ? `<p class="read">${t.watch}</p>` : "")));

  // 14일차 — 7일차 이후 달라진 것
  if (d14 && x.d7) {
    const v = (d: number) => x.series.find((p) => p.day === d)?.views;
    const rows = [1, 7, 14].flatMap((d) => (isNum(v(d)) ? [{ lb: `${d}일`, v: v(d) as number, me: d === 14 }] : []));
    const tr = (k: string, a: Num, b: Num, unit = "", digits = 0) => {
      const fmt = (q: Num) => (isNum(q) ? `${digits ? p1(q) : n(q)}${unit}` : "-");
      const dl = delta(a, b, unit, digits);
      return `<tr><td>${k}</td><td>${fmt(a)}</td><td>${fmt(b)}</td><td class="${dl.up ? "up" : "flat"}">${dl.text}</td></tr>`;
    };
    const table = `<table class="chg"><thead><tr><th></th><th>7일차</th><th>14일차</th><th>늘어난 만큼</th></tr></thead><tbody>` +
      tr("조회수", x.d7.views, x.views) + tr("도달", x.d7.reach, x.reach) + tr("반응 수", x.d7.interactions, x.interactions) +
      tr("공유", x.d7.shares, x.shares) + tr("저장", x.d7.saved, x.saved) +
      (isNum(x.d7.reach_ratio) || isNum(x.reach_ratio) ? tr("팔로워 대비 도달", x.d7.reach_ratio, x.reach_ratio, "배", 1) : "") +
      tr("공유율", x.d7.share_rate, x.share_rate, "%", 1) + `</tbody></table>`;
    parts.push(card("s-change", "7일차 이후 달라진 것", (rows.length >= 2 ? bars("조회수", "회", rows) : "") + table + (t.change ? `<p class="read">${t.change}</p>` : "")));
  }

  // 누구에게 닿았나 — 손 입력이 있을 때만
  if (t.who) {
    const was = (v: Num | undefined) => (d14 && isNum(v) ? ` · 7일차 ${p1(v)}%` : "");
    const keys = [
      isNum(x.non_follower_pct) ? key("팔로워가 아닌 사람", p1(x.non_follower_pct), "%", d14 ? `조회 기준${was(x.d7?.non_follower_pct)}` : "조회 중 우주라이크를 팔로우하지 않는 사람의 비중", true) : "",
      isNum(x.age_18_34) ? key("18~34세", p1(x.age_18_34), "%", d14 ? `도달 기준${was(x.d7?.age_18_34)}` : "도달한 사람 중 비중", !isNum(x.non_follower_pct)) : "",
    ].join("");
    parts.push(card("s-who", "누구에게 닿았나", `<div class="keys">${keys}</div><p class="read">${t.who}</p>`));
  }

  // 얼마나 퍼졌나
  {
    const top = isNum(x.followers) && isNum(x.reach)
      ? bars("팔로워 수와 도달", "명", [{ lb: "팔로워", v: x.followers }, { lb: "도달", v: x.reach, me: true }])
      : "";
    const keys = [
      isNum(x.reach_ratio) ? key("팔로워 대비 도달", p1(x.reach_ratio), "배", `도달 ${n(x.reach!)}명 ÷ 팔로워 ${n(x.followers!)}명`, true) : "",
      isNum(x.share_rate) ? key("공유율", p1(x.share_rate), "%", `공유 ${n(x.shares!)}회 ÷ 도달 ${n(x.reach!)}명`, !isNum(x.reach_ratio)) : "",
    ].join("");
    parts.push(card("s-spread", "얼마나 퍼졌나", top + (keys ? `<div class="keys">${keys}</div>` : "") + (t.spread ? `<p class="read">${t.spread}</p>` : "") +
      (x.followers_on ? `<p class="note">팔로워 수는 ${dot(x.followers_on)} 기준 우주라이크 계정 값입니다.</p>` : "")));
  }

  // 7일차 — 언제 쌓였나 (1일 · 7일 두 점이 있어야)
  if (!d14) {
    const pts = x.series.filter((p) => p.day === 1 || p.day === 7);
    const vRows = pts.flatMap((p) => (isNum(p.views) ? [{ lb: `${p.day}일`, v: p.views, me: p.day === 7 }] : []));
    const iRows = pts.flatMap((p) => (isNum(p.interactions) ? [{ lb: `${p.day}일`, v: p.interactions, me: p.day === 7 }] : []));
    if (vRows.length >= 2) parts.push(card("s-time", "언제 쌓였나", bars("조회수", "회", vRows) + (iRows.length >= 2 ? bars("반응 수", "회", iRows) : "") + (t.timing ? `<p class="read">${t.timing}</p>` : "")));
  }

  // 숫자 전부
  const tiles = [
    isNum(x.reach) ? tile("도달", `${n(x.reach)}명`) : "",
    isNum(x.shares) ? tile("공유", `${n(x.shares)}회`) : "",
    isNum(x.saved) ? tile("저장", `${n(x.saved)}회`) : "",
    isNum(x.likes) ? tile("좋아요", `${n(x.likes)}회`) : "",
    isNum(x.comments) ? tile("댓글", `${n(x.comments)}회`) : "",
    isNum(x.avg_watch_sec) ? tile("평균 시청 시간", `${p1(x.avg_watch_sec)}초`) : "",
    isNum(x.total_watch_ms) ? tile("총 시청 시간", watchText(x.total_watch_ms)) : "",
    isNum(x.age_18_34) ? tile("18~34세 비중", `${p1(x.age_18_34)}%`) : "",
    isNum(x.non_follower_pct) ? tile("팔로워 아님", `${p1(x.non_follower_pct)}%`) : "",
  ].join("");
  parts.push(card("s-all", "숫자 전부", `<div class="tiles">${tiles}</div><p class="note">${dot(x.measured_at)} 기준 인스타그램 수치예요.</p>`));

  // 정리
  parts.push(`<section class="pitch" id="s-pitch"><div class="pad"><div class="lead">이번 편이 알려준 것</div><h2>${t.headline}</h2>${t.story.map((p) => `<p>${p}</p>`).join("")}</div></section>`);
  if (t.next.length) parts.push(`<section class="close" id="s-next"><div class="lt">14일차 리포트에서 이어서 볼 것</div><ul>${t.next.map((l) => `<li>${l}</li>`).join("")}</ul></section>`);
  parts.push(`<footer class="foot" id="s-foot">위 수치는 모두 인스타그램 안에서 일어난 일입니다. 실제 방문·매출로 이어졌는지는 저희 지표로 알 수 없습니다.<br>우주라이크</footer>`);
  parts.push(`</div>`);

  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${name} 스팟 릴스 리포트 (${x.day}일차)</title>\n${opts.headTags ?? ""}\n<style>${CSS}</style></head>\n` +
    `${SPOT_BODY_TAG}\n<div class="wrap">${parts.join("\n")}</div>\n</body></html>`;
}
