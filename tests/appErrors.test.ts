import test from "node:test";
import assert from "node:assert/strict";
import { kindOf, summarizeErrors, ymdDays } from "../src/lib/bigquery/appErrorsShape";

/** Probe · 앱 에러 — GA4 app_error 를 화면 · 원인별로 (1210) */

test("모르는 갈래는 「그 밖」", () => {
  assert.equal(kindOf("server"), "server");
  assert.equal(kindOf("serverMessage"), "serverMessage");
  assert.equal(kindOf("weird"), "other");
  assert.equal(kindOf(null), "other");
});

test("기간의 모든 날을 낸다", () => {
  assert.deepEqual(ymdDays("2026-11-30", "2026-12-02"), ["20261130", "20261201", "20261202"]);
});

test("합계 · 날짜 · 화면 · 상태 코드를 모은다 — 에러가 없는 날도 0 으로 남는다", () => {
  const r = summarizeErrors({
    start: "2026-12-09",
    end: "2026-12-10",
    days: ["20261209", "20261210"],
    provisional: ["20261210"],
    missing: [],
    rows: [
      { d: "20261210", screen: "store.list", kind: "server", status: "503", shape: "screen", n: 3 },
      { d: "20261210", screen: "store.list", kind: "offline", status: "0", shape: "box", n: 1 },
      { d: "20261210", screen: "wallet.coupon", kind: "server", status: 500, shape: "screen", n: 2 },
      { d: "20261210", screen: null, kind: "auth", status: "401", shape: "dialog", n: 1 },
    ],
    dayDevices: [{ d: "20261209", active: "40", err_devices: "0" }, { d: "20261210", active: 50, err_devices: 4 }],
    totals: { active: 60, err_devices: 4, kind_devices: { server: 3, offline: 1, auth: 1 } },
  });
  assert.equal(r.errors, 7);
  assert.deepEqual(r.kinds.server, { errors: 5, devices: 3 });
  assert.deepEqual(r.days.map((d) => [d.date, d.errors, d.active, d.provisional]), [["2026-12-09", 0, 40, false], ["2026-12-10", 7, 50, true]]);
  assert.deepEqual(r.screens.map((s) => [s.screen, s.errors]), [["store.list", 4], ["wallet.coupon", 2], ["(화면 모름)", 1]]);
  assert.deepEqual(r.screens[0].shapes, { screen: 3, box: 1 });
  assert.deepEqual(r.statuses, [{ status: 503, errors: 3 }, { status: 500, errors: 2 }, { status: 401, errors: 1 }]);
  assert.deepEqual(r.provisional, ["2026-12-10"]);
});
