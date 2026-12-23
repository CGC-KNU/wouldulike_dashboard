import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESET, banned, clampPlaced, closing, codeCard, cover, emptyDeck, missing, parseWork, place, pool, syncPhotos, take, type Placed } from "../src/lib/cocoon/deck";
import { captionOf, josa } from "../src/lib/cocoon/caption";
import { codeFor, deckFromCampaign, eventName, safeBoard, type CodeRow } from "../src/lib/cocoon/campaign";
import { palette } from "../src/lib/cocoon/color";
import { zip } from "../src/lib/cocoon/zip";
import type { BoardCampaign, BoardStore, SatStore } from "../src/app/dashboard/admin/campaign/campaignApi";

const camp: BoardCampaign = { id: "c1", name: "연말", start: "2026-12-22", end: "2027-01-01", concept: "", guide: "", status: "", links: [{ storeId: "b1", coupon: "음료 무료", conditions: "2인 이상" }, { storeId: "b2" }] };
const stores: BoardStore[] = [{ id: "b1", name: "가게 경북대점", area: "경북대", location: "대학로 1", category: "한식" }, { id: "b2", name: "없는집", area: "경북대", location: "", category: "한식" }];
const sat: SatStore[] = [{ restaurant_id: 7, name: "가게 경북대점", tier: null, is_affiliate: true, campus: "경북대", contract_ends_on: null, mode: null }];
const ph = { d: "data:image/jpeg;base64,AAAA", w: 1200, h: 1600 };
const at = (key: string, o: Partial<Placed> = {}): Placed => ({ key, z: 1, x: 0, y: 0, ...o });

test("캠페인을 고르면 매장 · 쿠폰 · 기간 · 코드가 채워지고, 없는 값은 빈칸으로 남는다", () => {
  const { deck, unmatched } = deckFromCampaign(camp, stores, sat, "end26");
  assert.deepEqual(deck.cards.map((c) => c.k), ["표지", "장소", "장소", "쿠폰 코드"]);
  const [cv, a, b, code] = deck.cards;
  assert.deepEqual([a.name, a.addr, a.b, a.c, a.rid], ["가게 경북대점", "대학로 1", "음료 무료", "2인 이상", 7]);
  assert.deepEqual([b.name, b.addr, b.b, b.rid], ["없는집", "", "", null]);
  assert.equal(code.b, "end26");
  assert.match(code.c ?? "", /2026-12-22.*2027-01-01/);
  assert.equal(cv.t1, "");
  assert.deepEqual(unmatched, ["없는집"]);
  const what = missing(deck).map((m) => `${m.n} ${m.what}`);
  for (const w of ["1 제목", "3 주소", "3 쿠폰 혜택"]) assert.ok(what.includes(w), w);
  assert.ok(!what.includes("2 주소"));
});

test("매장이 없는 캠페인은 빈 매장 카드 한 장, 코드를 못 찾으면 채울 것에 뜬다", () => {
  const { deck } = deckFromCampaign({ ...camp, links: [] }, stores, sat, "");
  assert.equal(deck.cards.filter((c) => c.k === "장소").length, 1);
  assert.ok(missing(deck).some((m) => m.what === "쿠폰 코드"));
});

test("쿠폰 코드는 캠페인 이름으로 찾고 소문자로, 못 읽었으면 빈칸", () => {
  const row = (code: string, title: string, state: CodeRow["state"]): CodeRow => ({ code, title, state, wallet: "special" });
  assert.equal(codeFor(camp, null, 50), "");
  assert.equal(codeFor(camp, [row("OTHER", "다른 것", "open")], 50), "");
  assert.equal(codeFor(camp, [row("OLD26", "연말", "closed"), row("END26", "연말", "open")], 50), "end26");
  assert.equal(codeFor(camp, [row("OLD26", "연말", "closed")], 50), "");
  assert.equal(eventName("연말"), "연말 기획전");
  assert.equal(eventName("연말 캠페인"), "연말 캠페인");
});

test("표지와 마지막 장은 내용 장 사진만 쓰고, 자르기를 물려받고, 안 쓰는 사진은 버린다", () => {
  const d = emptyDeck("camp", [cover({ photo: at("x") }), place({ photo: at("a", { z: 2, x: 100 }) }), codeCard()], { photos: { x: ph, a: ph } });
  const { deck, changed } = syncPhotos(d);
  assert.deepEqual(changed, [1]);
  assert.equal(deck.cards[0].photo?.key, "a");
  assert.equal(deck.cards[0].photo?.z, 2);
  assert.equal(deck.cards[2].photo?.key, "a");
  assert.deepEqual(Object.keys(deck.photos), ["a"]);
  // 내용 장이 늘면 마지막 장은 새 사진을 따라가고, 직접 고른 뒤에는 그대로다
  const more = { ...deck, photos: { a: ph, b: ph }, cards: [deck.cards[0], deck.cards[1], place({ photo: at("b") }), deck.cards[2]] };
  const next = syncPhotos(more).deck;
  assert.deepEqual([next.cards[0].photo?.key, next.cards[3].photo?.key], ["a", "b"]);
  const hand = syncPhotos({ ...next, cards: next.cards.map((c, i) => (i === 3 ? { ...c, photo: at("a") } : c)) }).deck;
  assert.equal(hand.cards[3].photo?.key, "a");
  assert.equal(take(pool(deck)[0], [324, 340], ph).key, "a");
});

