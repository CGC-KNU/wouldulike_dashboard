/**
 * 허브 데이터 읽기 · 쓰기 — 한 파일에 모은다 (1209 민열님: 「일단 세틀라이트에 붙여」).
 *
 * 수집 · 추출 · 2차 검증은 아직 민열님 맥의 hub(로컬)에서 돈다. 매 바퀴 끝에 hub_sync.py 가 게시 가능한 항목 스냅샷을
 * 백엔드(AdminConfig hub:items)에 올리고, 이 화면은 그걸 읽는다 — 맥이 꺼져 있어도 마지막 상태가 보인다(16:53 민열님).
 * 승인 · 반려 · 고치기는 백엔드에 쌓이고, 다음 바퀴에 hub 가 가져가 로컬 DB 에 반영한다.
 * 세기(s · sl) · 층(lv · where)은 hub 쪽 hub_view.py 가 붙여서 올린다.
 */

export type HubLevel = "nation" | "region" | "campus" | "dept";
export type HubStatus = "예정" | "접수중" | "마감임박" | "상시" | "마감" | "미상";

/** hub.py items 한 줄 + hub_view.decorate 가 붙인 칸 */
export interface HubItem {
  id: number;
  account: string;
  school: string | null;
  org: string | null;
  provider: string | null;
  title: string | null;
  benefit: string | null;
  audience: string | null;
  verify_method: string | null;
  how_to: string | null;
  topic: string | null;
  benefit_type: string | null;
  period_type: string | null;
  apply_from: string | null;
  apply_until: string | null;
  quota: string | null;
  deadline_raw: string | null;
  evidence: string | null;
  source_url: string | null;
  review_state: "auto" | "pending" | "approved" | "rejected" | string;
  created_at: string | null;
  layer: string | null;
  scope: string | null;
  useful: number | null;
  oneliner: string | null;
  trust: number | null;
  verify_note: string | null;
  group_key: string | null;
  status: HubStatus;
  dday: number | null;
  // hub_view.decorate
  s: number;
  sl: string;
  lv: HubLevel;
  where: string;
  one: string;
  // 백엔드가 덧입힘 — 스냅샷 뒤에 화면에서 누른 것
  reviewed_by?: string | null;
  fix_note?: string | null;
  // 백엔드가 읽을 때마다 센다(1211) — 앱 공개 읽기(/api/hub/app/items/)와 같은 정렬 점수 · 같은 「대상」 글
  /** 정렬 점수: 우리 매장 1000 + 혜택 세기 s, 마감 3일 이내면 s 에 +9(그 등급 구간 위끝까지만). 클수록 위 */
  rank?: number;
  /** 오늘(KST) 기준 마감까지 남은 날 — 스냅샷 dday 는 올린 때 기준이라 낡는다 */
  days_left?: number | null;
  urgent?: boolean;
  /** 카드 「대상」 줄 — 원문에 없으면 「원문에 없음」 */
  audience_label?: string;
}

export interface HubFeed {
  items: HubItem[];
  /** hub 가 마지막으로 올린 시각(ISO) — 맥이 꺼져 있으면 여기서 멈춘다 */
  synced_at: string | null;
  /** 계정 → 프로필 사진 data URL */
  logos: Record<string, string>;
}

/** 스냅샷 전체. 못 읽으면 null */
export async function loadHub(): Promise<HubFeed | null> {
  try {
    const r = await fetch("/api/hub/items", { cache: "no-store" });
    if (!r.ok) return null;
    const d = await r.json();
    return { items: d.items ?? [], synced_at: d.synced_at ?? null, logos: d.logos ?? {} };
  } catch {
    return null;
  }
}

/** 승인 · 반려(사유) · 고치기(무엇이 틀렸나 메모). 누른 사람은 백엔드가 토큰으로 남긴다 */
export async function reviewItem(id: number, action: "approve" | "reject" | "fix", reason?: string): Promise<boolean> {
  try {
    const r = await fetch("/api/hub/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, reason }) });
    return r.ok;
  } catch {
    return false;
  }
}
