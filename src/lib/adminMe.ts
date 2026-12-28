/**
 * `/api/dashboard/admin/me` 를 한 번만 부른다(1210).
 *
 * 세틀라이트 첫 진입에 런처(page.tsx) · AdminHeader 가 같은 순간 따로 불러 같은 요청이 두 번 나갔다.
 * 첫 진입 me 는 Vercel·백엔드가 깨어나는 동안 1.2초쯤 걸려(데워지면 0.3~0.4초) 둘이 같이 기다렸다.
 *
 * - 진행 중인 요청이 있으면 그것을 같이 기다린다.
 * - 읽은 값은 잠깐(KEEP_MS) 기억한다 — 툴을 옮길 때 다시 붙는 화면(Papillon 껍데기 · 계정 패널)용.
 *   길게 두지 않는다: 로그아웃 뒤 다른 사람으로 들어오는 길이 화면 전환만으로 이어질 수 있다.
 * - 못 읽은 값(null)은 기억하지 않는다 — 다음 화면이 다시 시도한다.
 *
 * - 못 읽은 까닭은 둘로 나눈다(1228): 백엔드가 거부했으면(401 · 403) `adminMeDenied()` 가 true, 아니면 연결 문제다.
 *   연결 문제를 거부처럼 다루면 모든 권한을 가진 사람이 권한 없는 화면을 본다.
 *
 * 받는 쪽은 돌려받은 객체를 고치지 말 것(여럿이 같은 객체를 받는다).
 */
const KEEP_MS = 10_000;
/** 서버가 안에서 두 번 묻는 시간보다 길게 */
const GIVE_UP_MS = 25_000;

let inflight: Promise<unknown> | null = null;
let last: { at: number; data: unknown } | null = null;
let denied = false;

/** 마지막으로 물었을 때 백엔드가 이 계정을 거부했는가 */
export const adminMeDenied = () => denied;

export function fetchAdminMe<T = Record<string, unknown>>(): Promise<T | null> {
  if (last && Date.now() - last.at < KEEP_MS) return Promise.resolve(last.data as T);
  if (!inflight) {
    inflight = fetch("/api/dashboard/admin/me", { signal: AbortSignal.timeout(GIVE_UP_MS) })
      .then((r) => {
        denied = r.status === 401 || r.status === 403;
        return r.ok ? r.json() : null;
      }, () => { denied = false; return null; })
      .catch(() => null)
      .then((d) => {
        inflight = null;
        if (d) last = { at: Date.now(), data: d };
        return d;
      });
  }
  return inflight as Promise<T | null>;
}

/** 테스트 전용 — 기억을 비운다 */
export function _resetAdminMe() {
  inflight = null;
  last = null;
  denied = false;
}
