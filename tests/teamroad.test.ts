import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, askText, canUndo, clashes, hasMoney, isDate, mon, normalize, slackText, weekOf, waitsFor, type Op, type Road } from "../src/lib/teamroad";
import { fromDesk, runDesk, toDesk, type DeskCall, type DeskView } from "../src/lib/teamroadDesk";
import { sampleRoad } from "../src/lib/teamroadSample";

const T = "2026-12-28"; // 월요일
const base = () => sampleRoad(T);
const run = (r: Road, ...ops: Op[]) => ops.reduce((x, o, i) => applyOp(x, o, 1e12 + i * 1e5).road, r);
const it = (r: Road, id: string) => r.items.find((x) => x.id === id)!;

test("날짜는 시간대와 상관없이 하루 단위로 센다", () => {
  assert.equal(mon("2027-01-03"), T);
  assert.equal(mon(T), T);
  assert.equal(isDate("2027-02-30"), false);
});

test("고치면 전과 후가 기록에 남고, 원래 것은 그대로다", () => {
  const a = base(), b = run(a, { op: "item", id: "the-01", patch: { s: "2026-12-30", e: "2027-01-02" } });
  assert.equal(it(a, "the-01").e, "2026-12-30");
  assert.equal(it(b, "the-01").e, "2027-01-02");
  assert.equal(b.log[0].text, "「예시 소개글 두 번째 안」 12/30부터 1/2까지");
  assert.deepEqual(b.log[0].before, { s: "2026-12-26", e: "2026-12-30" });
  assert.equal(b.rev, a.rev + 1);
});

test("같은 값이면 기록을 남기지 않는다", () => assert.equal(run(base(), { op: "item", id: "the-01", patch: { st: "doing" } }).log.length, 1));

test("되돌리기 — 그 뒤에 같은 칸이 바뀌었으면 막고, 다른 칸이면 된다", () => {
  const a = run(base(), { op: "item", id: "fab-01", patch: { st: "done" } }, { op: "item", id: "fab-01", patch: { note: "확인함" } });
  const first = a.log[1];
  assert.equal(canUndo(a, first), true);
  assert.equal(it(run(a, { op: "undo", n: first.n }), "fab-01").st, "doing");
  assert.equal(it(run(a, { op: "undo", n: first.n }), "fab-01").note, "확인함");
  const b = run(a, { op: "item", id: "fab-01", patch: { st: "block" } });
  assert.equal(canUndo(b, first), false);
  assert.throws(() => run(b, { op: "undo", n: first.n }), /또 바뀌어/);
});

test("추가 · 지우기 · 목표 · 흐름도 되돌릴 수 있다", () => {
  let r = run(base(), { op: "del", id: "the-03" });
  assert.equal(it(r, "the-03"), undefined);
  r = run(r, { op: "undo", n: r.log[0].n });
  assert.equal(it(r, "the-03").t, "예시 촬영 날 정하기");
  r = run(r, { op: "goal", team: "the", month: "2027-01", text: "예시 목표" });
  r = run(r, { op: "undo", n: r.log[0].n });
  assert.equal(r.goals["the:2027-01"], "");
  r = run(r, { op: "flow", patch: { t: "새 흐름", e: "", fix: false } });
  assert.equal(r.flows.length, 4);
  assert.equal(run(r, { op: "undo", n: r.log[0].n }).flows.length, 3);
});

test("서로 기다리는 고리는 못 만든다", () => {
  const r = base();
  assert.equal(waitsFor(r.items, "the-02", "the-01"), true);
  assert.throws(() => run(r, { op: "item", id: "the-01", patch: { dep: ["the-02"] } }), /서로 기다리게/);
  assert.equal(clashes(run(r, { op: "item", id: "the-02", patch: { s: "2026-12-29", e: "2027-01-02" } }), it(run(r, { op: "item", id: "the-02", patch: { s: "2026-12-29", e: "2027-01-02" } }), "the-02")), true);
});

