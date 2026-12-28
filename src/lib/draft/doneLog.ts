import { shortName, TEAM } from "../teamroad";
import type { StoreOps } from "./types";

/**
 * 매장 할 일을 **누가 끝냈는지** (1228 민열님) — 매장 담당자 칸을 없애고 세일즈팀이 함께 보면서, 끝낸 사람을 매장 활동 기록에 남긴다.
 * 종류 이름은 여섯 자까지(백엔드 Activity.kind). 금액은 적지 않는다. 파트너 화면에는 이 종류가 나가지 않는다(백엔드 partner_home 의 OUTWARD).
 */
export type DoneWhat = "pay" | "kit" | "fill";
export const DONE_KIND: Record<DoneWhat, string> = { pay: "입금확인", kit: "전달완료", fill: "빈칸채움" };
export const UNDO_KIND: Record<Exclude<DoneWhat, "fill">, string> = { pay: "입금취소", kit: "전달취소" };
const LABEL: Record<DoneWhat, string> = { pay: "입금 확인", kit: "포스터와 스티커 전달", fill: "빈 칸 채우기" };

export interface DoneNote { kind: string; body: string }
export const payNote = (undo = false): DoneNote => (undo ? { kind: UNDO_KIND.pay, body: "입금 확인을 되돌렸습니다" } : { kind: DONE_KIND.pay, body: "입금을 확인했습니다" });

/** 비어 있으면 할 일로 서는 칸(blockers.ts) */
const FILL: [keyof StoreOps, string][] = [["monthly_fee", "월 이용료를 적었습니다"], ["contract_started_on", "계약 시작일을 적었습니다"], ["biz_no", "사업자번호를 적었습니다"], ["contract_returned_at", "계약서를 받았다고 적었습니다"]];

/** 매장 운영값을 고친 것 중 할 일이 끝난 것(또는 되돌린 것). 값이 그대로면 아무것도 남기지 않는다 */
export function doneNotes(before: StoreOps | null, after: StoreOps, body: Partial<StoreOps>): DoneNote[] {
  const out: DoneNote[] = [];
  if ("kit_delivered" in body && Boolean(before?.kit_delivered) !== Boolean(after.kit_delivered)) out.push(after.kit_delivered ? { kind: DONE_KIND.kit, body: "포스터와 스티커를 전달했습니다" } : { kind: UNDO_KIND.kit, body: "포스터와 스티커 전달을 되돌렸습니다" });
  if ("billing" in body && (before?.billing === "PAID") !== (after.billing === "PAID")) out.push(payNote(after.billing !== "PAID"));
  for (const [k, text] of FILL) if (k in body && !before?.[k] && after[k]) out.push({ kind: DONE_KIND.fill, body: text });
  if ("invoice" in body && before?.invoice === "NO_REPLY" && after.invoice !== "NO_REPLY") out.push({ kind: DONE_KIND.fill, body: "계산서 회신을 정리했습니다" });
  return out;
}

export interface DoneRow { target_type?: string; target_id: string; kind: string; body?: string; author: string; created_at: string }
const WHAT = new Map<string, { what: DoneWhat; undo: boolean }>([
  ...(Object.entries(DONE_KIND) as [DoneWhat, string][]).map(([what, k]) => [k, { what, undo: false }] as const),
  ...(Object.entries(UNDO_KIND) as [DoneWhat, string][]).map(([what, k]) => [k, { what, undo: true }] as const),
]);
export const isDoneKind = (k: string) => WHAT.has(k);
/** 한국 날짜 */
export const kstDay = (iso: string) => { const t = Date.parse(iso); return Number.isNaN(t) ? "" : new Date(t + 9 * 3600e3).toISOString().slice(0, 10); };

/**
 * 그날 끝난 매장 일을 사람과 종류로 묶는다. 매장 수로 센다. 뒤에 되돌린 것은 뺀다.
 * 둘이 동시에 눌러 기록이 두 줄이면 먼저 끝낸 사람으로 적는다. 빈 칸 채우기는 칸(body)마다 다른 일이다.
 */
export function doneToday(rows: DoneRow[], day: string): { who: string; label: string; n: number }[] {
  const first = new Map<string, { who: string; what: DoneWhat; rid: string }>();
  for (const r of [...rows].filter((x) => (x.target_type ?? "store") === "store" && isDoneKind(x.kind) && kstDay(x.created_at) === day).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const { what, undo } = WHAT.get(r.kind)!, key = `${r.target_id}:${what}:${what === "fill" ? r.body : ""}`;
    if (undo) first.delete(key);
    else if (!first.has(key)) first.set(key, { who: shortName(r.author), what, rid: r.target_id });
  }
  const sum = new Map<string, { who: string; label: string; rids: Set<string> }>();
  for (const { who, what, rid } of first.values()) { const k = `${who}:${what}`, g = sum.get(k) ?? { who, label: LABEL[what], rids: new Set<string>() }; g.rids.add(rid); sum.set(k, g); }
  return [...sum.values()].map(({ who, label, rids }) => ({ who, label, n: rids.size }));
}

/** 매장 일을 「내 차례」에서 함께 보는 사람 — 세일즈팀. 민열님과 다른 팀에게는 개인 일로 올리지 않는다 */
export const sharesStoreTodos = (name: string) => TEAM.sal.p.includes(name);
