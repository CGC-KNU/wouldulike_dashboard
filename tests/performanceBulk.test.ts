import { test } from "node:test";
import assert from "node:assert/strict";
import { PROBE_COMPARE_DAY, readPerformanceBulk, type PerformanceBulkResp } from "../src/lib/draft/papillon";
import type { PostPerformance } from "../src/app/dashboard/admin/satellite/types";

/**
 * 여러 기획 성과를 한 요청으로 (백엔드 plans/performance/bulk, 1210).
 * bulk 결과는 기획마다 단건 fetchPerformance 와 같은 모양이어야 한다 — insights 는 둘을 구분하지 않는다.
 */

const perf = (age: number) => ({ available: true, age_days: age }) as unknown as PostPerformance;

const resp: PerformanceBulkResp = {
  compare_day: PROBE_COMPARE_DAY,
  results: {
    "1": { status: 200, data: perf(20) },
    "2": { status: 403, code: "performance_blind" },
    "3": { status: 404, code: "not_published" },
    "4": { status: 404, code: "not_found" },
  },
};

test("기획마다 단건과 같은 모양 — 200 은 본문, 403 은 denied, 404 는 notPublished", () => {
  const m = readPerformanceBulk(resp, [1, 2, 3, 4]);
  assert.ok(m);
  assert.deepEqual(m.get(1), { perf: perf(20), denied: false, notPublished: false });
  assert.deepEqual(m.get(2), { perf: null, denied: true, notPublished: false });
  assert.deepEqual(m.get(3), { perf: null, denied: false, notPublished: true });
  assert.deepEqual(m.get(4), { perf: null, denied: false, notPublished: true });
});

test("낯선 응답이면 null — 부르는 쪽이 기획마다 단건으로 돌아간다", () => {
  assert.equal(readPerformanceBulk(null, [1]), null);
  assert.equal(readPerformanceBulk({}, [1]), null);
  assert.equal(readPerformanceBulk({ ...resp, compare_day: 7 }, [1]), null, "비교 일차가 다르면 숫자가 다르다");
  assert.equal(readPerformanceBulk(resp, [1, 5]), null, "요청한 기획이 빠지면");
});
