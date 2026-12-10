/**
 * Probe · 앱 에러 — 쿼리 결과를 화면 숫자로 바꾸는 순수 로직(appErrors.ts 가 부른다, tests/appErrors.test.ts).
 *
 * 앱은 에러가 화면에 나갈 때마다 GA4 `app_error` 를 한 번 남긴다(프론트 #26 · #27, 1210).
 *   screen — 화면 id(store.list · wallet.coupon …) · kind — 다섯 갈래 · status — HTTP 상태(없으면 0) ·
 *   shape — 모양(box 칸 · screen 화면 · snack 한 줄 · dialog 로그인 풀림 창)
 */

export const ERROR_KINDS = ["offline", "server", "auth", "serverMessage", "external"] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number] | "other";

export const KIND_LABEL: Record<ErrorKind, string> = {
  offline: "인터넷 끊김",
  server: "서버 문제",
  auth: "로그인 풀림",
  serverMessage: "서버 안내(4xx)",
  external: "링크 · 공유 실패",
  other: "그 밖",
};

export const SHAPE_LABEL: Record<string, string> = { screen: "화면", box: "칸", snack: "한 줄", dialog: "창" };

export const kindOf = (v: string | null | undefined): ErrorKind =>
  (ERROR_KINDS as readonly string[]).includes(v ?? "") ? (v as ErrorKind) : "other";

/** 쿼리 A — 날짜 × 화면 × 갈래 × 상태 × 모양 마다 건수 */
export interface ErrorRow { d: string; screen: string | null; kind: string | null; status: string | number | null; shape: string | null; n: number | string }
/** 쿼리 B — 날짜마다 앱을 쓴 기기 · 에러를 본 기기 */
export interface DayDeviceRow { d: string; active: number | string; err_devices: number | string }

export interface ErrorDay { date: string; errors: number; err_devices: number; active: number; provisional: boolean }
export interface ScreenStat { screen: string; errors: number; kinds: Partial<Record<ErrorKind, number>>; shapes: Record<string, number> }
export interface StatusStat { status: number; errors: number }

export interface AppErrors {
  start: string;
  end: string;
  /** 잠정(당일분)으로 읽은 날 — 수 분~1시간 늦게 붙고 다음 날 확정으로 바뀐다 */
  provisional: string[];
  /** 테이블이 아예 없어 못 센 날 — 0 이 아니라 모름 */
  missing: string[];
  errors: number;
  err_devices: number;
  active: number;
  kinds: Record<ErrorKind, { errors: number; devices: number }>;
  days: ErrorDay[];
  screens: ScreenStat[];
  statuses: StatusStat[];
}

const num = (v: unknown) => Number(v ?? 0) || 0;
/** BigQuery event_date(YYYYMMDD) → YYYY-MM-DD */
export const isoOf = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

export function summarizeErrors(input: {
  start: string;
  end: string;
  days: string[]; // YYYYMMDD, 창의 모든 날
  provisional: string[]; // YYYYMMDD
  missing: string[]; // YYYYMMDD
  rows: ErrorRow[];
  dayDevices: DayDeviceRow[];
  totals: { active: number; err_devices: number; kind_devices: Partial<Record<ErrorKind, number>> };
}): AppErrors {
  const kinds = Object.fromEntries([...ERROR_KINDS, "other"].map((k) => [k, { errors: 0, devices: 0 }])) as AppErrors["kinds"];
  const byDay = new Map(input.days.map((d) => [d, { errors: 0, err_devices: 0, active: 0 }]));
  const screens = new Map<string, ScreenStat>();
  const statuses = new Map<number, number>();
  let errors = 0;

  for (const r of input.rows) {
    const n = num(r.n);
    if (!n) continue;
    errors += n;
    const kind = kindOf(r.kind);
    kinds[kind].errors += n;
    const day = byDay.get(r.d);
    if (day) day.errors += n;
    const name = (r.screen ?? "").trim() || "(화면 모름)";
    const s = screens.get(name) ?? { screen: name, errors: 0, kinds: {}, shapes: {} };
    s.errors += n;
    s.kinds[kind] = (s.kinds[kind] ?? 0) + n;
    const shape = (r.shape ?? "").trim() || "?";
    s.shapes[shape] = (s.shapes[shape] ?? 0) + n;
    screens.set(name, s);
    const status = num(r.status);
    if (status > 0) statuses.set(status, (statuses.get(status) ?? 0) + n);
  }
  for (const r of input.dayDevices) {
    const day = byDay.get(r.d);
    if (!day) continue;
    day.active = num(r.active);
    day.err_devices = num(r.err_devices);
  }
  for (const [k, v] of Object.entries(input.totals.kind_devices)) kinds[k as ErrorKind].devices = num(v);

  const prov = new Set(input.provisional);
  return {
    start: input.start,
    end: input.end,
    provisional: input.provisional.map(isoOf),
    missing: input.missing.map(isoOf),
    errors,
    err_devices: num(input.totals.err_devices),
    active: num(input.totals.active),
    kinds,
    days: input.days.map((d) => ({ date: isoOf(d), ...byDay.get(d)!, provisional: prov.has(d) })),
    screens: [...screens.values()].sort((a, b) => b.errors - a.errors || a.screen.localeCompare(b.screen)),
    statuses: [...statuses.entries()].map(([status, n]) => ({ status, errors: n })).sort((a, b) => b.errors - a.errors || a.status - b.status),
  };
}

/** YYYY-MM-DD 두 날 사이의 모든 날(YYYYMMDD) */
export function ymdDays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10).replaceAll("-", ""));
  }
  return out;
}
