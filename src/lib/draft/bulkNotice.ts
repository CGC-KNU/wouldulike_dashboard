import type { BulkKind } from "./homeTodo";

/**
 * 묶음 처리 알림(1226) — 여러 매장을 한 번에 처리하면 슬랙 글이 매장마다 나가 채널이 묻혔다. 묶음 하나에 글 하나로 쓴다.
 * 누가는 서버가 찍는다. 매장 이름은 화면이 보낸 값이라 슬랙 문법(<!channel> 같은 부르기)이 먹지 않게 바꿔 적는다.
 */
export interface BulkNotice {
  kind: BulkKind;
  undo: boolean;
  /** 입금된 날 — 입금 확인일 때만 */
  paid_on?: string;
  /** 바뀐 매장 */
  stores: string[];
  /** 도중에 끊겨 처리됐는지 모르는 매장 */
  unsure: string[];
}

const MAX = 500;
const names = (v: unknown): string[] | null =>
  v === undefined ? [] : Array.isArray(v) && v.length <= MAX && v.every((x) => typeof x === "string" && x.trim()) ? v : null;

/** 요청 본문을 읽는다. 모양이 다르면 null */
export function parseBulkNotice(b: unknown): BulkNotice | null {
  const o = (b ?? {}) as Record<string, unknown>;
  const stores = names(o.stores), unsure = names(o.unsure);
  if ((o.kind !== "pay" && o.kind !== "kit") || !stores || !unsure || stores.length + unsure.length === 0) return null;
  if (o.paid_on !== undefined && !(typeof o.paid_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.paid_on))) return null;
  return { kind: o.kind, undo: o.undo === true, paid_on: o.paid_on as string | undefined, stores, unsure };
}

const LABEL: Record<BulkKind, { icon: string; name: string }> = { pay: { icon: ":moneybag:", name: "입금 확인" }, kit: { icon: ":package:", name: "포스터와 스티커 전달" } };
const esc = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 100).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function bulkNoticeText(n: BulkNotice, who: string): string {
  const { icon, name } = LABEL[n.kind];
  const title = `${n.undo ? ":leftwards_arrow_with_hook:" : icon} *${name}${n.undo ? " 취소" : ""}${n.stores.length ? ` ${n.stores.length}곳` : ""}*`;
  const head = [title, [n.paid_on && !n.undo ? n.paid_on : "", esc(who)].filter(Boolean).join(" · ")].join(" — ");
  return [head, ...n.stores.map((s) => `· ${esc(s)}`), ...(n.unsure.length ? [`:warning: 도중에 끊겨 확인이 필요한 곳: ${n.unsure.map(esc).join(", ")}`] : [])].join("\n");
}
