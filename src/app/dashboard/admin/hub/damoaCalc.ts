/** 허브 「다모아」(1218) 메모 — 설계 근거 · 확인할 것 · 고민할 것(백엔드 hub:damoa). 순수 함수라 tests/hubDamoa.test.ts 가 돌린다. */
export type NoteSec = "basis" | "check" | "think";
export interface DamoaNote {
  id: string; sec: NoteSec; title: string; body: string; status: "open" | "decided"; decision: string;
  source: string; url: string; where: string; by: "human" | "auto"; author: string; created: string; updated: string;
}
export interface DamoaDoc { rev: number; updated_at: string | null; notes: DamoaNote[] }

/** 열린 것 먼저 → 최근에 고친 것 먼저. 근거는 올린 순서 그대로 */
export function sortNotes(notes: DamoaNote[], sec: NoteSec): DamoaNote[] {
  const rows = notes.filter((n) => n.sec === sec);
  if (sec === "basis") return rows;
  return rows.map((n, k) => ({ n, k })).sort((a, b) => Number(a.n.status === "decided") - Number(b.n.status === "decided") || b.n.updated.localeCompare(a.n.updated) || a.k - b.k).map((x) => x.n);
}
export const openCount = (notes: DamoaNote[]) => notes.filter((n) => n.sec !== "basis" && n.status === "open").length;
/** 「2026-12-18」 → 「12/18」 */
export const dayShort = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : iso);
/** 갱신 시각(ISO) → 「12/18 13:40」(한국 시간) */
export function atShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3600000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}
/** 결정 글 속 주소를 떼어 링크로 그릴 수 있게 — [글, 주소, 글 …] */
export function splitUrls(text: string): { text: string; url: boolean }[] {
  return text.split(/(https?:\/\/[^\s)]+)/).filter(Boolean).map((t) => ({ text: t, url: /^https?:\/\//.test(t) }));
}
