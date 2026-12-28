import type { Card, Deck, DeckType } from "./deck";

/**
 * 캡션 초안 — 아윤이 기준으로 고른 게시물 3개의 형식(1223).
 *   캠페인 · 이달의 쿠폰 = 연말 기획전(DhPqgJGDOX-) / 혜택 = 이번 주 팝업(DbnMYuIERE5) / 매장 소개 = 동성로 디저트 카페(DaxENIFkZ5X)
 * 앞 두세 줄은 정해진 문장 틀이다. 올리기 전에 사람이 다듬는다.
 */

/** 받침에 맞는 조사 */
export function josa(w: string, a: string, b: string): string {
  const c = w.trim().slice(-1).charCodeAt(0) - 44032;
  return w + (c >= 0 && c < 11172 ? (c % 28 ? a : b) : b);
}
const st = (s?: string) => (s ?? "").replace(/[[\]]/g, "").trim();

const HOOKS: Record<DeckType, ((t: string) => string)[]> = {
  camp: [(t) => `${t}, 어디서 할지 고민이라면? 🥂`, (t) => `${t} 장소를 아직 못 정했다면 주목✨`, (t) => `${josa(t, "을", "를")} 앞두고 있다면 여기부터 보세요 👀`],
  pop: [(t) => `이번 주 그냥 지나치기 아까운 ${t}🍰`, (t) => `이번 주말에 꼭 ${/팝업/.test(t) ? "가봐야" : "챙겨야"} 할 ${t}✨`, (t) => `곧 끝나서 더 아쉬운 ${t} 👀`],
  shop: [(t) => `${josa(t, "을", "를")} 찾고 있다면 주목✨`, (t) => `${t}, 여기 어때요? 💖`, (t) => `${t} 하면 떠오르는 곳 👀`],
  month: [(t) => `${t}, 어디서 먹을지 고민이라면? 🍚`, (t) => `${t} 고민, 이번 달 쿠폰으로 해결해요✨`],
  notice: [],
};
export const hookCount = (t: DeckType) => HOOKS[t].length;
const TOPIC: Record<DeckType, string> = { camp: "이번 모임", pop: "팝업들", shop: "가볼 만한 맛집", month: "이번 달 점심", notice: "" };
export const topicHint: Record<DeckType, string> = { camp: "예: 연말 모임", pop: "예: 팝업들", shop: "예: 특별한 디저트 카페", month: "예: 경북대 앞 점심", notice: "" };

const deal = (c: Card) => (st(c.b) ? `${st(c.b)}${st(c.c) ? ` (${st(c.c)})` : ""}` : "");

export function captionOf(d: Deck): string {
  const o: string[] = [];
  const P = d.cards.filter((c) => c.k === "장소");
  const M = d.cards.filter((c) => c.k === "메뉴");
  const cv = d.cards.find((c) => c.k === "표지");
  const code = d.cards.find((c) => c.k === "쿠폰 코드");
  const t = st(d.topic) || TOPIC[d.type];
  const nm = st(d.name) || "기획전";
  const hooks = HOOKS[d.type];
  const hook = hooks.length ? hooks[Math.abs(d.hook) % hooks.length](t) : "";
  const opt = (s: string) => (s ? [s] : []);

  if (d.type === "pop") {
    o.push(hook, "");
    const names = P.map((c) => st(c.name)).filter(Boolean);
    if (names.length > 1) o.push(`${names[0]}부터 ${names[names.length - 1]}까지`);
    o.push(P.length || d.topic.includes("팝업") ? "저장해두고 놓치기 전에 방문해보세요!" : "저장해두고 기간 안에 챙겨보세요!", "_", "");
    const g = new Map<string, Card[]>();
    for (const c of P) { const a = st(c.addr); g.set(a, [...(g.get(a) ?? []), c]); }
    for (const [a, list] of g) o.push(...opt(a && `📍 ${a}`), ...list.map((c) => [st(c.name) + (st(c.date) ? ` (${st(c.date)})` : ""), c.tk ? deal(c) : ""].filter(Boolean).join(" ")), "");
    // 허브에서 온 혜택 — 제목, 기간, 내용, 조건, 장소
    for (const c of d.cards) if (c.k === "혜택") o.push(...opt(st(c.t1) && `✔️ ${st(c.t1)}`), ...opt(st(c.date) && `기간 ${st(c.date)}`), ...opt(st(c.body)), ...opt(st(c.c) && `조건 ${st(c.c)}`), ...opt(st(c.who) && `대상 ${st(c.who)}`), ...opt(st(c.addr) && `📍 ${st(c.addr)}`), "");
  } else if (d.type === "shop") {
    o.push(hook, ...opt(st(P[0]?.name) && `비주얼부터 맛까지 완벽한 ${josa(st(P[0]?.name), "을", "를")} 소개할게요! 💖`), "", "_", "");
    for (const c of P) o.push(...opt(st(c.name) && `【 ${st(c.name)} 】`), ...opt(st(c.addr) && `📍${st(c.addr)}`), ...opt(st(c.hours) && `⏰${st(c.hours)}`), ...opt(st(c.body)), "");
    for (const c of M) o.push(...opt(st(c.name) && `✔️ ${st(c.name)}`), ...opt(st(c.g1)), ...opt(st(c.g2)), "");
  } else if (d.type === "notice") {
    o.push(...opt(st(cv?.t1)), ...opt(st(cv?.t2)), "");
    for (const c of d.cards) if (c.k === "공지 내용") o.push(...opt(st(c.t1) && `📌 ${st(c.t1)}`), ...opt(st(c.body)), "");
    o.push("궁금한 점은 DM으로 편하게 물어봐 주세요!");
  } else {
    o.push(hook, "가까운 맛집부터 특별한 혜택까지",
      d.type === "camp" ? `${josa(t, "을", "를")} 더욱 풍성하게 만들어 줄 우주라이크 ${josa(nm, "을", "를")} 만나보세요!` : "이번 달에만 쓸 수 있는 우주라이크 쿠폰을 만나보세요!", "");
    for (const c of P) o.push(...opt(st(c.name) && `📍 ${st(c.name)}${st(c.addr) ? ` | ${st(c.addr)}` : ""}`), ...opt(st(c.date)), ...opt(c.tk ? deal(c) : ""), "");
    if (code) o.push(...opt(st(code.b) && `✨🎁 ${nm} 쿠폰 코드: ${st(code.b)} 🎁✨`), ...opt(st(code.c) && `기간 ${st(code.c)}`), "우주라이크 앱에 이 코드를 입력하고 참여 매장 쿠폰을 받아가세요!");
    else o.push("우주라이크 앱에서 이번 달 쿠폰을 받아가세요!");
  }
  return o.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
