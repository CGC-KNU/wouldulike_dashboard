"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconDeviceFloppy, IconDownload, IconFolderOpen, IconRefresh } from "@tabler/icons-react";
import { Button, Notice, Spinner, focusRing, surface } from "../_shared/ui";
import { campusOf, readWorkspace, todayKst, type BoardCampaign, type SatStore } from "../campaign/campaignApi";
import { loadHub, type HubFeed } from "../hub/hubApi";
import { CARD_MAX, H, PRESET, TYPE_LABEL, W, banned, clampPlaced, copyCard, frameOf, missing, parseWork, picksOnly, syncPhotos, type Card, type Deck, type Slot } from "@/lib/cocoon/deck";
import { deckFromHub, deckFromMonth, deckFromShop, nextTitle, photoSlots, storeName, storePatch, tidy, type StoreInfo, type Usual } from "@/lib/cocoon/auto";
import { captionOf } from "@/lib/cocoon/caption";
import { codeFor, deckFromCampaign, safeBoard, type CodeRow } from "@/lib/cocoon/campaign";
import { palette } from "@/lib/cocoon/color";
import { coverPixels, drawCard, hitTest, loadAssets, loadImage, ticketPos, type Art, type Hit } from "@/lib/cocoon/draw";
import { zip } from "@/lib/cocoon/zip";
import CardPanel from "./CardPanel";
import Start from "./Start";
import { bestPhotos, download, fetchPhoto, keepLate, keepWork, lastWork, readPhoto, storeInfo, stretch } from "./cocoonIo";

/**
 * Cocoon — 카드뉴스 만들기 (1223 민열님 · 쓰는 사람 아윤).
 *
 *   첫 화면(Start): 종류를 고르고 캠페인 · 허브 혜택 · 매장을 고르면 표지부터 마지막 장까지 채워진다(1228). 매장 카드는 등록 사진까지 넣는다.
 *   편집 화면: 왼쪽 카드 목록 · 가운데 카드 · 오른쪽 사진과 글. 다 되면 PNG 와 캡션을 zip 으로 받는다.
 *
 * 캠페인 보드, 허브, 매장 정보는 **읽기만** 한다. 작업은 이 브라우저(IndexedDB)와 작업 파일에만 남고 서버에는 올라가지 않는다.
 * Papillon 과는 데이터도 코드도 섞이지 않는다.
 */

type Sat = { stores: SatStore[]; available: boolean } | null;
type Board = ReturnType<typeof safeBoard>;
type CodeInfo = { codes: CodeRow[]; titleMax: number; usual: Usual[] };
/** 이보다 크게 늘려야 카드가 차는 사진은 흐릿하다 */
const SOFT = 1.6;

