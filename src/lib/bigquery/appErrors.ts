import { clientFromEnv } from "./appMetrics";
import { pickTables } from "./liveShape";
import { ERROR_KINDS, summarizeErrors, ymdDays, type AppErrors, type DayDeviceRow, type ErrorKind, type ErrorRow } from "./appErrorsShape";

export type { AppErrors } from "./appErrorsShape";

/**
 * Probe · 앱 에러 — GA4 `app_error`(앱이 사용자에게 에러를 보였을 때 한 번, 프론트 #26 · #27 1210).
 *
 * ── 오늘도 본다 ──
 * 에러는 「지금 서버가 이상한가」를 보는 칸이라, 보고서용 appMetrics.ts 와 달리 확정 테이블이 아직 없는 날은
 * 당일분(events_intraday_*)을 읽는다 — 실시간 지표(liveMetrics.ts)와 같은 규칙: 날짜마다 확정이 있으면 확정,
 * 없으면 당일분, 둘 다 없으면 「못 셈」. 당일분 값은 잠정(수 분~1시간 늦게 붙는다)이라 화면이 표시한다.
 *
 * ── 거르는 것 ──
 * 앱만(platform ANDROID · IOS — 웹 스트림이 같은 속성), 테스트 계정(user_id 58)이 한 번이라도 쓴 기기는 그 기간 통째로
 * (매장 QR 과 같은 규칙). 기기 단위(user_pseudo_id)라 DB 계정과 1:1 이 아니다.
 *
 * 분모 「앱을 쓴 기기」= 그 기간 앱 이벤트가 하나라도 있는 기기. 에러를 보낸 앱 버전이 아직 적을 때(배포 직후)는
 * 비율이 낮게 나온다 — 화면이 「첫 건」 전에는 비율을 안 쓴다.
 */

const TEST_USER_ID = "58";

export async function readAppErrors(
  env: Record<string, string | undefined> = process.env,
  opts: { start: string; end: string },
): Promise<AppErrors> {
  const c = clientFromEnv(env);
  if (!c) throw new Error("GCP_SA_KEY 없음");
  const days = ymdDays(opts.start, opts.end);
  const meta = await c.run<{ table_id: string }>(
    `SELECT table_id FROM \`${c.dataset}.__TABLES__\` WHERE table_id IN (${days.flatMap((d) => [`'events_${d}'`, `'events_intraday_${d}'`]).join(",")})`,
  );
  const picked = pickTables(days, new Set(meta.map((m) => m.table_id)));
  const suffixes = picked.flatMap((p) => (p.id ? [p.id.slice("events_".length)] : []));
  const provisional = picked.filter((p) => p.table === "provisional").map((p) => p.date);
  const missing = picked.filter((p) => p.table === "missing").map((p) => p.date);
  const empty = { start: opts.start, end: opts.end, days, provisional, missing, rows: [], dayDevices: [], totals: { active: 0, err_devices: 0, kind_devices: {} } };
  if (!suffixes.length) return summarizeErrors(empty);

  const S = (k: string) => `(SELECT value.string_value FROM UNNEST(event_params) WHERE key='${k}')`;
  const ANY = (k: string) => `(SELECT COALESCE(CAST(value.int_value AS STRING), value.string_value) FROM UNNEST(event_params) WHERE key='${k}')`;
  const base = `
    WITH src AS (
      SELECT * FROM \`${c.dataset}.events_*\`
      WHERE _TABLE_SUFFIX IN (${suffixes.map((s) => `'${s}'`).join(",")}) AND platform IN ('ANDROID', 'IOS')
    ), tester AS (
      SELECT DISTINCT user_pseudo_id FROM src WHERE user_id = '${TEST_USER_ID}'
    ), ev AS (
      SELECT event_date AS d, user_pseudo_id AS device, event_name = 'app_error' AS is_err,
             IF(event_name = 'app_error', ${S("screen")}, NULL) AS screen,
             IF(event_name = 'app_error', ${S("kind")}, NULL) AS kind,
             IF(event_name = 'app_error', ${ANY("status")}, NULL) AS status,
             IF(event_name = 'app_error', ${S("shape")}, NULL) AS shape
      FROM src WHERE user_pseudo_id NOT IN (SELECT user_pseudo_id FROM tester)
    )`;
  const kindCols = ERROR_KINDS.map((k) => `COUNT(DISTINCT IF(is_err AND kind = '${k}', device, NULL)) AS k_${k}`).join(", ");
  const [rows, dayDevices, [tot]] = await Promise.all([
    c.run<ErrorRow>(`${base} SELECT d, screen, kind, status, shape, COUNT(*) AS n FROM ev WHERE is_err GROUP BY d, screen, kind, status, shape`),
    c.run<DayDeviceRow>(`${base} SELECT d, COUNT(DISTINCT device) AS active, COUNT(DISTINCT IF(is_err, device, NULL)) AS err_devices FROM ev GROUP BY d`),
    c.run<Record<string, number>>(`${base} SELECT COUNT(DISTINCT device) AS active, COUNT(DISTINCT IF(is_err, device, NULL)) AS err_devices, ${kindCols} FROM ev`),
  ]);
  const kind_devices: Partial<Record<ErrorKind, number>> = {};
  for (const k of ERROR_KINDS) kind_devices[k] = Number(tot?.[`k_${k}`] ?? 0);
  return summarizeErrors({
    ...empty,
    rows,
    dayDevices,
    totals: { active: Number(tot?.active ?? 0), err_devices: Number(tot?.err_devices ?? 0), kind_devices },
  });
}