test("보드 값의 모양이 이상해도 죽지 않는다", () => {
  const b = safeBoard({ campaigns: [null, 3, { id: "x", name: { a: 1 }, start: 20261222, end: null, links: null }, { id: "y", name: "<b>연말</b>", start: "2026-12-22", end: "2027-01-01", links: [null, { storeId: "s", coupon: 5 }] }, { id: "z", deleted: true }], stores: [{ id: "s", name: 1, area: 2, location: [] }] });
  assert.deepEqual(b.campaigns.map((c) => [c.id, c.name, c.start]), [["x", "", ""], ["y", "<b>연말</b>", "2026-12-22"]]);
  for (const c of b.campaigns) assert.ok(captionOf(deckFromCampaign(c, b.stores, sat, "").deck));
  assert.deepEqual(safeBoard("이상한 값"), { campaigns: [], stores: [] });
});

test("캡션이 비면 채울 것에 뜨고, 긴 글도 다시 열면 그대로다", async () => {
  const body = "가".repeat(1500);
  const d = emptyDeck("notice", [{ ...PRESET.notice().cards[1], k: "공지 내용", t1: "제목", body }]);
  assert.ok(missing(d).some((m) => m.what === "캡션"));
  assert.equal((await parseWork(d, async () => ({ w: 1, h: 1 })))?.cards[0].body, body);
});

test("사진은 틀 밖으로 비지 않는다", () => {
  const p = clampPlaced(at("a", { z: 9, x: 99999, y: -99999 }), ph, [1080, 1440]);
  assert.deepEqual([p.z, p.x, p.y], [3, 1080, -1440]);
});

test("캡션: 조사, 빈 값 건너뛰기, 금지 기호", () => {
  assert.equal(josa("모임", "을", "를"), "모임을");
  assert.equal(josa("파티", "을", "를"), "파티를");
  const { deck } = deckFromCampaign(camp, stores, sat, "end26");
  const cap = captionOf(deck);
  assert.match(cap, /📍 가게 경북대점 \| 대학로 1\n음료 무료 \(2인 이상\)/);
  assert.match(cap, /쿠폰 코드: end26/);
  assert.doesNotMatch(cap, /undefined|null|[·–—]/);
  assert.deepEqual(banned({ ...deck, caption: "가 · 나" }), ["캡션"]);
  for (const t of Object.keys(PRESET) as (keyof typeof PRESET)[]) assert.doesNotMatch(captionOf(PRESET[t]()), /undefined|null|[·–—]/);
});

test("작업 파일은 다시 열면 같고, 모양이 다르거나 바깥 주소 사진이면 받지 않는다", async () => {
  const size = async () => ({ w: 1200, h: 1600 });
  const d = syncPhotos(emptyDeck("camp", [cover({ t1: "제목" }), place({ name: "가게", photo: at("a") }), closing()], { photos: { a: ph } })).deck;
  const back = await parseWork(JSON.parse(JSON.stringify(d)), size);
  assert.equal(back?.cards.length, 3);
  assert.equal(back?.cards[1].name, "가게");
  assert.ok(back?.cards[1].photo);
  assert.equal(await parseWork({ cards: [{ k: "이상한 것" }] }, size), null);
  assert.equal(await parseWork(null, size), null);
  const bad = await parseWork({ v: 4, type: "camp", cards: [{ k: "장소", photo: { key: "a", z: 1, x: 0, y: 0 } }], photos: { a: { d: "https://example.com/a.jpg", w: 1, h: 1 } } }, size);
  assert.equal(bad?.cards[0].photo ?? null, null);
});

test("강조색 후보는 최대 4개이고, zip 은 파일 이름을 담는다", () => {
  const px = new Uint8ClampedArray(90 * 120 * 4).map((_, i) => [230, 40, 40, 255][i % 4]);
  const p = palette(px);
  assert.ok(p.length >= 1 && p.length <= 4);
  for (const h of p) assert.match(h, /^#[0-9A-F]{6}$/i);
  const z = Buffer.from(zip([{ name: "01.png", data: new Uint8Array([1, 2, 3]) }]));
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.ok(z.includes("01.png"));
});
