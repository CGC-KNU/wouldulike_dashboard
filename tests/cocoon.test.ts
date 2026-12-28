import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESET, banned, clampPlaced, closing, codeCard, cover, emptyDeck, missing, parseWork, place, pool, syncPhotos, take, type Placed } from "../src/lib/cocoon/deck";
import { captionOf, josa } from "../src/lib/cocoon/caption";
import { codeFor, deckFromCampaign, eventName, safeBoard, type CodeRow } from "../src/lib/cocoon/campaign";
import { coverTitles, deckFromHub, deckFromMonth, deckFromShop, hubBig, hubCard, hubPicks, hubWho, nextTitle, noNotes, photoSlots, shorten, storeAddr, tidy, usable, type StoreInfo } from "../src/lib/cocoon/auto";
import type { HubItem } from "../src/app/dashboard/admin/hub/hubApi";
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
  assert.ok(cv.t1 && cv.t2?.includes("2곳")); // 표지 제목은 정해진 틀에서 채운다
  assert.deepEqual(unmatched, ["없는집"]);
  const what = missing(deck).map((m) => `${m.n} ${m.what}`);
  for (const w of ["3 주소", "3 쿠폰 혜택"]) assert.ok(what.includes(w), w);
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

test("보드 이름에 금지 기호가 있어도 카드와 캡션에는 안 남는다", () => {
  const { deck } = deckFromCampaign({ ...camp, name: "연말·신년" }, [{ ...stores[0], name: "A—B" }, stores[1]], sat, "x");
  assert.deepEqual(banned({ ...deck, caption: captionOf(deck) }), []);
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

const TODAY = "2026-12-28";
const hub = (o: Partial<HubItem>): HubItem => ({ id: 1, title: "겨울 할인", benefit: "전 품목 30% 할인", provider: "어떤브랜드", status: "접수중", review_state: "approved", tier: 1, apply_from: "2026-12-20", apply_until: "2027-01-03", source_url: "https://example.com/p/1", ...o }) as HubItem;

test("허브: 검증된 것만, 기간이 남은 것만 고를 수 있다", () => {
  assert.ok(usable(hub({}), TODAY));
  assert.ok(usable(hub({ review_state: "auto" }), TODAY));
  assert.ok(usable(hub({ apply_until: TODAY }), TODAY), "마지막 날까지");
  assert.ok(usable(hub({ apply_until: null, status: "상시" }), TODAY));
  assert.ok(!usable(hub({ review_state: "pending" }), TODAY), "검수 대기");
  assert.ok(!usable(hub({ review_state: undefined }), TODAY));
  assert.ok(!usable(hub({ apply_until: "2026-12-27" }), TODAY), "지난 것");
  assert.ok(!usable(hub({ status: "마감" }), TODAY));
  assert.ok(!usable(hub({ apply_until: null, status: "미상" }), TODAY), "기간을 모르는 것");
  assert.ok(!usable(hub({ tier: 3 }), TODAY), "특정 학생회 제휴");
});

test("허브: 같은 행사는 하나만, 점수 높은 순, 검색은 낱말 모두", () => {
  const l = [hub({ id: 1, rank: 1 }), hub({ id: 2, rank: 9 }), hub({ id: 3, rank: 5, title: "다른 행사", benefit: "사은품" })];
  assert.deepEqual(hubPicks(l, TODAY, "all", "all").map((i) => i.id), [2, 3]);
  assert.deepEqual(hubPicks(l, TODAY, "all", "all", "다른 사은품").map((i) => i.id), [3]);
  assert.deepEqual(hubPicks(l, TODAY, "all", "all", "다른 할인").map((i) => i.id), []);
});

test("허브 카드: 조건 달린 무료는 크게 안 쓰고, 검수 메모와 금지 기호는 빠진다", () => {
  assert.equal(hubBig(hub({ title: "무료배송", benefit: "3만원 이상 무료배송" })), "");
  assert.equal(noNotes("음료 증정 (원문 미기재)"), "음료 증정");
  assert.equal(noNotes("학생증 확인 필요"), "학생증 확인 필요");
  for (const a of ["누구나", "전국 누구나(방문객)", "전체", "누구나 (별도 대상 제한 표기 없음)", "제한 표기 없음(원문·이미지)"]) assert.equal(hubWho(hub({ audience: a })), "", a);
  for (const a of ["전체 대학생 중 신입생만", "누구나(온도심 당일 영수증 3만원 이상)", "한국관광대학교 재학생 누구나"]) assert.equal(hubWho(hub({ audience: a })), a);
  assert.equal(hubWho(hub({ audience: "제한 표기 없음 (GS25 결제 고객)" })), "GS25 결제 고객");
  assert.equal(tidy("12월 1일 – 3일 · 대구"), "12월 1일, 3일, 대구");
  assert.equal(tidy("10–20%"), "10~20%");
  const long = "첫 문장은 이 정도 길이로 충분히 깁니다. ".repeat(12);
  assert.ok(shorten(long).length <= 130 && shorten(long).endsWith("."));
  const c = hubCard(hub({ title: "A · B – C", benefit: long }));
  assert.equal(c.src?.full, long);
  assert.equal(c.src?.check, "사람 검수");
  assert.equal(c.date, "12월 20일 ~ 1월 3일");
  assert.equal(hubCard(hub({ provider: "고고싱(gogosing_official)" })).chip, "고고싱");
  assert.equal(hubCard(hub({ source_url: "javascript:alert(1)" })).src?.url, "");
});

test("허브 초안은 사진 없이도 채울 것이 없고, 날이 지나면 막힌다", async () => {
  const d = deckFromHub([hub({}), hub({ id: 2, title: "다른 것", benefit: "1+1 – 전 매장" })]);
  assert.deepEqual(d.cards.map((c) => c.k), ["표지", "혜택", "혜택", "마무리"]);
  const full = { ...d, caption: captionOf(d) };
  assert.deepEqual(missing(full, TODAY), []);
  assert.deepEqual(banned(full), []);
  assert.deepEqual(missing(full, "2027-01-04").map((m) => `${m.n} ${m.what}`), ["2 기간이 지난 혜택", "3 기간이 지난 혜택"]);
  const size = async () => ({ w: 1, h: 1 });
  const back = await parseWork(JSON.parse(JSON.stringify(full)), size);
  assert.deepEqual(back?.cards[1].src, d.cards[1].src);
  const evil = JSON.parse(JSON.stringify(full)); evil.cards[1].src.url = "javascript:alert(1)";
  assert.equal((await parseWork(evil, size))?.cards[1].src?.url, "");
});

const info = (o: Partial<StoreInfo> = {}): StoreInfo => ({ rid: 7, name: "주비 두루향기롭다", address: "대학로15길 17-1 주비 두루향기롭다", description: "", menu: "", campus: "경북대", photos: [], ...o });
test("이달의 쿠폰: 이름 · 주소 · 한정쿠폰이 들어가고, 없는 쿠폰은 빈칸", () => {
  assert.equal(storeAddr("대학로15길 17-1 주비 두루향기롭다", "주비 두루향기롭다"), "대학로15길 17-1");
  assert.equal(storeAddr("대학로 80", "가게"), "대학로 80");
  const d = deckFromMonth([info(), info({ rid: 8, name: "둘째집", address: "대학로 2" })], [{ restaurant_id: 7, benefit: "음료 무료", benefit_subtitle: "2인 이상" }], 1);
  const [, a, b] = d.cards;
  assert.deepEqual([a.name, a.addr, a.school, a.a, a.b, a.c], ["주비 두루향기롭다", "대학로15길 17-1", "경북대", "1월 쿠폰", "음료 무료", "2인 이상"]);
  assert.equal(b.b, "");
  assert.deepEqual(missing(d, TODAY).filter((m) => m.what === "쿠폰 혜택").map((m) => m.n), [3]);
  assert.deepEqual(photoSlots(d).map((s) => [s.rid, s.n]), [[7, 0], [8, 0]]);
});

test("매장 소개: 메뉴 카드는 사진 수만큼, 같은 매장 사진은 차례로", () => {
  const d = deckFromShop(info({ menu: "국밥, 수육, 냉면", photos: ["a", "b", "c"] }));
  assert.deepEqual(d.cards.map((c) => c.k), ["표지", "장소", "메뉴", "메뉴", "마무리"]);
  assert.deepEqual(photoSlots(d).map((s) => s.n), [0, 1, 2]);
  assert.equal(deckFromShop(info()).cards.length, 3);
  const c = deckFromShop(info({ menu: "국밥", description: "오래된 집" }));
  assert.equal(c.cards[2].g1, "", "가게 소개를 메뉴 설명으로 쓰지 않는다");
  assert.match(captionOf(c), /오래된 집/);
});

test("표지 제목은 차례로 돌고, 손으로 고친 제목이면 첫 번째부터", () => {
  const d = deckFromMonth([info()], [], 1), l = coverTitles(d);
  assert.equal(d.cards[0].t1, l[0][0]);
  assert.deepEqual(nextTitle(d), l[1]);
  assert.deepEqual(nextTitle({ ...d, cards: d.cards.map((c) => (c.k === "표지" ? { ...c, t1: "직접" } : c)) }), l[0]);
  assert.equal(nextTitle(PRESET.notice()), null);
});

test("쿠폰 코드: 이름을 품고 기간이 겹치는 코드가 하나일 때만", () => {
  const row = (o: Partial<CodeRow>): CodeRow => ({ code: "BYE2026", title: "[연말 캠페인 쿠폰]", state: "open", wallet: "special", start_at: "2026-12-21T22:00:00+09:00", end_at: "2027-01-01T23:59:00+09:00", ...o });
  assert.equal(codeFor(camp, [row({})], 40), "bye2026");
  assert.equal(codeFor(camp, [row({}), row({ code: "BYE2" })], 40), "", "둘이면 사람이 고른다");
  assert.equal(codeFor(camp, [row({ start_at: "2025-12-01", end_at: "2025-12-31" })], 40), "", "작년 것");
  assert.equal(codeFor(camp, [row({ start_at: "2026-12-28", end_at: "2026-12-29" })], 40), "", "캠페인 며칠만 쓸 수 있는 코드");
  assert.equal(codeFor(camp, [row({ state: "closed" })], 40), "");
});
