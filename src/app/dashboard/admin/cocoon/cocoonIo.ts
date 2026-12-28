import { loadImage } from "@/lib/cocoon/draw";
import { H, W, photoKey, type Deck, type PhotoData } from "@/lib/cocoon/deck";
import type { StoreInfo } from "@/lib/cocoon/auto";
import { campusOf } from "../campaign/campaignApi";

/** Cocoon 이 브라우저 · 서버와 주고받는 것 (1223). 서버는 읽기만 한다 — 이 파일에 쓰기 요청은 없다. */

/** 사진 파일 → 긴 변 2400 이하 JPEG. 위치 정보 같은 메타데이터도 여기서 떨어진다 */
export async function readPhoto(f: Blob, name = ""): Promise<{ key: string; photo: PhotoData; img: HTMLImageElement }> {
  const url = URL.createObjectURL(f);
  try {
    const i = await loadImage(url).catch(() => {
      throw new Error(/heic|heif/i.test(name + f.type) ? "아이폰 HEIC 사진은 이 브라우저에서 열리지 않습니다. JPG로 바꿔서 넣어 주세요." : "이 파일은 사진으로 열리지 않습니다.");
    });
    const m = Math.min(1, 2400 / Math.max(i.naturalWidth, i.naturalHeight)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(i.naturalWidth * m)); cv.height = Math.max(1, Math.round(i.naturalHeight * m));
    const x = cv.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(i, 0, 0, cv.width, cv.height);
    const d = cv.toDataURL("image/jpeg", 0.92);
    return { key: photoKey(d), photo: { d, w: cv.width, h: cv.height }, img: await loadImage(d) };
  } finally { URL.revokeObjectURL(url); }
}

const proxied = (u: string) => `/api/bannerlab/image-proxy?url=${encodeURIComponent(u)}`;
const infos = new Map<number, Promise<StoreInfo>>();
/** 세틀라이트 매장 상세에서 카드에 쓰는 칸만 추린다 — 나머지 칸(PIN 등)은 여기서 버린다. 사진은 S3 가 다른 주소에서 그리는 걸 막아 중계 주소로 준다 */
export function storeInfo(rid: number): Promise<StoreInfo> {
  const had = infos.get(rid);
  if (had) return had;
  const p = readStore(rid);
  infos.set(rid, p);
  p.catch(() => infos.delete(rid)); // 실패는 다음에 다시 읽는다
  return p;
}
async function readStore(rid: number): Promise<StoreInfo> {
  const res = await fetch(`/api/dashboard/restaurant?rid=${rid}`, { cache: "no-store" }).catch(() => null);
  if (!res) throw new Error("연결을 확인해 주세요.");
  if (res.status === 401 || res.status === 403) throw new Error("이 계정으로는 매장 정보를 볼 수 없습니다. 직접 적고 사진을 올려 주세요.");
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !j) throw new Error("매장 정보를 불러오지 못했습니다.");
  const t = (k: string) => (typeof j[k] === "string" ? (j[k] as string).trim() : "");
  return {
    rid, name: t("name"), address: t("address"), description: t("description"), menu: t("main_menu"), campus: t("campus") ? campusOf({ area: t("campus") }) : "",
    photos: (Array.isArray(j.s3_image_urls) ? j.s3_image_urls : []).filter((u): u is string => typeof u === "string" && u.startsWith("https://")).map(proxied),
  };
}
export type Read = Awaited<ReturnType<typeof readPhoto>>;
/** 카드 폭까지 몇 배로 늘어나는지 — 1.6배가 넘으면 흐릿하다 */
export const stretch = (p: PhotoData) => Math.max(W / p.w, H / p.h);
/** 등록 사진을 모두 읽어 큰 것부터. 못 읽은 사진은 뺀다 */
export async function bestPhotos(info: StoreInfo): Promise<Read[]> {
  const got = await Promise.all(info.photos.map((u) => fetchPhoto(u).then((b) => readPhoto(b)).catch(() => null)));
  return got.filter((x): x is Read => !!x).sort((a, b) => stretch(a.photo) - stretch(b.photo));
}
export async function fetchPhoto(url: string): Promise<Blob> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new Error("이 사진을 가져오지 못했습니다.");
  return res.blob();
}

/* ─────────────── 이 브라우저에 자동 저장 ─────────────── */

const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open("cocoon", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("work");
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const LATE = "cocoon.late";
/** 창을 닫는 순간에는 위 저장소가 끝까지 못 쓴다 — 사진을 뺀 글과 자리만 바로 적어 두고 다음에 열 때 합친다 */
export function keepLate(d: Deck) { try { localStorage.setItem(LATE, JSON.stringify({ ...d, photos: {} })); } catch { /* 저장 공간이 막힌 브라우저 */ } }
function late(kept: Deck | undefined): Deck | null {
  try {
    const d = JSON.parse(localStorage.getItem(LATE) ?? "null") as Deck | null;
    const has = d?.cards.every((c) => [c.photo, c.in2].every((p) => !p || kept?.photos?.[p.key]));
    return d && has ? { ...d, photos: kept?.photos ?? {} } : null;
  } catch { return null; }
}
export async function keepWork(d: Deck): Promise<void> {
  const b = await db();
  try { await new Promise<void>((ok, no) => { const t = b.transaction("work", "readwrite"); t.objectStore("work").put(d, "last"); t.oncomplete = () => { try { localStorage.removeItem(LATE); } catch { /* 위와 같음 */ } ok(); }; t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); } finally { b.close(); }
}
export async function lastWork(): Promise<unknown> {
  const b = await db();
  try { const kept = await new Promise<Deck | undefined>((ok, no) => { const g = b.transaction("work").objectStore("work").get("last"); g.onsuccess = () => ok(g.result); g.onerror = () => no(g.error); }); return late(kept) ?? kept; } finally { b.close(); }
}

export function download(b: Blob, name: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