test("결재 · 전체 방향 · 부탁하기는 민열님만. 팀 방향은 누구나", () => {
  const r = { ...base(), me: { name: "서연", boss: false } };
  assert.throws(() => run(r, { op: "appr", id: "ap-1", ok: true }), /민열님만/);
  assert.throws(() => run(r, { op: "dir", team: "all", text: "다른 방향" }), /민열님만/);
  assert.throws(() => run(r, { op: "ask", team: "sal", t: "예시 부탁", why: "", s: "", e: "", flow: "" }), /민열님만/);
  assert.equal(run(r, { op: "dir", team: "the", text: "새 방향" }).dir.the, "새 방향");
});

test("금액은 막고, 비슷한 말은 막지 않는다", () => {
  for (const s of ["예산 30만 원", "10,000원 할인", "₩5000", "3만원", "비용은 20만", "계약금 100만 지급", "3만 5천 결제", "2백만을 넘김", "300만 장비", "5만 회비", "1억 투자", "5000원주고 구매"]) assert.equal(hasMoney(s), true, s);
  for (const s of ["지원 3건", "2원칙", "3원주율", "팀원 3명", "3만 명 모으기", "1월 20일", "학생회 지원", "100곳", "3만개", "시안 2 만들기", "3만 5천 명", "조회 2만 회", "1만 팔로워", "v3만 배포", "2천 장", "5천 자까지"]) assert.equal(hasMoney(s), false, s);
  assert.throws(() => run(base(), { op: "item", id: "the-01", patch: { note: "광고비 5만원" } }), /금액/);
});

test("이번 주 — 날짜 지난 일은 이번 주에만, 막힌 일은 따로", () => {
  const w = weekOf(base().items, T, true), next = weekOf(base().items, "2027-01-04", false);
  assert.ok(w.block.every((x) => x.st === "block") && w.block.length === 1);
  assert.ok(!next.now.some((x) => x.e < "2027-01-04"));
  assert.ok(w.un.some((x) => x.id === "the-03"));
});

test("팀에 나갈 글에는 이모지와 가운뎃점이 없다", () => {
  const s = slackText(base(), ["the", "sal", "dev"], T, true, () => true) + askText("sal", "예시 부탁", "까닭", "2027-01-05");
  assert.ok(!/[·–\p{Extended_Pictographic}]/u.test(s));
  assert.match(s, /1\/5까지 필요합니다/);
});

/* ── 데스크 장부 ── */
const desk = (): DeskView => ({
  rev: 9, on: { move: 0 }, me: { name: "서연", boss: false }, ap: [], ap_n: 2,
  items: [
    { id: "fab-03", team: "dev", t: "예시 일", who: ["민찬", "성수"], s: null, e: "2027-01-15", fix: 0, st: "doing", src: ["슬랙 12-26 민찬", "https://x.slack.com/a"], drift: { e: { v: "2027-01-20", link: "https://x.slack.com/b" } } },
    { id: "mer-02", team: "sal", t: "예시 둘", who: [], s: "2027-01-04", e: "2027-01-10", fix: 1, st: "todo", src: ["나쁜 글", "javascript:alert(1)"] },
  ],
  flows: [{ id: "f1", t: "예시 흐름", e: null, fix: 0 }],
  log: [
    { at: 5000, by: "민찬", src: "screen", id: "fab-03", key: "e", before: "2027-01-10", after: "2027-01-15" },
    { at: 4500, by: "민찬", src: "screen", id: "fab-03", key: "s", before: null, after: "2027-01-12" },
    { at: 1000, by: "아기", src: "baby", id: "mer-02", key: "st", before: "run", after: "todo", link: "https://x.slack.com/c" },
    { at: 900, by: "민열", src: "screen", id: "goal:mer:2027-01", key: "text", before: "", after: "예시 목표" },
    { at: 800, by: "민열", src: "screen", id: "the-09", key: "onroad", before: 1, after: 0 },
  ],
});

