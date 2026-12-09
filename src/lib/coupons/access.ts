/**
 * 쿠폰 코드 발급(Aether › 쿠폰) — 정한 사람만 (1209).
 *
 * 재무 탭(`@/lib/finance/access`)처럼 부서 권한이 아니라 **계정 아이디(username)** 로 가른다.
 * 화면은 메뉴만 숨기고, 실제로 막는 건 백엔드(dashboard/admin_issue_codes.py COUPON_CODE_ISSUERS)다.
 * 두 명단은 같아야 한다 — 한쪽만 고치면 메뉴는 보이는데 403 이 나거나, 그 반대가 된다.
 */
// 서지 = 계정 아이디 "Suyeon"(표시 이름 「서지」). 아이디는 소문자로 비교한다.
export const COUPON_CODE_ISSUERS = ["minyeol", "jaemin", "minchan", "ayun", "suyeon"] as const;

export function canIssueCouponCodes(username: string | null | undefined): boolean {
  if (!username) return false;
  return (COUPON_CODE_ISSUERS as readonly string[]).includes(username.trim().toLowerCase());
}
