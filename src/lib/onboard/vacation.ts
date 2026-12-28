/**
 * 약관에서 **방학을 다루는 두 가지 값** — 바꿀 곳은 여기뿐이다. 문장·개시일·캠페인 기한이 전부 따라간다.
 * 12/28 민열님 확정: 방학 0원은 1·2월과 7·8월, 월 1회 배너와 60일 캠페인은 방학에도 지킨다.
 *   · SUMMER_FREE          true = 7·8월도 이용료 0원(여름 가입은 9월 1일 개시), false = 1·2월만
 *   · PROMISE_IN_VACATION  true = 월 1회 배너와 60일 캠페인을 방학에도 센다, false = 방학은 빼고 센다
 *
 * 방학 달은 청구 규칙(`lib/draft/types.ts` isVacationMonth)과 **같아야 한다.** 다르면 약관은 0원인데 청구가 나간다 —
 * tests/onboardTerms.test.ts 가 두 곳을 견준다. v5 로 동의한 매장이 생긴 뒤에는 이 값을 바꾸지 말고 약관 버전을 올린다.
 */
export interface VacationRule { SUMMER_FREE: boolean; PROMISE_IN_VACATION: boolean }
export const VACATION_RULE: VacationRule = { SUMMER_FREE: true, PROMISE_IN_VACATION: true };

export const isFreeMonth = (month: number, r: VacationRule = VACATION_RULE): boolean =>
  month === 1 || month === 2 || (r.SUMMER_FREE && (month === 7 || month === 8));

/** 약관 문장에 끼워 넣는 말. 조사까지 통째로 둔다 — 조각을 이어 붙이면 한쪽 문장이 어색해진다. */
export function vacationWords(r: VacationRule = VACATION_RULE) {
  return r.SUMMER_FREE ? {
    months: "1월·2월·7월·8월", monthsPaired: "1월·2월과 7월·8월", short: "1·2월과 7·8월",
    resumeDate: "3월 1일 또는 9월 1일", restart: "3월 1일과 9월 1일부터 각각", payAgain: "3월분과 9월분부터 각각", firstShare: "3월분 또는 9월분",
    resumeIn: "3월과 9월에", resumeShort: "3월·9월", tellBy: "2월 말일이나 8월 말일까지",
  } : {
    months: "1월·2월", monthsPaired: "1월·2월", short: "1·2월",
    resumeDate: "3월 1일", restart: "3월 1일부터", payAgain: "3월분부터", firstShare: "3월분",
    resumeIn: "3월에", resumeShort: "3월", tellBy: "2월 말일까지",
  };
}
