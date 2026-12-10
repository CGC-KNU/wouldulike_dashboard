"use client";

/**
 * 런처가 읽는 원자료용 fetch.
 *
 * 0919 저녁 런처가 "파트너 매장 0곳 · 이번 주 0건"으로 떴다 — Astro 탭에는 29곳이 있는데.
 * 네트워크 탭을 보니 훅 셋(현황·이번 주·Polaris)이 같은 주소를 겹쳐 부르고 있었다: stores ×4,
 * leads ×3, invoices ×3, insights ×3 — 한 번에 스무 개 남짓. 백엔드(Koyeb 작은 인스턴스)가 그걸
 * 다 받아 주지 못해 뒤쪽 요청이 503 으로 돌아왔고, null 을 받은 훅이 빈 배열로 그려 **0 처럼 보였다**.
 *
 * 그래서 여기서 셋을 한다:
 *   1. 같은 주소가 날아가는 중이면 그 약속을 같이 쓴다 (in-flight dedupe). 30초 안의 결과는 다시 쓴다.
 *   2. 동시에 3개까지만 보낸다. 나머지는 줄을 선다 — 백엔드가 숨 쉴 틈.
 *   3. 25초까지 기다리고, 5xx·타임아웃이면 3초 뒤 한 번 더. 그래도 못 읽으면 null.
 * null 을 받은 쪽은 0 이 아니라 "읽지 못함"으로 그린다.
 *
 * 1210 — 줄 순서. 사이드바 배지 · 이번 주 할 일(useSatelliteStatus · useWeekIssues)이 열 개 남짓을 먼저 줄 세워,
 * 보고 있는 화면(매장 지표)의 요청이 그 뒤에서 6~7초를 기다렸다(운영 실측). 그래서 `background: true` 로 부른 것은
 * 자리가 나도 **보통 요청이 다 나간 뒤에** 보낸다. 화면이 같은 주소를 보통으로 부르면 줄 선 것을 앞으로 올린다.
 * 뒤에서 부른 것은 **한 번에 한 자리만** 쓴다 — me 를 읽자마자 배지가 세 자리를 다 차지하면, 한 박자 뒤에 붙는
 * 화면은 이미 달리는 배지 요청이 끝나길 기다려야 했다(줄 순서는 아직 안 나간 것에만 먹힌다).
 */
const CACHE_MS = 30000;
/** 실패도 잠깐은 기억한다 — 401·503 이 0.1초 만에 돌아오면 다음 훅이 곧바로 같은 주소를 또 찌른다 (0919 실측). */
const FAIL_CACHE_MS = 5000;
const MAX_INFLIGHT = 3;
/** 뒤에서 부른 요청이 함께 쓸 수 있는 자리 — 나머지는 늘 화면 몫으로 비워 둔다 */
const MAX_BACKGROUND = 1;

const inflight = new Map<string, Promise<unknown>>();
const cache = new Map<string, { at: number; value: unknown }>();
let running = 0;
/** 지금 달리는 것 중 뒤에서 부른 것 */
let runningBg = 0;
const queue: { url: string; go: () => void }[] = [];
/** 뒤에서 부른 주소 — 줄에서 보통 요청보다 늦게 나간다. 화면이 같은 주소를 부르면 여기서 빠진다(앞으로). */
const background = new Set<string>();

function canStart(url: string): boolean {
  return running < MAX_INFLIGHT && (!background.has(url) || runningBg < MAX_BACKGROUND);
}
/** 자리를 받는다. 받은 요청이 뒤에서 부른 것이었는지 돌려준다 — 돌려줄 때 그 값으로 센다(중간에 앞으로 올라가도 어긋나지 않게). */
function slot(url: string): Promise<boolean> {
  const take = () => { const bg = background.has(url); running++; if (bg) runningBg++; return bg; };
  if (canStart(url) && !queue.length) return Promise.resolve(take());
  return new Promise((res) => { queue.push({ url, go: () => res(take()) }); pump(); });
}
function release(bg: boolean) {
  running--;
  if (bg) runningBg--;
  pump();
}
/** 줄에서 나갈 수 있는 것을 내보낸다 — 보통 요청이 먼저, 뒤에서 부른 것은 자리 하나까지 */
function pump() {
  while (running < MAX_INFLIGHT) {
    let i = queue.findIndex((w) => !background.has(w.url));
    if (i < 0 && runningBg < MAX_BACKGROUND) i = queue.length ? 0 : -1;
    if (i < 0) return;
    queue.splice(i, 1)[0].go();
  }
}

async function once(url: string, timeout: number, retries: number): Promise<unknown> {
  let left = retries;
  for (;;) {
    const bg = await slot(url);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      if (r.ok) return await r.json();
      // 4xx 는 다시 해도 같다. 5xx·타임아웃만 재시도.
      if (r.status < 500) return null;
    } catch { /* 타임아웃·네트워크 */ }
    finally { release(bg); }
    if (left-- <= 0) return null;
    await new Promise((res) => setTimeout(res, 3000));
  }
}

export function fetchJson<T = unknown>(url: string, opts: { timeout?: number; retries?: number; fresh?: boolean; background?: boolean } = {}): Promise<T | null> {
  if (!opts.background && background.delete(url)) pump(); // 화면이 기다리는 주소 — 줄 서 있었으면 앞으로
  if (!opts.fresh) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < (hit.value === null ? FAIL_CACHE_MS : CACHE_MS)) return Promise.resolve(hit.value as T | null);
    const going = inflight.get(url);
    if (going) return going as Promise<T | null>;
  }
  if (opts.background) background.add(url);
  const p = once(url, opts.timeout ?? 25000, opts.retries ?? 1).then((v) => {
    cache.set(url, { at: Date.now(), value: v });
    inflight.delete(url);
    background.delete(url);
    return v as T | null;
  });
  inflight.set(url, p);
  return p;
}

/**
 * 다른 주소로 새로 읽은 값을 이 주소의 기억으로 둔다 (1027). 매장 리포트는 만든 뒤 `?fresh=1` 로 다시 읽는데,
 * 기억은 주소마다라 30초 안에 탭을 옮겼다 오면 `/api/probe/insights` 의 **만들기 전** 값을 받아 「만들기」가 다시 보였다.
 * 못 읽은 값(null)은 두지 않는다 — 그건 원래 주소의 값보다 나을 게 없다.
 */
export function rememberJson(url: string, value: unknown): void {
  if (value !== null) cache.set(url, { at: Date.now(), value });
}
