import { TERMS_V4, TERMS_VERSION, startsOnAfter, termsVersionOf, type TermsVersion } from "./contract";
import { stepStamp, stepStampOk, type OnboardPlan } from "./token";

/**
 * 이 매장이 **동의한 약관 판과 개시일.** 동의와 완료 사이에 약관이 바뀌거나 달이 넘어가도 처음 동의한 값을 쓴다.
 *
 * 동의할 때 서명한 쿠키(`ob_terms_{rid}`)로 심고, 완료와 화면이 읽는다. 동의 표식은 있는데 이 쿠키가 없으면
 * v5 배포 전에 동의한 매장이다 — v4 규칙 그대로 둔다.
 */
export const agreedCookie = (rid: number) => `ob_terms_${rid}`;
const step = (version: string, starts_on: string) => `terms:${version}:${starts_on}`;
export const agreedValue = (nonce: string, version: TermsVersion, starts_on: string) => `${version}|${starts_on}|${stepStamp(nonce, step(version, starts_on))}`;

export function agreedTerms(nonce: string, cookie: string | undefined, plan: OnboardPlan, today: string): { version: TermsVersion; starts_on: string } {
  const [version, starts_on, stamp] = (cookie ?? "").split("|");
  if (version === TERMS_VERSION && /^\d{4}-\d{2}-\d{2}$/.test(starts_on ?? "") && stepStampOk(nonce, step(version, starts_on), stamp)) return { version: termsVersionOf(version), starts_on };
  return { version: TERMS_V4, starts_on: startsOnAfter(today, plan, TERMS_V4) };
}
