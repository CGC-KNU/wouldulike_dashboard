import { planLabel } from "./types";

/**
 * 활동 기록 한 줄을 사람이 읽는 말로 (1223).
 *
 * 온보딩은 동의·등록 원본을 활동 기록 body 에 JSON 그대로 남긴다(records.ts — 장부 사본이라 저장 모양은 바꾸지 않는다).
 * 그걸 화면이 그대로 찍어 영업 홈과 매장 상세에 전화번호·IP 가 든 원문이 보였다. 화면에는 이 함수로만 적는다.
 */
const LABEL: Record<string, string> = {
  링크발급: "온보딩 링크를 냈습니다",
  계약동의: "파트너가 계약에 동의했습니다",
  온보딩완료: "파트너가 등록을 마쳤습니다",
  온보딩수정: "파트너가 등록 내용을 고쳤습니다",
};

export function activityText(a: { kind: string; body: string }): string {
  const raw = (a.body ?? "").trim();
  // 「지금 값 유지」는 사람이 읽는 줄 아래에 기계가 읽는 JSON 한 줄이 붙는다(reconcile.ts keepBody) — 그 줄만 뗀다
  if (a.kind === "온보딩값유지") return raw.replace(/\n\{[^\n]*\}$/, "");
  if (!raw.startsWith("{")) return a.body;
  let rec: Record<string, unknown>;
  try { rec = JSON.parse(raw) as Record<string, unknown>; } catch {
    // 잘린 JSON 도 원문은 보이지 않게 한다. 온보딩 기록이 아니면 사람이 쓴 글일 수 있으니 그대로 둔다.
    return LABEL[a.kind] ?? a.body;
  }
  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  const plan = typeof rec.plan === "string" && rec.plan ? planLabel(rec.plan === "PREMIUM" ? "CONTENT" : rec.plan) : "";
  return [name, LABEL[a.kind] ?? "시스템 기록", plan].filter(Boolean).join(" · ");
}