export default function Cocoon() {
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [assetErr, setAssetErr] = useState(false);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [saved, setSaved] = useState<Deck | null>(null);
  const [checked, setChecked] = useState(false); // 하던 작업이 있는지 다 읽었는지 — 그 전에 새로 시작하면 덮어쓴다
  const [cur, setCur] = useState(0);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [colors, setColors] = useState<string[]>([]);
  const [ws, setWs] = useState<Board | null>(null);
  const [wsErr, setWsErr] = useState("");
  const [sat, setSat] = useState<Sat>(null);
  const [codes, setCodes] = useState<CodeInfo | "none" | null>(null);

  const [hub, setHub] = useState<HubFeed | "err" | null>(null);
  const [filling, setFilling] = useState(false);

  const now = useRef<Deck | null>(null);
  const job = useRef(0); // 사진을 넣는 동안 다른 작업을 열면 먼저 것은 버린다
  const imgs = useRef(new Map<string, HTMLImageElement>());
  const openFile = useRef<HTMLInputElement>(null);
  const getImg = useCallback((k: string) => imgs.current.get(k), []);

  const say = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 5000); return () => clearTimeout(t); }, [toast]);

  const assets = useCallback(() => { setAssetErr(false); loadAssets().then(setLogo, () => setAssetErr(true)); }, []);
  useEffect(() => { assets(); }, [assets]);

  /* ── 읽기: 보드 · 세틀라이트 매장 · 쿠폰 코드 ── */
  const loadBoard = useCallback(() => {
    setWsErr("");
    readWorkspace().then((w) => setWs(safeBoard(w)), (e: Error) => setWsErr(e.message));
  }, []);
  useEffect(() => {
    loadBoard();
    fetch("/api/campaign/stores", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: Sat) => setSat(d ?? { stores: [], available: false }), () => setSat({ stores: [], available: false }));
    fetch("/api/dashboard/admin/issue-codes", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d: { codes?: CodeRow[]; pool?: Usual[]; limits?: { title_max?: number } } | null) => setCodes(d && Array.isArray(d.codes) ? { codes: d.codes, titleMax: d.limits?.title_max ?? 50, usual: Array.isArray(d.pool) ? d.pool : [] } : "none"), () => setCodes("none"));
  }, [loadBoard]);
  // 허브는 6MB 가까이 돼서 「팝업과 세일」을 고를 때만 읽는다
  const readHub = useCallback(() => { setHub(null); void loadHub().then((h) => setHub(h ?? "err")); }, []);

  /* ── 바꾸기: 규칙(사진) → 강조색 → 캡션을 늘 같은 순서로 맞춘다 ── */
  const settle = useCallback((d: Deck): Deck => {
    const { deck: s, changed } = syncPhotos(d);
    let next = s;
    const px = coverPixels(next, getImg), pal = px ? palette(px) : [];
    setColors(pal);
    if (next.auto && px) next = { ...next, accent: pal[0] ?? "#FFE175" };
    if (!next.capHand) next = { ...next, caption: captionOf(next) };
    if (changed.length) say(`${changed.join(", ")}번 카드 사진은 내용 장에 없는 사진이라 내용 장 사진으로 바꿨습니다.`);
    return next;
  }, [getImg, say]);
  const put = useCallback((d: Deck | null, light = false) => {
    const next = d && !light ? settle(d) : d;
    now.current = next; setDeck(next);
  }, [settle]);
  const patch = useCallback((p: Partial<Deck>) => { if (now.current) put({ ...now.current, ...p }); }, [put]);
  const patchCard = useCallback((id: string, p: Partial<Card>, light = false) => {
    const d = now.current;
    if (d) put({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...p } : c)) }, light);
  }, [put]);

  /* ── 자동 저장 · 이어 하기 ── */
  const restore = useCallback(async (raw: unknown): Promise<Deck | null> => {
    const d = await parseWork(raw, async (src) => { const i = await loadImage(src); return { w: i.naturalWidth, h: i.naturalHeight }; });
    if (d) for (const [k, p] of Object.entries(d.photos)) imgs.current.set(k, await loadImage(p.d));
    return d;
  }, []);
  useEffect(() => { let dead = false; lastWork().then(restore).then((d) => { if (!dead) { setSaved(d); setChecked(true); } }, () => { if (!dead) setChecked(true); }); return () => { dead = true; }; }, [restore]);
  const keepErr = useRef(false);
  const unsaved = useRef<Deck | null>(null);
  const flush = useCallback(() => {
    const d = unsaved.current;
    if (!d) return;
    unsaved.current = null;
    keepWork(d).then(() => { keepErr.current = false; }, () => { if (!keepErr.current) say("이 브라우저에 자동 저장하지 못했습니다. 「작업 저장」으로 파일을 받아 두세요."); keepErr.current = true; });
  }, [say]);
  useEffect(() => {
    if (!deck) return;
    unsaved.current = deck;
    const t = setTimeout(flush, 700);
    return () => clearTimeout(t);
  }, [deck, flush]);
  // 700ms 를 기다리는 사이 다른 탭으로 가거나 창을 닫아도 마지막 글자까지 남긴다
  useEffect(() => {
    const leave = () => { if (unsaved.current) keepLate(unsaved.current); flush(); };
    window.addEventListener("pagehide", leave); document.addEventListener("visibilitychange", flush);
    return () => { window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", flush); flush(); };
  }, [flush]);

  /* ── 등록 사진 자동으로 넣기 — 사진이 빈 매장 카드만. 그 사이 사람이 넣은 사진은 덮지 않는다 ── */
  const setPhoto = useCallback((id: string, got: Awaited<ReturnType<typeof readPhoto>>, over = false) => {
    const d = now.current, c = d?.cards.find((x) => x.id === id);
    if (!d || !c || (c.photo && !over)) return false;
    imgs.current.set(got.key, got.img);
    put({ ...d, photos: { ...d.photos, [got.key]: got.photo }, cards: d.cards.map((x) => (x.id === id ? { ...x, photo: clampPlaced({ key: got.key, z: 1, x: 0, y: 0 }, got.photo, frameOf(c, "photo")) } : x)) });
    return true;
  }, [put]);
  const fillPhotos = useCallback(async (d: Deck) => {
    const run = ++job.current, slots = photoSlots(d), rids = [...new Set(slots.map((s) => s.rid))];
    if (!rids.length) { setFilling(false); return; }
    setFilling(true);
    let put1 = 0; const soft: string[] = [], none: string[] = [];
    const name = (rid: number) => d.cards.find((c) => c.k === "장소" && c.rid === rid)?.name || "매장";
    const queue = [...rids];
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let rid = queue.shift(); rid !== undefined; rid = queue.shift()) {
        const got = await storeInfo(rid).then(bestPhotos).catch(() => []);
        if (run !== job.current) return;
        if (!got.length) none.push(name(rid));
        for (const s of slots.filter((x) => x.rid === rid)) {
          const g = got[s.n];
          if (!g || now.current?.cards.find((c) => c.id === s.id)?.rid !== rid || !setPhoto(s.id, g)) continue;
          put1++;
          if (stretch(g.photo) > SOFT && !soft.includes(name(rid))) soft.push(name(rid));
        }
      }
    }));
    if (run !== job.current) return;
    setFilling(false);
    const n: string[] = [];
    if (put1) n.push(`등록 사진 ${put1}장을 넣었습니다. 와이파이 비밀번호나 QR이 없는지 봐 주세요.`);
    if (put1 && d.cards.some((c) => c.k === "메뉴")) n.push("메뉴 이름과 사진이 서로 맞는지도 봐 주세요.");
    if (soft.length) n.push(`사진이 작아 흐릴 수 있는 매장: ${soft.join(", ")}.`);
    if (none.length) n.push(`등록 사진을 가져오지 못한 매장: ${none.join(", ")}. 사진을 직접 올려 주세요.`);
    if (n.length) setNotes((l) => [...l, ...n]);
  }, [setPhoto]);

  const start = useCallback((d: Deck, n: string[] = []) => { job.current++; setFilling(false); setCur(0); setNotes(n); setToast(null); put(d); }, [put]);
  const begin = useCallback((d: Deck, n: string[] = []) => { start(d, n); void fillPhotos(d); }, [start, fillPhotos]);
  const startCampaign = useCallback((c: BoardCampaign) => {
    if (!ws) return;
    const info = codes && codes !== "none" ? codes : null;
    const code = codeFor(c, info?.codes ?? null, info?.titleMax ?? 50);
    const { deck: d, unmatched } = deckFromCampaign(c, ws.stores, sat?.available ? sat.stores : [], code);
    const n: string[] = [];
    if (!c.links.length) n.push("이 캠페인은 참여 매장이 아직 없어 빈 매장 카드 한 장을 넣었습니다.");
    if (!code) n.push(info ? "이 캠페인 이름으로 지금 쓸 수 있는 쿠폰 코드를 찾지 못했습니다." : "쿠폰 코드 목록을 읽지 못했습니다. 코드를 직접 적어 주세요.");
    if (sat?.available && unmatched.length) n.push(`세틀라이트에서 같은 이름을 찾지 못한 매장: ${unmatched.join(", ")}. 등록 사진을 쓰려면 매장을 직접 골라 주세요.`);
    begin(d, n);
  }, [ws, codes, sat, begin]);
  const startPop = useCallback((ids: number[]) => {
    if (!hub || hub === "err") return;
    const list = ids.flatMap((id) => hub.items.find((i) => i.id === id) ?? []);
    start(deckFromHub(list), [`허브 혜택 ${list.length}건을 넣었습니다. 카드마다 출처와 기간을 열어 한 번 더 봐 주세요.`]);
  }, [hub, start]);
  /** 매장 정보를 못 읽은 곳은 목록에 있는 이름과 학교만 */
  const readStores = useCallback(async (rids: number[]) => {
    const bad: string[] = [];
    const list = await Promise.all(rids.map((rid) => {
      const s = sat?.stores.find((x) => x.restaurant_id === rid), school = s?.campus ? campusOf({ area: s.campus }) : "";
      return storeInfo(rid).then((i): StoreInfo => ({ ...i, name: i.name || s?.name || "", campus: school || i.campus }), (): StoreInfo => { bad.push(s?.name ?? ""); return { rid, name: s?.name ?? "", address: "", description: "", menu: "", campus: school, photos: [] }; });
    }));
    return { list, notes: bad.length ? [`매장 정보를 읽지 못한 곳: ${bad.join(", ")}. 주소는 직접 적어 주세요.`] : [] };
  }, [sat]);
  const usual = codes && codes !== "none" ? codes.usual : null;
  const startStores = useCallback(async (rids: number[], month?: number) => {
    const run = ++job.current;
    setBusy(true);
    const { list, notes: n } = await readStores(rids);
    setBusy(false);
    if (run !== job.current || now.current) return; // 기다리는 동안 다른 작업을 열었으면 덮지 않는다
    if (!month) { begin(deckFromShop(list[0]), n); return; }
    const empty = list.filter((s) => !usual?.some((u) => u.restaurant_id === s.rid && u.benefit)).map((s) => s.name);
    if (empty.length < list.length) n.push(`쿠폰 혜택은 지금 앱에 걸린 한정쿠폰 내용입니다. ${month}월에 바뀌는 매장이 있으면 고쳐 주세요.`);
    if (empty.length) n.push(`한정쿠폰을 찾지 못한 매장: ${empty.join(", ")}. 혜택을 직접 적어 주세요.`);
    begin(deckFromMonth(list, usual ?? [], month), n);
  }, [readStores, usual, begin]);
  /**
   * 카드에서 매장을 고르거나 「이 매장 정보로 채우기」를 눌렀을 때.
   * 이름이 비었거나 앞서 고른 매장 이름 그대로면 통째로 바꾸고, 손으로 적은 이름이면 빈칸만 채운다. 바꾸기 전으로 되돌릴 수 있다.
   */
  const picks = useRef(new Map<string, { base: Card; photos: Deck["photos"] }>());
  const pickStore = useCallback(async (id: string, rid: number | null, force = false) => {
    const d0 = now.current, c0 = d0?.cards.find((c) => c.id === id);
    if (!d0 || !c0) return;
    // 읽는 동안 또 고르면 마지막 것만 반영하고, 견주는 기준은 처음 고르기 전 카드다
    const mine = { base: picks.current.get(id)?.base ?? c0, photos: picks.current.get(id)?.photos ?? d0.photos };
    picks.current.set(id, mine);
    patchCard(id, { rid });
    if (!rid) { picks.current.delete(id); return; }
    const { list: [s], notes: bad } = await readStores([rid]);
    const got = await bestPhotos(s).catch(() => []);
    if (picks.current.get(id) !== mine) return;
    picks.current.delete(id);
    const d = now.current, c = d?.cards.find((x) => x.id === id), base = mine.base;
    if (!d || !c || c.rid !== rid) return;
    const swap = force || !base.name?.trim() || base.name === tidy(storeName(sat?.stores ?? [], base.rid));
    let set: Partial<Card> = {};
    if (c.k === "장소") {
      const u = d.type === "month" ? usual?.find((x) => x.restaurant_id === rid) : undefined;
      const full: Partial<Card> = { ...storePatch(s), ...(d.type === "month" ? { b: tidy(u?.benefit), c: tidy(u?.benefit_subtitle) } : d.type === "shop" ? { body: tidy(s.description) } : {}) };
      // 읽는 동안 손으로 고친 칸은 그대로 둔다
      set = Object.fromEntries(Object.entries(full).filter(([k]) => { const f = k as keyof Card; return c[f] === base[f] ? swap || !c[f] : false; }));
    }
    const changed = base.rid !== rid && swap && c.k === "장소", first = got.find((g) => !d.photos[g.key]) ?? got[0];
    const still = c.photo?.key === base.photo?.key; // 그 사이 사람이 올린 사진은 덮지 않는다
    patchCard(id, set);
    const put1 = Boolean(first && still && (!c.photo || changed)) && setPhoto(id, first, true);
    const text = bad[0] ?? `${s.name} 정보를 넣었습니다.${put1 ? " 사진에 와이파이 비밀번호나 QR이 없는지 봐 주세요." : !got.length ? " 쓸 수 있는 등록 사진이 없습니다." : ""}`;
    say(text + (changed && !put1 && still && c.photo ? " 사진은 앞 매장 것 그대로이니 바꿔 주세요." : ""), () => {
      // 되돌리기는 자동으로 넣은 칸만 — 그 뒤 손으로 고친 것은 그대로
      const n = now.current, x = n?.cards.find((y) => y.id === id);
      if (!n || !x) return;
      const back: Partial<Card> = Object.fromEntries(Object.keys(set).filter((k) => x[k as keyof Card] === set[k as keyof Card]).map((k) => [k, base[k as keyof Card]]));
      if (put1 && x.photo?.key === first.key) back.photo = base.photo;
      if (x.rid === rid) back.rid = base.rid;
      put({ ...n, photos: { ...mine.photos, ...n.photos }, cards: n.cards.map((y) => (y.id === id ? { ...y, ...back } : y)) });
    });
  }, [patchCard, readStores, sat, usual, setPhoto, say, put]);
  const home = useCallback(() => { job.current++; setFilling(false); flush(); setSaved(now.current); setNotes([]); setToast(null); put(null); }, [put, flush]);

  const openWork = useCallback(async (f: File) => {
    const d = await f.text().then((t) => restore(JSON.parse(t))).catch(() => null);
    if (d) start(d); else say("Cocoon 작업 파일이 아닙니다.");
  }, [restore, start, say]);

  /* ── 사진 넣기 ── */
  const addPhoto = useCallback(async (get: () => Promise<Blob>, name: string, id: string, slot: Slot) => {
    setBusy(true);
    try {
      const { key, photo, img } = await readPhoto(await get(), name);
      const d = now.current, c = d?.cards.find((x) => x.id === id);
      if (!d || !c) return;
      imgs.current.set(key, img);
      const placed = clampPlaced({ key, z: 1, x: 0, y: 0 }, photo, frameOf(c, slot));
      put({ ...d, photos: { ...d.photos, [key]: photo }, cards: d.cards.map((x) => (x.id === id ? { ...x, [slot]: placed } : x)) });
    } catch (e) { say((e as Error).message); } finally { setBusy(false); }
  }, [put, say]);

  const idx = deck ? Math.min(cur, deck.cards.length - 1) : 0;
  const card = deck?.cards[idx] ?? null;
  const art = useMemo<Art | null>(() => (logo && deck ? { logo, img: getImg, accent: deck.accent, label: deck.label, photos: deck.photos } : null), [logo, getImg, deck?.accent, deck?.label, deck?.photos]); // eslint-disable-line react-hooks/exhaustive-deps

  const gaps = useMemo(() => (deck ? missing(deck, todayKst()) : []), [deck]);
  const bad = useMemo(() => (deck ? banned(deck) : []), [deck]);

  const exportAll = useCallback(async () => {
    const d = now.current;
    if (!d || !logo) return;
    // 화면을 열어 둔 채 날이 바뀌면 아까 한 점검이 낡는다
    if (missing(d, todayKst()).length) { put({ ...d }); say("채울 것이나 기간이 지난 혜택이 있습니다. 위 목록을 봐 주세요."); return; }
    setBusy(true);
    try {
      const a: Art = { logo, img: getImg, accent: d.accent, label: d.label, photos: d.photos }, files: { name: string; data: Uint8Array }[] = [], over: number[] = [];
      for (const [n, c] of d.cards.entries()) {
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        if (drawCard(cv, c, a)) over.push(n + 1);
        const b = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
        if (!b) throw new Error("그림을 만들지 못했습니다.");
        files.push({ name: `${String(n + 1).padStart(2, "0")}.png`, data: new Uint8Array(await b.arrayBuffer()) });
      }
      if (over.length) { say(`${over.join(", ")}번 카드 글이 넘칩니다. 줄이거나 카드를 나눠 주세요.`); return; }
      if (d.caption) files.push({ name: "caption.txt", data: new TextEncoder().encode(d.caption) });
      download(new Blob([zip(files) as BlobPart], { type: "application/zip" }), `Cocoon_${(d.from || TYPE_LABEL[d.type]).replace(/[\\/:*?"<>|]/g, "")}.zip`);
      say(`카드 ${d.cards.length}장과 캡션을 받았습니다.`);
    } catch (e) { say((e as Error).message); } finally { setBusy(false); }
  }, [logo, getImg, say, put]);

  const pickFile = <input ref={openFile} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openWork(f); }} />;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 md:px-6 md:pb-10">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-[-0.025em] text-gray-900">{deck ? `${deck.from || TYPE_LABEL[deck.type]} 카드뉴스` : "카드뉴스 만들기"}</h1>
          <p className="mt-1 text-[12.5px] text-gray-500">{deck ? `카드 ${deck.cards.length}장, 이 브라우저에 자동 저장` : "고르면 표지부터 마지막 장까지 채워집니다. 확인하고 고치기만 하세요"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pickFile}
          {deck && <Button variant="ghost" icon={<IconArrowLeft />} onClick={home}>처음으로</Button>}
          <Button variant="ghost" icon={<IconFolderOpen />} onClick={() => openFile.current?.click()}>작업 열기</Button>
          {deck && <Button icon={<IconDeviceFloppy />} onClick={() => download(new Blob([JSON.stringify(deck)], { type: "application/json" }), `Cocoon_${(deck.from || TYPE_LABEL[deck.type]).replace(/[\\/:*?"<>|]/g, "")}_작업.json`)}>작업 저장</Button>}
          {deck && <Button variant="primary" icon={busy ? <Spinner size={14} /> : <IconDownload />} disabled={busy || filling || !logo || gaps.length > 0 || bad.length > 0} onClick={() => void exportAll()}>PNG와 캡션 받기</Button>}
          {!deck && <Button variant="ghost" icon={<IconRefresh />} onClick={loadBoard} aria-label="캠페인 새로고침" />}
        </div>
      </header>

      {assetErr && <div className="mb-4"><Notice tone="red" title="글꼴을 불러오지 못했습니다"><button type="button" className="underline" onClick={assets}>다시 불러오기</button></Notice></div>}

      {!deck && <Start ws={ws} err={wsErr} waiting={!sat || !codes || !checked} checked={checked} busy={busy} saved={saved} sat={sat} usual={usual} hub={hub} onHub={readHub}
        onCampaign={startCampaign} onPop={startPop} onMonth={(r, m) => void startStores(r, m)} onShop={(r) => void startStores([r])} onBlank={(t) => start(PRESET[t]())} onResume={() => saved && start(saved)} onReload={loadBoard} />}

      {deck && card && (
        <>
          {(filling || gaps.length > 0 || bad.length > 0 || notes.length > 0) && (
            <div className="mb-4 space-y-2">
              {notes.length > 0 && <Notice tone="blue" title="불러온 결과">{notes.map((n) => <p key={n}>{n}</p>)}<button type="button" className={`mt-1 rounded underline underline-offset-2 ${focusRing}`} onClick={() => setNotes([])}>확인했습니다</button></Notice>}
              {filling && <p role="status" className="flex items-center gap-2 text-[13px] text-gray-600"><Spinner size={16} />매장 등록 사진을 넣는 중</p>}
              {!filling && gaps.length > 0 && (
                <Notice tone="amber" title={`채울 것 ${gaps.length}개`}>
                  <span className="flex flex-wrap gap-x-3 gap-y-1">{gaps.map((g) => <button key={`${g.n}${g.what}`} type="button" className={`rounded underline underline-offset-2 ${focusRing}`} onClick={() => { if (g.n) setCur(g.n - 1); else document.getElementById("cocoon-caption")?.focus(); }}>{g.n ? `${g.n}번 ` : ""}{g.what}</button>)}</span>
                </Notice>
              )}
              {bad.length > 0 && <Notice tone="amber" title="쓰지 않기로 한 기호가 있습니다">{bad.join(", ")}에서 가운뎃점이나 긴 줄표를 빼 주세요.</Notice>}
            </div>
          )}
          <div className="grid items-start gap-4 md:grid-cols-[112px_minmax(0,1fr)] lg:grid-cols-[112px_minmax(0,1fr)_340px]">
            <nav aria-label="카드 목록" className="flex gap-2 overflow-x-auto p-1 md:max-h-[calc(100vh-150px)] md:flex-col md:overflow-y-auto">
              {deck.cards.map((c, n) => (
                <button key={c.id} type="button" onClick={() => setCur(n)} aria-current={n === idx ? "true" : undefined} aria-label={`${n + 1}번 카드 ${c.k}`}
                  className={`relative w-[76px] shrink-0 overflow-hidden rounded-[9px] md:w-full ${n === idx ? "ring-2 ring-navy" : "ring-1 ring-black/10"} ${focusRing}`}>
                  {art ? <CardView card={c} art={art} w={270} /> : <span className="block aspect-[3/4] bg-black/[0.05]" />}
                  <span className="absolute left-1 top-1 rounded-[6px] bg-gray-900/80 px-1.5 text-[11px] font-semibold tabular-nums text-white">{n + 1}</span>
                  {gaps.some((g) => g.n === n + 1) && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" aria-label="채울 것 있음" />}
                </button>
              ))}
            </nav>
            <div className="lg:sticky lg:top-4">
              {art ? <Stage key={card.id} card={card} art={art} onChange={(p, light) => patchCard(card.id, p, light)} onDrop={(f) => (picksOnly(card) ? say("표지와 마지막 장 사진은 내용 장에 쓴 사진 중에서 고릅니다. 내용 장에 먼저 넣어 주세요.") : void addPhoto(async () => f, f.name, card.id, "photo"))} />
                : <div className="flex items-center justify-center gap-2 py-24 text-[13px] text-gray-500"><Spinner size={18} />글꼴 읽는 중</div>}
            </div>
            <aside className={`${surface} md:col-span-2 lg:col-span-1 lg:max-h-[calc(100vh-150px)] lg:overflow-y-auto`} aria-label="카드 고치기">
              <CardPanel deck={deck} i={idx} colors={colors} sat={sat} busy={busy} onSelect={setCur} onDeck={patch} onCard={(p) => patchCard(card.id, p)}
                onFile={(f, s) => void addPhoto(async () => f, f.name, card.id, s)} onStore={(rid, force) => void pickStore(card.id, rid, force)} onTitle={() => { const t = nextTitle(now.current!); if (t) patchCard(card.id, { t1: t[0], t2: t[1] }); }}
                onUrl={(u, s) => void addPhoto(() => fetchPhoto(u), "", card.id, s)}
                onDelete={() => { const { cards, photos } = now.current!;
                  put({ ...now.current!, cards: cards.filter((c) => c.id !== card.id) }); setCur(Math.max(0, idx - 1));
                  // 되돌리기는 지운 카드만 제자리에 넣는다 — 그 사이 고친 것은 그대로
                  say(`${idx + 1}번 카드를 지웠습니다.`, () => { const d = now.current; if (!d || d.cards.length >= CARD_MAX) return; const list = [...d.cards]; list.splice(idx, 0, card); put({ ...d, cards: list, photos: { ...photos, ...d.photos } }); setCur(Math.min(idx, list.length - 1)); }); }}
                onMove={(d) => { const list = [...deck.cards], [x] = list.splice(idx, 1); list.splice(idx + d, 0, x); put({ ...deck, cards: list }); setCur(idx + d); }}
                onAdd={(c) => { const list = [...deck.cards]; list.splice(idx + 1, 0, c === "copy" ? copyCard(card) : c); put({ ...deck, cards: list }); setCur(idx + 1); }} />
            </aside>
          </div>
        </>
      )}

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-[60] flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3 rounded-[12px] bg-gray-900 px-4 py-2.5 text-[13px] font-medium text-white shadow-lg md:bottom-6">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" className={`shrink-0 rounded font-semibold underline underline-offset-2 ${focusRing}`} onClick={() => { toast.undo!(); setToast(null); }}>되돌리기</button>}
        </div>
      )}
    </div>
  );
}

