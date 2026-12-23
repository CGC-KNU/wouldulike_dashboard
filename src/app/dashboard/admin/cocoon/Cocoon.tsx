"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconDeviceFloppy, IconDownload, IconFolderOpen, IconRefresh } from "@tabler/icons-react";
import { Button, Empty, Notice, Spinner, focusRing, surface } from "../_shared/ui";
import { periodLabel, readWorkspace, stageOf, todayKst, type BoardCampaign, type SatStore } from "../campaign/campaignApi";
import { StagePill } from "../campaign/CampaignPanels";
import { CARD_MAX, H, PRESET, TYPE_LABEL, W, banned, clampPlaced, copyCard, frameOf, missing, parseWork, picksOnly, syncPhotos, type Card, type Deck, type DeckType, type Slot } from "@/lib/cocoon/deck";
import { captionOf } from "@/lib/cocoon/caption";
import { codeFor, deckFromCampaign, safeBoard, type CodeRow } from "@/lib/cocoon/campaign";
import { palette } from "@/lib/cocoon/color";
import { coverPixels, drawCard, hitTest, loadAssets, loadImage, ticketPos, type Art, type Hit } from "@/lib/cocoon/draw";
import { zip } from "@/lib/cocoon/zip";
import CardPanel from "./CardPanel";
import { download, fetchPhoto, keepLate, keepWork, lastWork, readPhoto } from "./cocoonIo";

/**
 * Cocoon — 카드뉴스 만들기 (1223 민열님 · 쓰는 사람 아윤).
 *
 *   첫 화면: 캠페인을 고르면 매장 · 주소 · 쿠폰명 · 조건 · 기간 · 쿠폰 코드가 카드와 캡션에 채워진다. 다른 종류는 빈 틀로 시작.
 *   편집 화면: 왼쪽 카드 목록 · 가운데 카드 · 오른쪽 사진과 글. 다 되면 PNG 와 캡션을 zip 으로 받는다.
 *
 * 캠페인 보드와 매장 정보는 **읽기만** 한다. 작업은 이 브라우저(IndexedDB)와 작업 파일에만 남고 서버에는 올라가지 않는다.
 * Papillon 과는 데이터도 코드도 섞이지 않는다.
 */