test("장부 모양을 화면 모양으로", () => {
  const r = normalize(fromDesk(desk()))!;
  assert.equal(it(r, "fab-03").s, "2027-01-15"); // 시작이 없으면 끝나는 날 하루로
  assert.equal(it(r, "fab-03").diff?.text, "끝 1/20");
  assert.equal(it(r, "mer-02").src, null); // https 가 아닌 링크는 버린다
  assert.equal(r.appr_n, 2);
  assert.equal(r.baby, false);
  assert.equal(r.log.length, 4); // 시작과 끝을 같이 고친 것은 한 줄
  assert.equal(r.log[0].text, "「예시 일」 1/12부터 1/15까지");
  assert.equal(r.log[1].text, "「예시 둘」 하는 중에서 할 일로");
  assert.equal(r.log[2].key, "sal:2027-01");
  assert.equal(r.log[3].text, "「지운 일」 지움");
  assert.equal(canUndo(r, r.log[3]), true);
});

test("화면의 고치기를 장부의 한 칸씩으로 — 시작이 끝보다 늦는 순간이 없게 차례를 정한다", () => {
  const r = normalize(fromDesk(desk()))!;
  const keys = (p: object) => toDesk({ op: "item", id: "mer-02", patch: p }, r).map((c) => c.body.key);
  assert.deepEqual(keys({ s: "2027-02-01", e: "2027-02-05" }), ["e", "s"]);
  assert.deepEqual(keys({ s: "2026-12-01", e: "2026-12-05" }), ["s", "e"]);
  assert.deepEqual(toDesk({ op: "item", id: "mer-02", patch: { fix: false, flow: "" } }, r).map((c) => c.body.val), [0, null]);
  assert.deepEqual(toDesk({ op: "del", id: "mer-02" }, r), [{ act: "hide", body: { id: "mer-02" } }]);
  assert.deepEqual(toDesk({ op: "undo", n: r.log[3].n }, r), [{ act: "fix", body: { id: "the-09", key: "onroad", val: 1 } }]);
  assert.deepEqual(toDesk({ op: "flow", id: "f1", patch: { e: "2027-03-02" } }, r)[0].body, { id: "f1", e: "2027-03-02" }); // 고친 칸만
});

test("되돌리기 — 값이 우연히 같아졌어도 그 뒤에 고친 기록이 있으면 막는다", () => {
  const note = (n: string): Op => ({ op: "item", id: "the-01", patch: { note: n } });
  const r = run(base(), note("나"), note("다"), note("나"));
  assert.equal(canUndo(r, r.log[2]), false);
  assert.equal(canUndo(r, r.log[0]), true);
});

test("장부가 받는 길이와 수를 화면에서 먼저 막는다", () => {
  assert.throws(() => run(base(), { op: "item", id: "the-01", patch: { t: "가".repeat(41) } }), /40자/);
  assert.throws(() => run(base(), { op: "item", id: "the-01", patch: { who: ["아윤", "희진", "서연", "서지", "준영", "수연"] } }), /5명/);
  assert.throws(() => run(base(), { op: "flow", id: "f999", patch: { e: "2027-03-01" } }), /지워진/);
});

/* 장부가 실제로 적는 기록 모양 — 전 · 후는 JSON 글자(200자에서 잘림), 목표 번호는 잘려 오고 달은 what 에 있다 */
const real = (log: DeskView["log"], extra: Partial<DeskView> = {}) => normalize(fromDesk({ ...desk(), ...extra, log }))!;

