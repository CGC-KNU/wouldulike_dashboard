import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// 임시 워크플로(.github/workflows/temp-backend-cron.yml)와 함께 지운다.
// 실제 서버를 부르지 않는다 — date · sleep · curl 을 가짜로 바꿔 시계를 앞으로 돌린다.
const yml = readFileSync(".github/workflows/temp-backend-cron.yml", "utf8");
const script = yml.split("        run: |\n")[1].split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
const HOST = "secret-host.invalid", TOKEN = "SECRET-TOKEN-VALUE", BODY = "SECRET-BODY";
const kst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;

/** codes: 경로 조각 → 차례로 줄 상태 코드(마지막 값이 이어진다). */
function run(start: string, codes: Record<string, string[]> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "relay-"));
  // 함수로 바꿔치기한다 — 프로그램을 새로 띄우면 다섯 시간 반을 돌리는 데 1분이 넘는다
  let fakes = "";
  const sh = (name: string, body: string) => { fakes += `${name}() {\n${body}\n}\n`; };
  writeFileSync(path.join(dir, "clock"), String(kst(start)));
  for (const [k, v] of Object.entries(codes)) writeFileSync(path.join(dir, `code-${k}`), v.join("\n") + "\n");
  sh("date", `local n; read -r n < "${dir}/clock"; echo "$n"`);
  sh("sleep", `local n; read -r n < "${dir}/clock"; echo $((n + $1)) > "${dir}/clock"`);
  sh("curl", `local cfg n url code f k tok; cfg=$(cat); echo "${BODY} https://${HOST}" >&2
read -r n < "${dir}/clock"
url=\${cfg#*url = \\"}; url=\${url%%\\"*}; code=200
for f in "${dir}"/code-*; do [ -e "$f" ] || continue; k=\${f##*/code-}
  case "$url" in *"$k"*) read -r code < "$f"; [ "$(wc -l < "$f")" -gt 1 ] && { tail -n +2 "$f" > "$f.t"; mv "$f.t" "$f"; } ;; esac; done
case "$cfg" in *"X-CRON-TOKEN: ${TOKEN}"*) tok=1 ;; *) tok=0 ;; esac
echo "$n $code $tok $url args:$*" >> "${dir}/calls"
printf %s "$code"; [ "$code" != 000 ]`);
  const r = spawnSync("bash", ["-c", fakes + script], { encoding: "utf8", env: { NODE_ENV: "test", PATH: process.env.PATH, BACKEND: `https://${HOST}`, TOKEN } });
  const raw = existsSync(path.join(dir, "calls")) ? readFileSync(path.join(dir, "calls"), "utf8").trim().split("\n") : [];
  const calls = raw.map((l) => { const [n, code, tok, url] = l.split(" "); return { at: Number(n), code, tok, url: url.replace(`https://${HOST}`, ""), args: l.split("args:")[1] }; });
  return { status: r.status, out: r.stdout + r.stderr, calls, of: (s: string) => calls.filter((c) => c.url.includes(s)) };
}
const clean = (out: string) => { for (const s of [HOST, TOKEN, BODY, "/internal/", "http"]) assert.ok(!out.includes(s), `기록에 「${s}」`); };

test("기한 뒤에는 서버를 한 번도 부르지 않는다", () => {
  for (const t of ["2027-01-01T09:00", "2027-12-29T16:01"]) {
    const r = run(t);
    assert.equal(r.status, 0); assert.equal(r.calls.length, 0); clean(r.out);
  }
});

test("구간 도중 기한이 되면 멈춘다", () => {
  const r = run("2027-01-01T06:30");
  assert.ok(r.calls.length > 0);
  assert.ok(r.calls.every((c) => c.at < kst("2027-01-01T09:00")));
});

test("낮에 시작하면 16시 알림을 서버가 받는 시간 안에 한 번 부르고, 기록에는 상태만 남긴다", () => {
  const r = run("2026-12-29T11:30");
  const n = r.of("nudge");
  assert.equal(n.length, 1); assert.match(n[0].url, /afternoon/);
  assert.ok(n[0].at >= kst("2026-12-29T16:00") && n[0].at < kst("2026-12-29T16:29"));
  assert.ok(r.of("campaign-alerts").length >= 5 && r.of("campaign-alerts").length <= 7);
  assert.equal(r.of("snapshot-metrics").length, 1);
  assert.equal(r.status, 0); clean(r.out);
  assert.match(r.out, /^16:0\d 쿠폰 알림 오후: 성공 \(200\)$/m);
  for (const c of r.calls) { assert.ok(!c.args.includes(HOST) && !c.args.includes(TOKEN)); assert.equal(c.tok, c.url === "/" ? "0" : "1"); }
});

test("쿠폰 알림은 정해 둔 세 번뿐이다", () => {
  assert.match(run("2026-12-31T08:00").of("nudge").map((c) => c.url).join(), /^[^,]*morning\/$/);
  assert.match(run("2026-12-31T14:00").of("nudge").map((c) => c.url).join(), /^[^,]*afternoon\/$/);
  assert.equal(run("2026-12-30T08:00").of("nudge").length, 0);
  assert.equal(run("2026-12-29T16:30").of("nudge").length, 0);
});

test("서버가 503 이면 다시 부르고, 응답을 못 받은 캠페인 알림은 바로 다시 부르지 않는다", () => {
  assert.deepEqual(run("2026-12-29T15:50", { afternoon: ["503", "503", "200"] }).of("afternoon").map((c) => c.code), ["503", "503", "200"]);
  const r = run("2026-12-29T17:10", { "campaign-alerts": ["000", "200"] });
  const [a, b] = r.of("campaign-alerts");
  assert.equal(a.code, "000"); assert.ok(b.at - a.at > 600);
  assert.equal(r.status, 1); assert.match(r.out, /캠페인 주간 알림: 실패 \(000\)/); clean(r.out);
});

test("서버가 계속 죽어 있으면 받는 시간이 지난 뒤에는 쿠폰 알림을 부르지 않는다", () => {
  const r = run("2026-12-29T15:59", { invalid: ["503"] });
  assert.ok(r.of("afternoon").length > 1);
  assert.ok(r.of("afternoon").every((c) => c.at < kst("2026-12-29T16:29")));
  assert.equal(r.status, 1); clean(r.out);
});

test("쿠폰 알림 45분 전부터는 다른 작업을 쉬고, 구간 교대도 그 시간을 피한다", () => {
  const r = run("2026-12-29T15:20");
  const other = r.calls.filter((c) => c.url !== "/" && !c.url.includes("nudge"));
  assert.ok(other.length > 0 && other.every((c) => c.at > r.of("afternoon")[0].at));
  const early = run("2026-12-29T10:45"); // 그대로면 16:15 에 끝난다
  assert.equal(early.of("nudge").length, 0);
  assert.match(early.out, /^15:3\d 이 구간 끝$/m);
});

test("PR 과 손으로는 돌지 않고, 권한과 내려받는 코드가 없다", () => {
  const on = yml.split("\non:")[1].split("\npermissions:")[0];
  assert.deepEqual([...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]), ["push", "schedule"]);
  assert.match(yml, /^permissions: \{\}$/m); assert.doesNotMatch(yml, /uses:|set -x|github\.token|GITHUB_TOKEN/);
  assert.deepEqual([...new Set([...yml.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]))].sort(), ["BACKEND_BASE_URL", "CRON_SECRET_TOKEN"]);
  assert.equal(kst("2027-01-01T09:00"), Number(yml.match(/CUTOFF=(\d+)/)![1]));
});
