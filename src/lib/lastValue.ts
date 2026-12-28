/**
 * 지난 값 기억(1224 민열님: "숫자가 처음에 「—」로 뜨는 것") — 화면이 **보여 준 숫자**만 이 브라우저에 남겨,
 * 다음에 열 때 먼저 보여 주고 새 값이 오면 바꾼다.
 *
 *   · API 응답을 통째로 두지 않는다. 연락처 · 사업자번호가 섞여 있다.
 *   · 사람마다 따로 둔다. 다른 사람으로 로그인하면 앞사람 것은 지운다(권한이 다를 수 있다).
 *   · 칸마다 적은 시각을 둔다 — 못 읽은 칸이 다른 칸 덕에 새 값인 척하지 않게.
 *   · 「이번 달」 값(monthly)은 달이 바뀌면 버린다. 14일이 지난 값도 버린다.
 */
const PREFIX = "sat-last:v1:";
const TTL = 14 * 86_400_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
interface Cell { v: unknown; at: number; p?: string }
export type LastCells = Record<string, Cell>;

const keyOf = (user: string, name: string) => `${PREFIX}${encodeURIComponent(user || "-")}:${name}`;
const known = (v: unknown) => v !== undefined && v !== null;

export function readLast(store: Store, user: string, name: string, now: number, period?: string): LastCells {
  try {
    const raw = JSON.parse(store.getItem(keyOf(user, name)) ?? "{}") as LastCells;
    return Object.fromEntries(Object.entries(raw).filter(([, c]) => c && known(c.v) && now - c.at < TTL && c.p === period));
  } catch { return {}; }
}

/** 이번에 읽은 칸만 새 시각으로 덮는다. 모르는 칸은 지난 값과 지난 시각이 그대로 남는다. */
export function writeLast(store: Store, user: string, name: string, live: Record<string, unknown>, now: number, period?: string): void {
  const next = readLast(store, user, name, now, period);
  for (const [k, v] of Object.entries(live)) if (known(v)) next[k] = period ? { v, at: now, p: period } : { v, at: now };
  try { store.setItem(keyOf(user, name), JSON.stringify(next)); } catch { /* 꽉 찼거나 막힘 — 기억을 못 할 뿐이다 */ }
}

export function mergeLast<T extends object>(live: T, cells: LastCells): { value: T; stale: Set<keyof T>; at: number | null } {
  const value = { ...live } as Record<string, unknown>;
  const stale = new Set<string>();
  let at: number | null = null;
  for (const [k, c] of Object.entries(cells)) {
    if (!(k in value) || known(value[k])) continue;
    value[k] = c.v; stale.add(k);
    at = at === null ? c.at : Math.min(at, c.at);
  }
  return { value: value as T, stale: stale as Set<keyof T>, at };
}

/** 이 사람의 이 묶음을 지운다 — 볼 권한이 없어졌을 때 */
export function dropLast(store: Store, user: string, name: string): void {
  try { store.removeItem(keyOf(user, name)); } catch { /* 저장소 없음 */ }
}

/** 다른 사람이 남긴 것을 지운다 */
export function dropOthers(store: Store, user: string): void {
  try {
    const mine = keyOf(user, "");
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k && k.startsWith(PREFIX) && !k.startsWith(mine));
    keys.forEach((k) => store.removeItem(k));
  } catch { /* 저장소 없음 */ }
}

/** 「오늘 09:12 값」 · 「어제 값」 · 「12/21 값」 */
export function lastLabel(at: number, now = Date.now()): string {
  const a = new Date(at), n = new Date(now);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(n) - day(a)) / 86_400_000);
  if (diff <= 0) return `오늘 ${String(a.getHours()).padStart(2, "0")}:${String(a.getMinutes()).padStart(2, "0")} 값`;
  return diff === 1 ? "어제 값" : `${a.getMonth() + 1}/${a.getDate()} 값`;
}