test("기록 — JSON 글자, 잘린 메모, 만들 때 채운 칸, 월 목표", () => {
  const J = JSON.stringify, long = J("가".repeat(250)).slice(0, 200);
  const r = real([
    { at: 9000, by: "민찬", id: "fab-03", key: "who", before: J([]), after: J(["민찬", "성수"]) },
    { at: 8000, by: "민찬", id: "fab-03", key: "note", before: long, after: J("") },
    { at: 7000, by: "민열", id: "mer-02", key: "req", before: "0", after: "1" },
    { at: 7000, by: "민열", id: "mer-02", key: "s", before: J(""), after: J("2027-01-04") },
    { at: 7000, by: "민열", id: "mer-02", key: "new", before: "", after: "예시 둘" },
    { at: 6000, by: "아윤", id: "goal:the:202", key: "goal", before: "", after: "예시 목표", what: "월 목표 the:2027-01" },
  ], { goals: { "the:2027-01": "예시 목표" } });
  assert.deepEqual(r.log.map((l) => l.text), ["「예시 일」 담당 민찬, 성수", "「예시 일」 메모 비움", "「예시 둘」 추가", "마케팅 1월 목표: 예시 목표"]);
  assert.deepEqual(r.log.map((l) => canUndo(r, l)), [true, false, true, true]); // 잘린 메모는 되돌리면 글이 사라져 막는다
});

test("기록 — 상태와 메모를 이어서 고친 것은 따로, 시작과 끝만 한 줄", () => {
  const r = real([
    { at: 5000, by: "민찬", id: "fab-03", key: "note", before: '""', after: '"확인"' },
    { at: 4000, by: "민찬", id: "fab-03", key: "st", before: '"todo"', after: '"doing"' },
    { at: 3000, by: "민찬", id: "fab-03", key: "e", before: '""', after: '"2027-01-15"' },
    { at: 2500, by: "성수", id: "fab-03", key: "s", before: '""', after: '"2027-01-12"' },
  ]);
  assert.equal(r.log.length, 4);
});

test("장부에 보내기 — 되돌리기는 읽은 순번을 붙이고, 그새 바뀌면 다시 읽어 확인한다", async () => {
  const log = [{ at: 5000, by: "민찬", id: "fab-03", key: "st", before: '"todo"', after: '"doing"' }];
  const at = (rev: number, st: string) => { const d = desk(); d.items[0].st = st; return normalize(fromDesk({ ...d, rev, log }))!; };
  const go = async (views: Road[], answers: number[]) => {
    const sent: DeskCall[] = [];
    const out = await runDesk({ op: "undo", n: 5000 }, async () => views.shift()!, async (c) => { sent.push(c); const s = answers.shift()!; return { ok: s === 200, status: s, rev: 20 }; });
    return { out, sent };
  };
  const a = await go([at(9, "doing"), at(11, "doing")], [409, 200]);
  assert.deepEqual(a.sent.map((c) => [c.body.val, c.body.base]), [["todo", 9], ["todo", 11]]);
  assert.equal(a.out.failed, undefined);
  await assert.rejects(go([at(9, "doing"), at(11, "done")], [409]), /또 바뀌어/);
  const twice = at(12, "doing"); // 그새 끝으로 갔다가 다시 돌아온 것
  twice.log.unshift({ ...twice.log[0], n: 6000, at: 6000, who: "성수" });
  await assert.rejects(go([at(9, "doing"), twice], [409]), /또 바뀌어/);
  assert.equal((await go([at(9, "doing")], [423])).out.failed?.status, 423);
});

test("장부에 보내기 — 화면이 늦어도 방금 읽은 값으로 다시 본다", async () => {
  const cur = normalize(fromDesk(desk()))!, sent: DeskCall[] = [];
  const post = async (c: DeskCall) => { sent.push(c); return { ok: true, status: 200, rev: 10 }; };
  await assert.rejects(runDesk({ op: "item", id: "mer-02", patch: { s: "2027-03-01" } }, async () => cur, post), /시작이 끝보다/);
  await assert.rejects(runDesk({ op: "flow", id: "f9", patch: { e: "2027-03-01" } }, async () => cur, post), /지워진/);
  assert.equal(sent.length, 0);
});