/* ─────────────── 카드 그림 ─────────────── */

function CardView({ card, art, w }: { card: Card; art: Art; w: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) drawCard(ref.current, card, art); }, [card, art]);
  return <canvas ref={ref} width={w} height={(w * H) / W} className="block w-full" aria-hidden="true" />;
}

/** 큰 카드 — 끌어서 사진 · 티켓 · 라벨 · 작은 사진을 옮기고, 사진 파일을 떨어뜨려 넣는다 */
function Stage({ card, art, onChange, onDrop }: { card: Card; art: Art; onChange: (p: Partial<Card>, light: boolean) => void; onDrop: (f: File) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ hit: Hit; x: number; y: number; card: Card; moved: boolean } | null>(null);
  const [over, setOver] = useState(false);
  const [spill, setSpill] = useState(false);
  // 폰에서는 큰 카드가 화면을 덮어 손가락 스크롤을 막는다 — 「끌어서 옮기기」를 켰을 때만 끌린다
  const [grab, setGrab] = useState(false);
  useEffect(() => { if (ref.current) setSpill(drawCard(ref.current, card, art)); }, [card, art]);
  const at = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return [((e.clientX - b.left) * W) / b.width, ((e.clientY - b.top) * H) / b.height]; };
  const shift = (hit: Hit, c: Card, dx: number, dy: number): Partial<Card> => {
    const x = ref.current!.getContext("2d")!;
    if (hit.t === "label") { const n = hit.i; return { labels: (c.labels ?? []).map((l, j) => (j === n ? { ...l, x: Math.max(0, Math.min(W, l.x + dx)), y: Math.max(0, Math.min(H, l.y + dy)) } : l)) }; }
    if (hit.t === "ticket") { const p = ticketPos(x, c); return ticketPos(x, { ...c, tx: p.tx + dx, ty: p.ty + dy }); }
    if (hit.t === "in2" && c.box) return { box: { ...c.box, x: Math.max(0, Math.min(W - c.box.w, c.box.x + dx)), y: Math.max(0, Math.min(H - c.box.h, c.box.y + dy)) } };
    if (c.photo && art.photos[c.photo.key]) return { photo: clampPlaced({ ...c.photo, x: c.photo.x + dx, y: c.photo.y + dy, own: true }, art.photos[c.photo.key], [W, H]) };
    return {};
  };
  const move = (px: number, py: number) => { const g = drag.current!; return shift(g.hit, g.card, px - g.x, py - g.y); };
  // 키보드: Enter 로 옮길 것을 고르고 화살표로 옮긴다(Shift 는 크게)
  const things: { hit: Hit; name: string }[] = [
    ...(card.photo ? [{ hit: { t: "photo" } as Hit, name: "사진" }] : []), ...(card.in2 && card.box ? [{ hit: { t: "in2" } as Hit, name: "작은 사진" }] : []),
    ...(card.k === "쿠폰 코드" || (card.k === "장소" && card.tk) ? [{ hit: { t: "ticket" } as Hit, name: "티켓" }] : []), ...(card.labels ?? []).map((_, i) => ({ hit: { t: "label", i } as Hit, name: `라벨 ${i + 1}` })),
  ];
  const [pick, setPick] = useState(0);
  const [focus, setFocus] = useState(false);
  const thing = things[pick % Math.max(1, things.length)];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); setPick((pick + 1) % Math.max(1, things.length)); return; }
    const v = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!v || !thing) return;
    e.preventDefault(); const n = e.shiftKey ? 50 : 10; onChange(shift(thing.hit, card, v[0] * n, v[1] * n), false);
  };
  const end = (e: React.PointerEvent) => { const g = drag.current; if (!g) return; if (g.moved) { const [x, y] = at(e); onChange(move(x, y), false); } drag.current = null; };
  return (
    <div>
      <canvas ref={ref} width={W} height={H} role="application" tabIndex={0} aria-label={`${card.k} 카드 미리보기`} aria-describedby="cocoon-move" onKeyDown={onKey} onFocus={(e) => setFocus(e.target.matches(":focus-visible"))} onBlur={() => setFocus(false)}
        className={`mx-auto block max-h-[56vh] w-auto max-w-full cursor-grab ${grab ? "touch-none ring-2 ring-navy" : "touch-pan-y"} rounded-[4px] shadow-[0_12px_32px_-18px_rgba(5,0,114,0.45)] active:cursor-grabbing lg:max-h-[calc(100vh-150px)] ${over ? "outline outline-4 outline-navy/50" : ""}`}
        onPointerDown={(e) => { if (e.pointerType === "touch" && !grab) return; const [x, y] = at(e); drag.current = { hit: hitTest(ref.current!.getContext("2d")!, card, x, y), x, y, card, moved: false }; ref.current!.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const g = drag.current; if (!g) return; const [x, y] = at(e); if (!g.moved && Math.hypot(x - g.x, y - g.y) < 4) return; g.moved = true; onChange(move(x, y), true); }}
        onPointerUp={end} onPointerCancel={end}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onDrop(f); }} />
      <div className="mt-2 hidden justify-center [@media(pointer:coarse)]:flex"><Button size="sm" variant={grab ? "primary" : "secondary"} aria-pressed={grab} onClick={() => setGrab(!grab)}>{grab ? "옮기기 끝내기" : "끌어서 옮기기"}</Button></div>
      <p id="cocoon-move" aria-live="polite" className={focus ? "mt-2 text-center text-[12px] text-gray-500" : "sr-only"}>{thing ? `화살표로 ${thing.name} 옮기기, Enter로 바꾸기` : "옮길 것이 없습니다"}</p>
      {spill && <p role="alert" className="mt-2 text-center text-[12px] text-red-600">글이 카드 밖으로 넘칩니다. 줄이거나 카드를 나눠 주세요.</p>}
    </div>
  );
}
