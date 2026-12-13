/**
 * 세틀라이트 툴 레지스트리 — 런처·셸·슬랙 링크가 같은 정의를 본다.
 *
 * 아이콘은 `00_레퍼런스_네이밍/툴_아이콘` 원본(SVG, 단색 선 하나)을 `public/satellite/` 에 복사한 것이다.
 * 슬랙은 채널 **이름**으로 연결한다 (`app_redirect?channel=`). 워크스페이스에 로그인돼 있으면 열린다.
 * 채널 ID 를 아는 곳은 ID 를 우선한다. 지금은 초안이라 링크만 두고, 실제 연동(알림·수집)은 뒤에 붙인다.
 */

export type ToolKey = "papillon" | "astro" | "hubble" | "aether" | "probe" | "castor" | "atlas" | "orbit" | "libra";

export interface ToolMeta {
  key: ToolKey;
  name: string;
  subtitle: string;
  description: string;
  /** 주로 쓰는 사람. 런처 카드에 보인다. */
  users: string;
  slack: { channel: string; id?: string };
  icon: string; // /satellite/<key>.svg (선), /satellite/<key>_app.svg (앱판)
  /** hold = 사람이 오기 전까지 보류 (Castor: VE 영입 후 재검토, 민열님 0911) */
  status: "live" | "draft" | "external" | "hold";
}

export const TOOLS: Record<ToolKey, ToolMeta> = {
  papillon: {
    key: "papillon",
    name: "Papillon",
    subtitle: "마케팅",
    description: "협찬 캘린더 · 콘텐츠 칸반 · 인스타 에디터 · 발행 · 성과",
    users: "아윤 · 윤지 · 채린",
    slack: { channel: "sat-papillon" },
    icon: "/satellite/papillon.svg",
    status: "live",
  },
  astro: {
    key: "astro",
    name: "Astro",
    subtitle: "영업",
    description: "매장 현황 · 입점 후보 파이프라인 · 입금·계산서 · 쿠폰·스탬프",
    users: "준영 · 정환 · 윤지",
    slack: { channel: "sat-astro-세일즈", id: "C0BPP3ACEUA" },
    icon: "/satellite/astro.svg",
    // 0914부터 가동 중. 매장·후보·입금·자료실·스팟이 전부 백엔드(astro 앱) DB 에 들어갔다 —
    // 임시 저장소로 떨어지지 않으니 더 이상 '초안'이 아니다.
    status: "live",
  },
  probe: {
    key: "probe",
    name: "Probe",
    subtitle: "데이터",
    description: "매장 지표 · 앱 지표 · 데이터 정합성 점검",
    users: "민찬",
    slack: { channel: "sat-probe" },
    icon: "/satellite/probe.svg",
    status: "live",
  },
  hubble: {
    key: "hubble",
    name: "Hubble V2",
    subtitle: "파트너 탐색",
    description: "전국 대학가 지도 · 정문 1km 매장 · 적합도 · 후보 추가",
    users: "민희 · 수연",
    slack: { channel: "sat-astro-세일즈", id: "C0BPP3ACEUA" },
    icon: "/satellite/hubble.svg",
    status: "live", // 1010 민열님 「개발 시작」 — 공공 인허가 원장 · 지도 첫판
  },
  castor: {
    key: "castor",
    name: "Castor",
    subtitle: "앱 구조",
    description: "앱 화면 지도 · 흐름 · 계측 · 변경 보드",
    users: "민열 · Claude(대시보드) · 재민(앱 연결)",
    slack: { channel: "sat-castor" },
    icon: "/satellite/castor.svg",
    status: "live", // 1008 민열님: 0~2단계 착수 — 보류 해제
  },
  // 1011 민열님: 여러 팀이 걸친 큰 일 현황판. 런처에선 도구 줄이 아니라 맨 위 카드로 뜬다.
  orbit: {
    key: "orbit",
    name: "Orbit",
    subtitle: "큰 일 현황",
    description: "여러 팀이 걸친 큰 일 · 4단계 보드 · 슬랙 소식",
    users: "전원",
    slack: { channel: "general" },
    icon: "/satellite/orbit.svg",
    status: "live",
  },
  // 0919 민열님: 6번째 자리는 툴이 아니라 회사 — ABOUT WOULDULIKE. 팀 내부용.
  // Atlas 는 지금 서 있는 곳(조직·미션·연혁), Polaris 는 가는 곳(메인의 우주선).
  atlas: {
    key: "atlas",
    name: "Atlas",
    subtitle: "About",
    description: "조직도 · 미션 · Satellite · 연혁 — ABOUT WOULDULIKE",
    users: "전원",
    slack: { channel: "garage", id: "C0BUFD89S3S" },
    icon: "/satellite/atlas.svg",
    status: "live",
  },
  aether: {
    key: "aether",
    name: "Houston",
    subtitle: "관제·운영",
    description: "푸시알림 · 식당알림 · 재무 · 관리자 설정",
    users: "재민",
    slack: { channel: "code-119" },
    icon: "/satellite/aether.svg",
    status: "live",
  },
  libra: {
    key: "libra",
    name: "Libra",
    subtitle: "비서",
    description: "슬랙 Q&A 봇 · ?현황 · ?매장 · 아침 브리핑",
    users: "전원",
    slack: { channel: "sat-libra", id: "C0BPP3E2GJE" },
    icon: "/satellite/libra.svg",
    status: "external",
  },
};

/** 런처에 보이는 순서. 제작 순서(Papillon→Astro→Probe→Castor)와 같다. */
export const TOOL_ORDER: ToolKey[] = ["papillon", "astro", "hubble", "probe", "castor", "aether", "orbit", "atlas", "libra"];

export function slackUrl(t: ToolMeta): string {
  return t.slack.id
    ? `https://slack.com/app_redirect?channel=${t.slack.id}`
    : `https://slack.com/app_redirect?channel=${encodeURIComponent(t.slack.channel)}`;
}

/** 팀 세일즈 시트. 공개 CSV export 가 열려 있어 읽기는 인증 없이 된다 (2026-08-30 확인). */
export const SALES_SHEET = {
  id: "16iayAaXC33xm2xQnWHBQ-grpNI2SL8-vm968bZtcu-s",
  tabs: {
    현황: 0,
    신규: 1286917822,
    후보: 1257471984,        // 영남대 후보 실측
    후보계명: 1535766239,     // 계명대 후보 실측 (0913 추가)
    계약: 1602074817,
  },
  url(gid: number) {
    return `https://docs.google.com/spreadsheets/d/${this.id}/edit#gid=${gid}`;
  },
  csv(gid: number) {
    return `https://docs.google.com/spreadsheets/d/${this.id}/export?format=csv&gid=${gid}`;
  },
} as const;
