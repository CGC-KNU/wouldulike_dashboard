/**
 * Probe 에이전트(Probe › 홈 › 맡긴 일) — 한 사람만 쓴다.
 *
 * 쿠폰 코드 발급(`@/lib/coupons/access`)처럼 부서 권한이 아니라 **계정 아이디(username)** 로 가른다.
 * 여기서는 메뉴를 숨기고 요청을 안 보낼 뿐이고, 실제로 막는 건 백엔드(probe/agent_api.py)다.
 */
export const PROBE_AGENT_USERS = ["minchan"] as const;

export function canUseProbeAgent(username: string | null | undefined): boolean {
  if (!username) return false;
  return (PROBE_AGENT_USERS as readonly string[]).includes(username.trim().toLowerCase());
}