type Sat = { stores: SatStore[]; available: boolean } | null;
type Board = ReturnType<typeof safeBoard>;
type CodeInfo = { codes: CodeRow[]; titleMax: number } | null;
const TYPES: DeckType[] = ["pop", "shop", "month", "notice"];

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

  const now = useRef<Deck | null>(null);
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
      .then((d: { codes?: CodeRow[]; limits?: { title_max?: number } } | null) => setCodes(d && Array.isArray(d.codes) ? { codes: d.codes, titleMax: d.limits?.title_max ?? 50 } : "none"), () => setCodes("none"));
  }, [loadBoard]);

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

  const start = useCallback((d: Deck, n: string[] = []) => { setCur(0); setNotes(n); setToast(null); put(d); }, [put]);
  const startCampaign = useCallback((c: BoardCampaign) => {
    if (!ws) return;
    const info = codes && codes !== "none" ? codes : null;
    const code = codeFor(c, info?.codes ?? null, info?.titleMax ?? 50);
    const { deck: d, unmatched } = deckFromCampaign(c, ws.stores, sat?.available ? sat.stores : [], code);
    const n: string[] = [];
    if (!c.links.length) n.push("이 캠페인은 참여 매장이 아직 없어 빈 매장 카드 한 장을 넣었습니다.");
    if (!code) n.push(info ? "이 캠페인 이름으로 지금 쓸 수 있는 쿠폰 코드를 찾지 못했습니다." : "쿠폰 코드 목록을 읽지 못했습니다. 코드를 직접 적어 주세요.");
    if (sat?.available && unmatched.length) n.push(`세틀라이트에서 같은 이름을 찾지 못한 매장: ${unmatched.join(", ")}. 등록 사진을 쓰려면 매장을 직접 골라 주세요.`);
    start(d, n);
  }, [ws, codes, sat, start]);
  const home = useCallback(() => { flush(); setSaved(now.current); setNotes([]); setToast(null); put(null); }, [put, flush]);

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

  const gaps = useMemo(() => (deck ? missing(deck) : []), [deck]);
  const bad = useMemo(() => (deck ? banned(deck) : []), [deck]);

  const exportAll = useCallback(async () => {
    const d = now.current;
    if (!d || !logo) return;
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
  }, [logo, getImg, say]);

  const pickFile = <input ref={openFile} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openWork(f); }} />;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 md:px-6 md:pb-10">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-[-0.025em] text-gray-900">{deck ? `${deck.from || TYPE_LABEL[deck.type]} 카드뉴스` : "카드뉴스 만들기"}</h1>
          <p className="mt-1 text-[12.5px] text-gray-500">{deck ? `카드 ${deck.cards.length}장, 이 브라우저에 자동 저장` : "캠페인을 고르면 매장, 쿠폰, 캡션이 채워집니다"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pickFile}
          {deck && <Button variant="ghost" icon={<IconArrowLeft />} onClick={home}>처음으로</Button>}
          <Button variant="ghost" icon={<IconFolderOpen />} onClick={() => openFile.current?.click()}>작업 열기</Button>
          {deck && <Button icon={<IconDeviceFloppy />} onClick={() => download(new Blob([JSON.stringify(deck)], { type: "application/json" }), `Cocoon_${(deck.from || TYPE_LABEL[deck.type]).replace(/[\\/:*?"<>|]/g, "")}_작업.json`)}>작업 저장</Button>}
          {deck && <Button variant="primary" icon={busy ? <Spinner size={14} /> : <IconDownload />} disabled={busy || !logo || gaps.length > 0 || bad.length > 0} onClick={() => void exportAll()}>PNG와 캡션 받기</Button>}
          {!deck && <Button variant="ghost" icon={<IconRefresh />} onClick={loadBoard} aria-label="캠페인 새로고침" />}
        </div>
      </header>

      {assetErr && <div className="mb-4"><Notice tone="red" title="글꼴을 불러오지 못했습니다"><button type="button" className="underline" onClick={assets}>다시 불러오기</button></Notice></div>}

      {!deck && <Start ws={ws} err={wsErr} waiting={!sat || !codes || !checked} checked={checked} saved={saved} onCampaign={startCampaign} onType={(t) => start(PRESET[t]())} onResume={() => saved && start(saved)} onReload={loadBoard} />}

      {deck && card && (
        <>
          {(gaps.length > 0 || bad.length > 0 || notes.length > 0) && (
            <div className="mb-4 space-y-2">
              {notes.length > 0 && <Notice tone="blue" title="불러온 결과">{notes.map((n) => <p key={n}>{n}</p>)}<button type="button" className={`mt-1 rounded underline underline-offset-2 ${focusRing}`} onClick={() => setNotes([])}>확인했습니다</button></Notice>}
              {gaps.length > 0 && (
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
                onFile={(f, s) => void addPhoto(async () => f, f.name, card.id, s)} onUrl={(u, s) => void addPhoto(() => fetchPhoto(u), "", card.id, s)}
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

/* ─────────────── 첫 화면 ─────────────── */

function Start({ ws, err, waiting, checked, saved, onCampaign, onType, onResume, onReload }: {
  ws: Board | null; err: string; waiting: boolean; checked: boolean; saved: Deck | null; onCampaign: (c: BoardCampaign) => void; onType: (t: DeckType) => void; onResume: () => void; onReload: () => void;
}) {
  // 하던 작업이 있으면 새로 시작하기 전에 한 번 묻는다 — 자동 저장 자리는 하나뿐이다
  const [ask, setAsk] = useState<{ go: () => void; name: string } | null>(null);
  const begin = (name: string, go: () => void) => (saved ? setAsk({ go, name }) : go());
  const today = todayKst();
  const list = (ws?.campaigns ?? []).filter((c) => stageOf(c, today) !== "종료").sort((a, b) => a.start.localeCompare(b.start));
  const past = (ws?.campaigns ?? []).filter((c) => stageOf(c, today) === "종료").sort((a, b) => b.start.localeCompare(a.start)).slice(0, 6);
  const Item = ({ c }: { c: BoardCampaign }) => (
    <button type="button" disabled={waiting} onClick={() => begin(c.name, () => onCampaign(c))}
      className={`${surface} p-4 text-left transition-[transform,box-shadow] duration-200 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_14px_30px_-16px_rgba(5,0,114,0.35)] disabled:opacity-60 motion-reduce:hover:translate-y-0 ${focusRing}`}>
      <span className="flex items-center gap-2"><StagePill stage={stageOf(c, today)} /><span className="text-[12px] tabular-nums text-gray-500">{periodLabel(c)}</span></span>
      <span className="mt-2 block text-[16px] font-bold text-gray-900">{c.name || "이름 없는 캠페인"}</span>
      <span className="mt-1 block text-[12px] text-gray-500">{c.links.length ? `매장 ${c.links.length}곳` : "참여 매장 없음"}</span>
    </button>
  );
  return (
    <div className="space-y-6">
      {ask ? (
        <Notice tone="amber" title={`「${ask.name}」로 새로 시작하면 하던 작업이 사라집니다`}>
          <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="primary" onClick={ask.go}>새로 시작</Button><Button size="sm" onClick={onResume}>하던 작업 이어서 하기</Button><Button size="sm" variant="ghost" onClick={() => setAsk(null)}>취소</Button></div>
        </Notice>
      ) : saved && (
        <div className={`${surface} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <p className="text-[13px] text-gray-700">하던 작업: <b className="text-gray-900">{saved.from || TYPE_LABEL[saved.type]}</b>, 카드 {saved.cards.length}장</p>
          <Button size="sm" variant="primary" onClick={onResume}>이어서 하기</Button>
        </div>
      )}
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-gray-500">캠페인으로 시작{ws && waiting && <><Spinner size={14} />매장과 쿠폰 코드 읽는 중</>}</h2>
        {err && !ws ? <div className={surface}><Empty title="캠페인을 불러오지 못했습니다" detail={err} action={<Button onClick={onReload}>다시 불러오기</Button>} /></div>
          : !ws ? <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-gray-500"><Spinner size={18} />캠페인 읽는 중</div>
          : list.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((c) => <Item key={c.id} c={c} />)}</div>
          : <div className={surface}><Empty title="준비 중이거나 진행 중인 캠페인이 없습니다" detail="Campaign 에서 캠페인을 추가하면 여기에 보입니다." /></div>}
      </section>
      <section>
        <h2 className="mb-2 text-[12px] font-semibold text-gray-500">다른 종류로 시작</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {TYPES.map((t) => <button key={t} type="button" disabled={!checked} onClick={() => begin(TYPE_LABEL[t], () => onType(t))} className={`${surface} px-4 py-3.5 text-left text-[14px] font-semibold text-gray-900 enabled:hover:bg-navy/[0.03] disabled:opacity-60 ${focusRing}`}>{TYPE_LABEL[t]}</button>)}
        </div>
      </section>
      {past.length > 0 && <section><h2 className="mb-2 text-[12px] font-semibold text-gray-500">끝난 캠페인</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{past.map((c) => <Item key={c.id} c={c} />)}</div></section>}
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