test("추가 되돌리기 — 다른 사람이 그 뒤에 고쳤으면 막는다", () => {
  const r = run(base(), { op: "add", team: "the", t: "예시 새 일" }), id = r.log[0].key, edit: Op = { op: "item", id, patch: { note: "확인" } };
  const mine = run(r, edit), other = run({ ...r, me: { name: "서연", boss: false } }, edit);
  assert.equal(canUndo(mine, mine.log[1]), true);
  assert.equal(canUndo(other, other.log[1]), false);
});

test("기록 — 로드맵에 올리지 않은 건과 앞뒤가 같은 줄은 숨기고, 내린 일은 내린 때까지만", () => {
  const r = real([
    { at: 9000, by: "아기", id: "fab-20", key: "st", before: "run", after: "wait" },
    { at: 8900, by: "아기", id: "fab-21", key: "st", before: "run", after: "dec" },
    { at: 8800, by: "아기", id: "fab-03", key: "st", before: "run", after: "wait" }, // 화면에서는 둘 다 하는 중
    { at: 8700, by: "아기", id: "fab-03", key: "", before: "", after: "" },
    { at: 8600, by: "아기", id: "the-09", key: "st", before: "run", after: "done" }, // 내린 뒤의 것
    { at: 8550, by: "아기", id: "fab-22", key: "onroad", before: "0", after: "0" },
    { at: 8500, by: "서연", id: "the-09", key: "onroad", before: "1", after: "0" },
    { at: 8000, by: "서연", id: "the-09", key: "t", before: '"예시 옛 이름"', after: '"예시 내린 일"' },
    { at: 7000, by: "민찬", id: "fab-03", key: "st", before: '"todo"', after: '"doing"' },
  ]);
  assert.deepEqual(r.log.map((l) => l.text), ["「예시 내린 일」 지움", "「예시 옛 이름」 이름을 「예시 내린 일」로 바꿈", "「예시 일」 할 일에서 하는 중으로"]);
  assert.equal(canUndo(r, r.log[0]), true);
  assert.equal(canUndo(r, r.log[2]), true); // 숨긴 줄이 되돌리기를 막지 않는다
});

test("되돌리기 — 시작이 비어 있던 일도 한 번에 전으로 돌아간다", () => {
  const d = desk(); d.items[0].s = "2027-01-03"; d.items[0].e = "2027-01-03";
  d.log = [{ at: 5000, by: "민찬", id: "fab-03", key: "e", before: '"2027-01-20"', after: '"2027-01-03"' }, { at: 4600, by: "민찬", id: "fab-03", key: "s", before: '""', after: '"2027-01-03"' }];
  const r = normalize(fromDesk(d))!;
  assert.equal(r.log.length, 1);
  assert.equal(r.log[0].text, "「예시 일」 1/3 하루로");
  const back = applyOp(r, { op: "undo", n: r.log[0].n }).road;
  assert.deepEqual([it(back, "fab-03").s, it(back, "fab-03").e], ["2027-01-20", "2027-01-20"]);
  // 시작 없이 끝만 뒤로 미룬 것
  d.items[0].s = null; d.items[0].e = "2027-01-15"; d.log = [{ at: 5000, by: "민찬", id: "fab-03", key: "e", before: '"2027-01-10"', after: '"2027-01-15"' }];
  const m = normalize(fromDesk(d))!, day = applyOp(m, { op: "undo", n: m.log[0].n }).road;
  assert.deepEqual([it(day, "fab-03").s, it(day, "fab-03").e], ["2027-01-10", "2027-01-10"]);
  // 날짜가 없던 일에 끝만 적은 것
  d.items[0].s = null; d.items[0].e = "2027-01-15"; d.log = [{ at: 5000, by: "민찬", id: "fab-03", key: "e", before: '""', after: '"2027-01-15"' }];
  const q = normalize(fromDesk(d))!, none = applyOp(q, { op: "undo", n: q.log[0].n }).road;
  assert.deepEqual([it(none, "fab-03").s, it(none, "fab-03").e], ["", ""]);
});
