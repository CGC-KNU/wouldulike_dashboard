import { add, mon, TEAM, type Item, type Road, type St, type TeamKey } from "./teamroad";

/** 미리보기(ASTRO_PREVIEW)와 시험에서만 쓰는 지어낸 로드맵. 실제 일 · 방향 · 날짜 · 매장은 적지 않는다. */
export function sampleRoad(today: string): Road {
  const w = mon(today), d = (k: number) => add(w, k);
  const it = (id: string, team: TeamKey, t: string, who: string[], s: number | null, e: number | null, fix: boolean, st: St, flow: string, more: Partial<Item> = {}): Item =>
    ({ id, team, t, who, s: s === null ? "" : d(s), e: e === null ? "" : d(e), fix, st, note: "", dep: [], flow, ...more });
  const src = { label: "예시 슬랙 글", url: "https://example.slack.com/archives/C000/p000" };
  return {
    rev: 1, me: { name: "민열", boss: true, preview: true }, baby: true,
    items: [
      it("lead-01", "lead", "예시 화면 먼저 그려 보기", [TEAM.lead.p[0]], 0, 2, true, "doing", "f1"),
      it("the-01", "the", "예시 소개글 두 번째 안", ["서연"], -2, 2, true, "doing", "f2", { src }),
      it("the-02", "the", "예시 카드 세 장 만들기", ["아윤", "희진"], 9, 20, false, "todo", "f2", { dep: ["the-01"] }),
      it("the-03", "the", "예시 촬영 날 정하기", [], null, null, false, "todo", "f3"),
      it("mer-01", "sal", "예시 안내문 돌리기", ["준영"], 7, 32, true, "todo", "f3", { src, diff: { text: "끝 다음 주", url: src.url } }),
      it("mer-02", "sal", "예시 모임 자리 잡기", ["수연"], 3, 10, false, "block", "f1", { note: "답을 기다리는 중", dep: ["lead-01"] }),
      it("mer-03", "sal", "예시 표 정리", ["서지"], -6, -2, true, "done", "f3"),
      it("fab-01", "dev", "예시 버튼 고치기", ["민찬"], -3, 0, true, "doing", "f1", { src }),
      it("fab-02", "dev", "예시 설계 초안", ["성수"], 1, 14, false, "doing", ""),
      it("fab-03", "dev", "예시 점검표 만들기", ["성수", "민찬"], null, null, false, "todo", "", { req: true }),
    ],
    flows: [{ id: "f1", t: "예시 첫 화면을 바꾼다", e: d(18), fix: true }, { id: "f2", t: "예시 소식을 매주 낸다", e: "", fix: false }, { id: "f3", t: "예시 봄 행사를 준비한다", e: d(63), fix: false }],
    goals: {}, dir: { all: "예시 방향 한 문장이 이 자리에 크게 보인다", lead: "예시로 적은 민열 방향", the: "예시로 적은 마케팅 방향", sal: "예시로 적은 세일즈 방향", dev: "" },
    appr: [{ id: "ap-1", who: "수연", why: "다른 팀 일정이 밀림", text: "예시 모임은 한 주 뒤가 좋겠어요", sum: "끝을 한 주 뒤로", item: "mer-02", src }], appr_n: 1,
    log: [{ n: 1, at: Date.parse(`${today}T01:00:00Z`), who: "서연", kind: "item", key: "the-01", text: "「예시 소개글 두 번째 안」 할 일에서 하는 중으로", before: { st: "todo" }, after: { st: "doing" }, src }],
    marks: [{ d: d(30), t: "예시 행사 날" }], pins: [{ t: "예시 앱 기능", d: d(18), fix: true, flow: "f1" }, { t: "예시 다음 기능", d: d(40), fix: false, flow: "f3" }],
  };
}
