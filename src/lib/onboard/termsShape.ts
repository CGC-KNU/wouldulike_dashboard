/** 약관 판(v4 · v5)이 함께 쓰는 모양과 날짜 표기 */
export interface Article { no: string; title: string; body: string[] }
/** 개시일 하나로 이 계약의 날짜가 전부 결정된다. */
export interface Schedule {
  starts_on: string;      // 개시일 — contract.ts startsOnAfter
  min_term_to: string;    // 최소 이용기간(1개월) 만료일
  campaign_due: string;   // 캠페인 편입 이행기한 = 개시일 + 60일
}
export interface Check { id: string; text: (s: Schedule) => string; article: string }
export const kdate = (s: string) => { const [y, m, d] = s.split("-"); return `${y}년 ${Number(m)}월 ${Number(d)}일`; };
/** 약관 원문의 **굵게** 표시를 화면용으로 자른다 — 홀수 번째 조각이 굵은 글자. 원문은 고치지 않는다(해시가 달라진다). */
export const boldParts = (s: string): string[] => s.split("**");
/** 점주 안내문 — 입점 신청과 온보딩 완료 화면이 같은 파일을 연다. 약관을 올리면 PDF 와 terms 를 같이 바꾼다(다른 판에 동의한 매장에는 보이지 않는다). */
export const OWNER_GUIDE = { href: "/join/wouldulike-owner-guide.pdf", name: "우주라이크_점주_안내문.pdf", terms: "wouldulike.partner.terms.v5" };
