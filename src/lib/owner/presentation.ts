/**
 * 사장님에게 **청구서를 보여 줘도 되는 단계인가** (0924).
 *
 * 전에는 상태를 안 보고 입금일 유무만 봤다. 그래서 아직 우리 내부 품의 단계인 초안 금액이
 * 사장님 화면에 "대기" 칩과 함께 떴다 — 승인도 발행도 안 된 숫자다.
 * 국세청에 실제로 나간 뒤(발행 중·발행 완료)부터만 보여 준다. 그 전에는 금액을 말하지 않는다.
 */
export function invoiceVisible(invoice: { status?: string; paid_at?: unknown } | null | undefined): boolean {
  return !!invoice && (["ISSUING", "ISSUED"].includes(invoice.status ?? "") || !!invoice.paid_at);
}
/**
 * 리포트 탭 「월간 리포트」 카드의 상태 (앱 파트너 모드 · 웹 점주 리포트가 같이 쓴다).
 *
 * **받은 리포트가 있으면 그것이 먼저다(1129).** 전에는 계약 시작일(StoreOps.contract_started_on)이 비어 있으면
 * 리포트를 받았어도 「계약 시작일이 아직 등록되지 않았습니다」가 떴다 — 아래 목록엔 리포트가 있는데 위 카드가 없다고 말했다.
 * 계약 날수는 리포트가 아직 없을 때 「언제 오나」를 말하는 데만 쓴다.
 */
export function reportStatus(days: number | null, count: number | null) {
  const state = count !== null && count > 0 ? "available"
    : days === null ? "unknown_start" : days < 30 ? "collecting" : count === null ? "unavailable"
    : days > 45 ? "delayed" : "preparing";
  return { state, days_until_first: days === null ? null : Math.max(0, 30 - days), available_count: count };
}
