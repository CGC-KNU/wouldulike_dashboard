import { FOUNDERS, GROUPS } from "../atlas";
import { reportPermalink } from "./reportPage";
import type { StoreInsight } from "./insights";
import type { StoreReport } from "./types";

/**
 * 게시 14일차 #ops-partner 메시지 — **14일차에 나가는 알림은 이것 하나다** (민찬 1008 「합쳐줘」).
 *
 * 전에는 같은 날 두 개가 갔다: 백엔드 partner_content_alerts 의 「14일 경과 — 인사이트 보고 부탁드립니다」(영업 담당 호출)와
 * 이 자동 초안 알림(#259). 백엔드는 이제 올라간 날 알림만 보내고, 그쪽에 있던 콘텐츠 · 올라간 때 · 담당자 호출을 여기로 옮겼다.
 * 제작 담당 줄은 옮겼다가 뺐다(민찬 1009 「제작 담당은 지우자」).
 */

/**
 * 이름 → 슬랙 멤버 ID — 팀 명단(atlas.ts, users.list 실측)에서 찾는다. 「민찬」처럼 성을 빼고 써도 한 사람에게만 맞으면 그 사람.
 * 못 찾거나 여럿이 맞으면 null — 그때는 이름 글자로 나간다(엉뚱한 사람을 부르지 않는다).
 */
export function slackIdOf(name: string): string | null {
  const people = [...FOUNDERS, ...GROUPS.flatMap((g) => g.people)].filter((p) => p.slack);
  const exact = people.find((p) => p.name === name);
  if (exact) return exact.slack!;
  const given = [...new Map(people.filter((p) => p.name.slice(1) === name).map((p) => [p.name, p])).values()];
  return given.length === 1 ? given[0].slack! : null;
}

/**
 * 부를 사람 — 슬랙 멤버 ID(U…/W…)는 그대로, 이름은 팀 명단에서 ID 를 찾아 **진짜 멘션**으로(1008 — 「@로 태그 가능해?」).
 * 기본은 백엔드 partner_content 와 같은 「준영,서지,민찬」. 바꾸려면 GitHub 저장소 변수 SLACK_PARTNER_REPORTERS(워크플로 헤더로 온다).
 * 슬랙 서식 글자(< > & | !)가 든 항목은 버린다 — 「<!channel>」 같은 걸로 채널 전체를 부르지 않게.
 */
export function reporterMentions(raw: string = process.env.SLACK_PARTNER_REPORTERS ?? "준영,서지,민찬"): string {
  return raw.split(",").map((x) => x.trim()).filter((x) => x && x.length <= 40 && !/[<>&|!]/.test(x))
    .map((r) => { const id = /^[UWB][A-Z0-9]{6,}$/.test(r) ? r : slackIdOf(r); return id ? `<@${id}>` : r; }).join(" ");
}

/** 올라간 때 — KST 「M/D HH:mm」(백엔드 알림과 같은 꼴). 시각이 없는 날짜만 오면 「M/D」. */
export function postedKst(v: string | null | undefined): string | null {
  if (!v) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(v);
  const d = new Date(dateOnly ? `${v}T00:00:00+09:00` : v);
  if (Number.isNaN(d.getTime())) return null;
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const md = `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
  return dateOnly ? md : `${md} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}

export function draftMessage(r: StoreReport, origin: string, mentions: string = reporterMentions()): string {
  const insta = reportPermalink(r);
  const post = r.snapshot.post;
  const when = postedKst(post.posted_at ?? r.snapshot.report_data?.post?.posted_at);
  return [
    `:memo: *매장 리포트 초안* — ${r.snapshot.store.name || "매장"}`,
    `• ${r.title || r.id}`,
    "• 게시 14일차 자동 작성",
    ...(post.topic ? [`• 콘텐츠  ${post.topic}`] : []),
    ...(when ? [`• 올라간 때  ${when}`] : []),
    `${mentions ? `${mentions} — ` : ""}*초안에 인스타 지표 입력을 진행해 주세요.*`,
    ...(insta ? [`• 인스타 게시물 <${insta}|인스타그램에서 보기>`] : []),
    `• 세틀라이트 리포트 <${origin}/dashboard/admin?tab=probe-reports&open=${encodeURIComponent(r.id)}|리포트 열기>`,
  ].join("\n");
}

/**
 * 스팟 제작 릴스 리포트 초안(1210) — 7일차 · 14일차. 부르는 사람은 그 스팟 건 담당(없으면 기본 목록).
 * 링크는 Astro 스팟 제작의 그 건 — 손 입력(팔로워 아님 · 18~34세)과 승인이 거기 있다.
 */
