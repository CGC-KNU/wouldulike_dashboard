/**
 * Probe 메뉴 묶음 (1130 민찬: 「운영 / 지표」 12칸 → 대상별 5칸).
 *
 * 화면(탭 키)은 하나도 바꾸지 않는다 — 사이드바에는 묶음만 두고, 묶음 안의 화면은 본문 위 작은 탭으로 고른다.
 * 그래서 `?tab=probe-app` 같은 옛 주소 · 슬랙 링크 · onGo("probe-quality") 는 그대로 그 화면을 연다.
 *
 * - 홈: 오늘 할 일 + 맡긴 일(쓰는 사람에게만 보인다) + 정합성 점검 (홈 첫 칸이 정합성이라 메뉴에 따로 둘 필요가 없다)
 * - 매장: 매장 단위로 보는 화면
 * - 사용자: "누가 얼마나 쓰나" — 웹은 GA4 웹이라 앱과 섞지 않고 안쪽 탭으로만 가른다
 * - 이벤트: 기간을 정해 돌리는 캠페인
 */
export interface ProbeGroup {
  key: string;
  label: string;
  /** 사이드바 아이콘 (ToolShell NAV_ICON 키) */
  icon: string;
  /** 첫 화면이 사이드바에서 누르면 열리는 곳 */
  items: { tab: string; label: string }[];
}

export const PROBE_GROUPS: ProbeGroup[] = [
  { key: "probe-g-home", label: "홈", icon: "probe-home", items: [
    { tab: "probe-home", label: "오늘 할 일" },
    { tab: "probe-agent", label: "맡긴 일" },
    { tab: "probe-quality", label: "정합성 점검" },
  ] },
  { key: "probe-g-store", label: "매장", icon: "probe-g-store", items: [
    { tab: "probe-metrics", label: "지표" },
    { tab: "probe-qr", label: "QR" },
    { tab: "probe-reports", label: "리포트" },
  ] },
  { key: "probe-g-users", label: "사용자", icon: "probe-g-users", items: [
    { tab: "probe-live", label: "실시간" },
    { tab: "probe-app", label: "앱" },
    { tab: "probe-web", label: "웹" },
    { tab: "probe-signups", label: "신규 유입" },
    { tab: "probe-errors", label: "앱 에러" },
  ] },
  { key: "probe-g-insta", label: "인스타", icon: "probe-insta", items: [
    { tab: "probe-insta", label: "인스타 추이" },
  ] },
  { key: "probe-g-events", label: "이벤트", icon: "probe-mileage", items: [
    { tab: "probe-mileage", label: "마일리지 추첨" },
    { tab: "probe-surveys", label: "설문 조사" },
  ] },
];

/** 권한으로 빠진 화면은 묶음에서도 빼고, 다 빠진 묶음은 숨긴다. */
export function probeGroups(available: Set<string>): ProbeGroup[] {
  return PROBE_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => available.has(i.tab)) }))
    .filter((g) => g.items.length > 0);
}

export function probeGroupOf(tab: string, groups: ProbeGroup[] = PROBE_GROUPS): ProbeGroup | undefined {
  return groups.find((g) => g.items.some((i) => i.tab === tab));
}