export function spotDraftMessage(r: StoreReport, origin: string, mentions: string): string {
  const insta = reportPermalink(r);
  const when = postedKst(r.snapshot.post.posted_at ?? r.snapshot.report_data?.post?.posted_at);
  const day = r.snapshot.spot?.day ?? 7;
  const job = r.snapshot.spot?.job_id ?? "";
  return [
    `:clapper: *스팟 릴스 리포트 초안* — ${r.snapshot.store.name || "매장"}`,
    `• 게시 ${day}일차 자동 작성`,
    ...(when ? [`• 올라간 때  ${when}`] : []),
    `${mentions ? `${mentions} — ` : ""}*인스타 앱에서 「팔로워 아님」 · 18~34세 비중을 넣고 승인해 주세요.*`,
    ...(insta ? [`• 인스타 게시물 <${insta}|인스타그램에서 보기>`] : []),
    `• 미리보기 <${origin}/r/preview-${encodeURIComponent(r.id)}|리포트 보기>`,
    `• Astro 스팟 제작 <${origin}/dashboard/admin?tab=astro-spots&open=${encodeURIComponent(job)}|이 건 열기>`,
  ].join("\n");
}

/**
 * 자동 초안이 **못 만든** 14일차 게시물(1028) — 매장은 잡혔는데 인스타 숫자를 못 읽어(성과 블라인드 · 수집 없음) 조용히 빠지던 것.
 * 10/13 한정쿠폰 8곳이 그렇게 빠져 1곳만 사람이 만들었다. 게시물(기획) 하나에 한 묶음 — 매장이 여럿이면 한 메시지에 모은다.
 * 날짜는 성과가 없으면 posted_at 도 비므로 Papillon 업로드 예정일(scheduled_date, KST)로 센다. 살아 있는 리포트가 있는 매장은 뺀다.
 *
 * 14일차 당일에는 알리지 않고 하루 기다린다(`graceDays`, 1209). 막 14일차가 된 게시물은 14일차 값이 아직 안 찍혔거나
 * 백엔드가 잠깐 못 읽었을 수 있는데, 다음 날 자동이 그대로 만든다 — 일공초밥(기획 92)이 18:29 실행에서 그렇게 「손으로」 알림만 받았다.
 */
export function manualTargets(insights: StoreInsight[], hasReport: (i: StoreInsight) => boolean, todayKst: string, minAge = 14, maxAge = 16, graceDays = 1) {
  const dayMs = 86_400_000;
  const ageOf = (i: StoreInsight) => i.age_days ?? (i.scheduled_date ? Math.round((Date.parse(todayKst) - Date.parse(i.scheduled_date)) / dayMs) : null);
  const byPlan = new Map<number, { plan_id: number; topic: string; scheduled_date: string | null; reason: string | null; stores: string[] }>();
  for (const i of insights) {
    if (i.available || (i.restaurant_id === null && i.matched_by !== "sponsor")) continue;
    const age = ageOf(i);
    if (age === null || age < minAge + graceDays || age > maxAge || hasReport(i)) continue;
    const g = byPlan.get(i.plan_id) ?? { plan_id: i.plan_id, topic: i.topic, scheduled_date: i.scheduled_date, reason: i.reason ?? null, stores: [] };
    if (!g.stores.includes(i.store)) g.stores.push(i.store);
    byPlan.set(i.plan_id, g);
  }
  return [...byPlan.values()];
}

export function manualMessage(m: ReturnType<typeof manualTargets>[number], origin: string, mentions: string = reporterMentions()): string {
  const when = postedKst(m.scheduled_date);
  return [
    `:warning: *매장 리포트 — 손으로 만들어 주세요* — ${m.stores.join(" · ")}`,
    ...(m.topic ? [`• 콘텐츠  ${m.topic}`] : []),
    ...(when ? [`• 올라간 날  ${when} (14일차 지남)`] : []),
    `• 자동 초안이 이 게시물의 인스타 숫자를 읽지 못해 만들지 않았습니다${m.reason ? ` — ${m.reason}` : ""}`,
    `${mentions ? `${mentions} — ` : ""}*세틀라이트 Probe 매장 리포트의 게시물 목록에서 만들어 주세요.*`,
    `• 세틀라이트 <${origin}/dashboard/admin?tab=probe-reports|게시물 목록 열기>`,
  ].join("\n");
}
