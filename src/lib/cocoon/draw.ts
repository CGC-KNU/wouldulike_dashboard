import { H, W, clampPlaced, frameOf, type Card, type Deck, type LabelTag, type PhotoData, type Placed } from "./deck";

/**
 * 카드 그리기 — 1080x1440 캔버스 (1223). 자리와 크기는 아윤 예시(연말 캠페인 · 팝업 · 매장 소개)에서 쟀다.
 * 글은 모두 fillText 로만 넣는다 — 보드에서 온 글이 HTML 로 해석될 자리가 없다.
 */

/** 글꼴 이름 — 화면 글꼴과 겹치지 않게 따로 부른다 */
const P = "CocoonP";
const N = "CocoonNL,CocoonN";
const BASE: Record<string, number> = { [P]: 0.3555, [N]: 0.436 };

const FACES: [string, number, string][] = [
  ["CocoonP", 400, "pretendard-regular"], ["CocoonP", 600, "pretendard-semibold"], ["CocoonP", 700, "pretendard-bold"],
  ["CocoonNL", 500, "noto-latin-500"], ["CocoonNL", 700, "noto-latin-700"], ["CocoonN", 500, "noto-500"], ["CocoonN", 700, "noto-700"],
];
let ready: Promise<HTMLImageElement> | null = null;
/** 글꼴과 로고 — 다 실려야 그린다(안 그러면 첫 그림이 다른 글꼴로 나온다). 실패하면 다음에 다시 받는다 */
export function loadAssets(): Promise<HTMLImageElement> {
  ready ??= Promise.all([
    loadImage("/satellite/cocoon_logo_white.png"),
    ...FACES.map(async ([f, w, file]) => { document.fonts.add(await new FontFace(f, `url(/fonts/cocoon/${file}.woff2)`, { weight: String(w) }).load()); }),
  ]).then((r) => r[0] as HTMLImageElement).catch((e) => { ready = null; throw e; });
  return ready;
}
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("사진을 열지 못했습니다.")); i.src = src; });
}

type Ctx = CanvasRenderingContext2D;
export interface Art { logo: HTMLImageElement; img: (key: string) => HTMLImageElement | undefined; accent: string; label: string; photos: Record<string, PhotoData> }

const font = (size: number, w: number, f: string) => `${w} ${size}px ${f}`;
interface TxtOpt { color?: string; ls?: number; left?: boolean; max?: number; hi?: string; bold?: number }
/** 이번에 그리는 카드에서 가장 작게 줄여도 폭을 넘은 글이 있었는지 — drawCard 가 비우고 읽는다 */
let spilled = false;
/** 한 줄. [대괄호]는 강조색(hi)이나 굵게(bold). max 를 넘으면 글자를 줄인다 */
function txt(x: Ctx, s: string | undefined, cx: number, cy: number, size: number, w: number, f: string, o: TxtOpt = {}) {
  if (!s) return;
  x.save();
  const seg = s.split(/(\[[^\]]*\])/).filter(Boolean).map((t) => (/^\[.*\]$/.test(t) ? { t: t.slice(1, -1), h: true } : { t, h: false }));
  const set = (h: boolean) => { x.font = font(size, h && o.bold ? o.bold : w, f); x.letterSpacing = `${(o.ls ?? 0) * size}px`; };
  const width = () => seg.reduce((a, g) => { set(g.h); return a + x.measureText(g.t).width; }, 0);
  let n = width();
  while (o.max && n > o.max && size > 18) { size--; n = width(); }
  if (o.max && n > o.max + 1) spilled = true;
  let X = o.left ? cx : cx - n / 2;
  for (const g of seg) { set(g.h); x.fillStyle = (g.h && o.hi) || o.color || "#fff"; x.fillText(g.t, X, cy + BASE[f] * size); X += x.measureText(g.t).width; }
  x.restore();
}
function wid(x: Ctx, s: string | undefined, size: number, w: number, f: string, ls = 0) {
  if (!s) return 0;
  x.save(); x.font = font(size, w, f); x.letterSpacing = `${ls * size}px`;
  const n = x.measureText(s).width; x.restore(); return n;
}

function photo(x: Ctx, art: Art, p: Placed | null, X: number, Y: number, w: number, h: number, bg?: string) {
  const i = p && art.img(p.key);
  const ph = p && art.photos[p.key];
  if (!i || !ph) {
    if (bg) { x.fillStyle = bg; x.fillRect(X, Y, w, h); return; }
    const g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, "#8d8a83"); g.addColorStop(1, "#5d5a54");
    x.fillStyle = g; x.fillRect(X, Y, w, h);
    txt(x, "사진 넣기", X + w / 2, Y + h / 2 - (w > 900 ? 120 : 0), w > 900 ? 44 : 30, 600, P, { color: "#ffffffcc" });
    return;
  }
  const q = clampPlaced(p, ph, [w, h]);
  const s = Math.max(w / ph.w, h / ph.h) * q.z, iw = ph.w * s, ih = ph.h * s;
  x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.drawImage(i, X - (iw - w) / 2 + q.x, Y - (ih - h) / 2 + q.y, iw, ih); x.restore();
}
function shade(x: Ctx, st: [number, number][]) {
  const g = x.createLinearGradient(0, 0, 0, H);
  st.forEach(([o, a]) => g.addColorStop(o, `rgba(0,0,0,${a})`));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
}

/* ─────────────── 티켓 ─────────────── */

/** 글자 길이만큼 늘고, 짧아도 아윤 예시 폭(341 · 코드 602)보다 줄지 않는다. 아주 길면 960 에서 멈추고 글자를 줄인다 */
export function ticketSize(x: Ctx, c: Card): [number, number] {
  const big = c.k === "쿠폰 코드";
  const rows: [string | undefined, number, number, number][] = big
    ? [[c.a, 25, 400, 0], [c.b, 72, 700, -0.01], [c.c, 25, 400, 0]]
    : [[c.a, 20, 400, 0], [c.b, 38, 700, -0.015], [c.c, 19, 400, 0]];
  const w = Math.max(big ? 602 : 341, ...rows.map(([t, z, g, l]) => wid(x, t, z, g, P, l) + 126));
  return [Math.min(960, w), big ? 273 : c.c ? 184 : 153];
}
/** 카드 밖으로 나가지 않는 자리 */
export function ticketPos(x: Ctx, c: Card): { tx: number; ty: number } {
  const [w, h] = ticketSize(x, c), a = Math.abs(((c.r ?? 0) * Math.PI) / 180);
  const hw = (w * Math.cos(a) + h * Math.sin(a)) / 2, hh = (w * Math.sin(a) + h * Math.cos(a)) / 2;
  return { tx: Math.max(hw + 20, Math.min(W - hw - 20, c.tx ?? 540)), ty: Math.max(hh + 20, Math.min(H - hh - 20, c.ty ?? 730)) };
}
function ticket(x: Ctx, c: Card) {
  const big = c.k === "쿠폰 코드", [w, h] = ticketSize(x, c), { tx, ty } = ticketPos(x, c), r = c.r ?? 0, n = big ? 35 : 25, R = big ? 28 : 24;
  // 뒤 배경을 작게 줄였다 키워 흐린 유리처럼
  const s = document.createElement("canvas"); s.width = 72; s.height = 96;
  const q = s.getContext("2d")!; q.imageSmoothingQuality = "high"; q.drawImage(x.canvas, 0, 0, 72, 96);
  x.save(); x.translate(tx, ty); x.rotate((r * Math.PI) / 180);
  const p = new Path2D(), a = w / 2, b = h / 2;
  p.moveTo(-a + R, -b); p.arcTo(a, -b, a, b, R); p.lineTo(a, -n); p.arc(a, 0, n, -Math.PI / 2, Math.PI / 2, true); p.arcTo(a, b, -a, b, R); p.arcTo(-a, b, -a, -b, R); p.lineTo(-a, n); p.arc(-a, 0, n, Math.PI / 2, -Math.PI / 2, true); p.arcTo(-a, -b, a, -b, R); p.closePath();
  x.save(); x.clip(p); x.save(); x.rotate((-r * Math.PI) / 180); x.translate(-tx, -ty); x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, W, H); x.restore();
  x.fillStyle = big ? "rgba(246,245,244,.88)" : "rgba(240,238,236,.7)"; x.fillRect(-a, -b, w, h); x.restore();
  const g = "#555", max = w - 96;
  if (big) {
    txt(x, c.a, 0, -86, 25, 400, P, { max, color: g }); txt(x, c.b, 0, 1, 72, 700, P, { max, color: "#000", ls: -0.01 }); txt(x, c.c, 0, 86, 25, 400, P, { max, color: g });
  } else {
    const y = c.c ? [-49, -2, 51] : [-29, 18];
    txt(x, c.a, 0, y[0], 20, 400, P, { max, color: g }); txt(x, c.b, 0, y[1], 38, 700, P, { max, color: "#000", ls: -0.015 });
    if (c.c) txt(x, c.c, 0, y[2], 19, 400, P, { max, color: "#111" });
  }
  x.restore();
}

/* ─────────────── 아이콘 줄 · 로고 · 작은 사진 · 라벨 ─────────────── */

const PIN = "M12.5 0C5.6 0 0 5.5 0 12.3 0 21.4 12.5 32 12.5 32S25 21.4 25 12.3C25 5.5 19.4 0 12.5 0Zm0 17.2a4.9 4.9 0 1 1 0-9.8 4.9 4.9 0 0 1 0 9.8Z";
const CLK = "M13 1a12 12 0 1 0 .01 0ZM13 6v8l5 3";
const CAL = "M2 5h22v22H2zM2 12h22M8 1v7M18 1v7M8 17h1M13 17h1M18 17h1M8 22h1M13 22h1M18 22h1";
function iconLine(x: Ctx, ic: string, parts: [string, number][], y: number) {
  const wd = parts.map(([t, w]) => wid(x, t, 35, w, P)), all = 37 + wd.reduce((a, b) => a + b, 0), k = Math.min(1, 920 / all);
  x.save(); x.translate(540 - (all * k) / 2, y); x.scale(k, k);
  x.save(); x.translate(0, ic === PIN ? -16 : -14);
  if (ic === PIN) { x.fillStyle = "#fff"; x.fill(new Path2D(ic), "evenodd"); } else { x.strokeStyle = "#fff"; x.lineWidth = 2.6; x.stroke(new Path2D(ic)); }
  x.restore();
  let X = 37; parts.forEach(([t, w], i) => { txt(x, t, X, 0, 35, w, P, { left: true }); X += wd[i]; });
  x.restore();
}
function mark(x: Ctx, logo: HTMLImageElement, X: number, Y: number, w: number, color: string) {
  const h = (w * logo.height) / logo.width, s = document.createElement("canvas"); s.width = w * 2; s.height = Math.round(h * 2);
  const q = s.getContext("2d")!; q.drawImage(logo, 0, 0, s.width, s.height); q.globalCompositeOperation = "source-in"; q.fillStyle = color; q.fillRect(0, 0, s.width, s.height);
  x.drawImage(s, X, Y, w, h);
}
function inset(x: Ctx, art: Art, c: Card) {
  if (!c.in2 || !c.box) return;
  const b = c.box; photo(x, art, c.in2, b.x, b.y, b.w, b.h);
  x.strokeStyle = "rgba(255,255,255,.9)"; x.lineWidth = 1.5; x.strokeRect(b.x, b.y, b.w, b.h);
}
export function labelSize(x: Ctx, l: LabelTag): [number, number] {
  const L = l.t.split("\n"), w = Math.max(...L.map((t) => wid(x, t, 26, 400, P)));
  return l.s === "말풍선" ? [w * 1.32 + 44, L.length * 42 + 50] : [w + 30, L.length * 40 + 12];
}
function label(x: Ctx, l: LabelTag, color: string) {
  const [w, h] = labelSize(x, l), L = l.t.split("\n"), dark = l.s === "진한";
  x.save(); x.beginPath();
  if (l.s === "말풍선") x.ellipse(l.x, l.y, w / 2, h / 2, 0, 0, Math.PI * 2); else x.rect(l.x - w / 2, l.y - h / 2, w, h);
  x.globalAlpha = dark ? 0.82 : 0.88; x.fillStyle = dark ? color : "#fff"; x.fill(); x.globalAlpha = 1; x.strokeStyle = color; x.lineWidth = 2; x.stroke(); x.restore();
  L.forEach((t, i) => txt(x, t, l.x, l.y + (i - (L.length - 1) / 2) * 40, 26, 400, P, { color: dark ? "#fff" : color }));
}
/** 줄바꿈 — 띄어쓰기에서만. [대괄호]가 줄을 넘으면 양쪽에 나눠 닫는다 */
function wrap(x: Ctx, s: string, size: number, w: number, max: number, ls = 0): string[] {
  const out: string[] = [];
  for (const p of s.split("\n")) {
    let a = "", open = false;
    for (const t of p.split(" ")) {
      const n = a ? `${a} ${t}` : t;
      if (a && wid(x, n.replace(/[[\]]/g, ""), size, w, P, ls) > max) {
        const cut: boolean = (a.match(/\[/g) ?? []).length + (open ? 1 : 0) > (a.match(/\]/g) ?? []).length;
        out.push((open ? "[" : "") + a + (cut ? "]" : "")); open = cut; a = t;
      } else a = n;
    }
    out.push((open ? "[" : "") + a);
  }
  return out;
}

/* ─────────────── 카드 한 장 ─────────────── */

/** 그린다. 돌려주는 값 = 글이 카드 아래나 옆으로 넘쳤는지 */
export function drawCard(cv: HTMLCanvasElement, c: Card, art: Art): boolean {
  const x = cv.getContext("2d")!;
  x.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0); x.imageSmoothingQuality = "high";
  const flat = Boolean(c.bg) && !c.photo, hi = art.accent;
  let over = false;
  spilled = false;
  photo(x, art, c.photo, 0, 0, W, H, c.bg);
  if (c.k === "표지") {
    if (!flat) shade(x, [[0, 0.28], [0.45, 0.18], [0.72, 0.66], [1, 0.76]]);
    // 사진이 없는 표지 — 빈 자리에 담긴 것들의 이름을 적는다
    if (flat) (c.body ?? "").split("\n").filter((t) => t.trim()).slice(0, 6).forEach((t, i) => {
      const y = 250 + i * 104;
      txt(x, String(i + 1), 79, y, 40, 700, P, { left: true, color: hi }); txt(x, t, 142, y, 46, 600, P, { left: true, max: 850 });
      x.fillStyle = "rgba(255,255,255,.16)"; x.fillRect(79, y + 51, 922, 2);
    });
    inset(x, art, c);
    const cw = wid(x, c.chip, 26, 500, N), n = Math.max(108, cw + 36);
    if (c.chip) { x.fillStyle = "#fff"; x.beginPath(); x.roundRect(79, 971, n, 40, 20); x.fill(); txt(x, c.chip, 79 + (n - cw) / 2, 990, 26, 500, N, { color: "#222", left: true }); }
    txt(x, c.side, c.chip ? 92 + n : 79, 991, 29, 500, N, { left: true, max: 1000 - (c.chip ? 92 + n : 79) });
    txt(x, c.t1, 79, 1078, 91, 700, N, { left: true, ls: -0.045, max: 940, hi }); txt(x, c.t2, 79, 1202, 91, 700, N, { left: true, ls: -0.045, max: 940, hi });
  } else if (c.k === "혜택") {
    if (!flat) shade(x, [[0, 0.72], [1, 0.8]]);
    const rows = ([["기간", c.date], ["장소", c.addr], ["조건", c.c], ["대상", c.who]] as const).filter(([, v]) => v?.trim());
    // 글이 많으면 전체를 조금씩 줄여 한 장에 담는다
    let k = 1, A: string[] = [], B: string[] = [], R: string[][] = [], info = 0, main = 0;
    for (; ; k -= 0.06) {
      A = wrap(x, c.t1 ?? "", 74 * k, 700, 922, -0.02); B = c.body?.trim() ? wrap(x, c.body, 42 * k, 400, 922) : []; R = rows.map(([, v]) => wrap(x, v!, 35 * k, 400, 800));
      info = R.reduce((a, r) => a + r.length * 50 * k + 16, 0); main = (c.chip ? 92 : 0) + (c.big ? 216 * k : 0) + A.length * 96 * k + (B.length ? 28 + B.length * 62 * k : 0);
      if (main + info <= 1080 || k < 0.7) break;
    }
    over = main + info > 1130;
    const top = 1360 - info;
    let y = Math.max(160, 160 + (top - 60 - 160 - main) / 2);
    if (c.chip) { const n = Math.min(900, wid(x, c.chip, 32, 700, P) + 48); x.fillStyle = hi; x.beginPath(); x.roundRect(79, y, n, 56, 28); x.fill(); txt(x, c.chip, 103, y + 28, 32, 700, P, { color: "#1d1c1a", left: true, max: n - 48 }); y += 92; }
    if (c.big) { txt(x, c.big, 74, y + 96 * k, 196 * k, 700, P, { left: true, color: hi, ls: -0.03, max: 930 }); y += 216 * k; }
    for (const t of A) { txt(x, t, 79, y + 46 * k, 74 * k, 700, P, { left: true, ls: -0.02, hi, max: 922 }); y += 96 * k; }
    if (B.length) y += 28;
    for (const t of B) { txt(x, t, 79, y + 31 * k, 42 * k, 400, P, { left: true, hi, bold: 700, color: "#f1effa", max: 922 }); y += 62 * k; }
    if (rows.length) { x.fillStyle = "rgba(255,255,255,.22)"; x.fillRect(79, top - 30, 922, 2); }
    let z = top;
    rows.forEach(([n], i) => {
      txt(x, n, 79, z + 25 * k, 33 * k, 700, P, { left: true, color: hi });
      for (const t of R[i]) { txt(x, t, 190, z + 25 * k, 35 * k, 400, P, { left: true, max: 811 }); z += 50 * k; }
      z += 16;
    });
  } else if (c.k === "장소") {
    shade(x, [[0, 0.16], [0.14, 0], [0.62, 0], [0.82, 0.6], [1, 0.68]]); inset(x, art, c);
    const u = 57 * ((c.date ? 1 : 0) + (c.hours ? 1 : 0));
    txt(x, c.name, 540, 1180 - u, 68, 700, P, { max: 920 });
    if (c.addr || c.school) iconLine(x, PIN, [...(c.school ? [[c.school, 700] as [string, number], ...(c.addr ? [[" | ", 400] as [string, number]] : [])] : []), ...(c.addr ? [[c.addr, 400] as [string, number]] : [])], 1256 - u);
    if (c.date) iconLine(x, CAL, [[c.date, 400]], c.hours ? 1199 : 1256);
    if (c.hours) iconLine(x, CLK, [[c.hours, 400]], 1256);
    if (c.tk) ticket(x, c);
  } else if (c.k === "쿠폰 코드") {
    shade(x, [[0, 0.6], [1, 0.6]]);
    txt(x, c.t1, 540, 331.5, 67, 600, P, { max: 940 }); txt(x, c.t2, 540, 418.5, 67, 600, P, { max: 940 });
    ticket(x, c);
    txt(x, c.g1, 540, 1095, 37, 400, P, { ls: -0.01, bold: 700, max: 940 }); txt(x, c.g2, 540, 1145, 37, 400, P, { ls: -0.01, bold: 700, max: 940 });
  } else if (c.k === "메뉴") {
    shade(x, [[0, 0.16], [0.14, 0], [0.62, 0], [0.82, 0.6], [1, 0.68]]); inset(x, art, c);
    txt(x, c.name, 540, 1180, 62, 700, P, { max: 920, hi });
    txt(x, c.g1, 540, 1256, 36, 400, P, { max: 920, hi, bold: 700 }); txt(x, c.g2, 540, 1308, 36, 400, P, { max: 920, hi, bold: 700 });
    (c.labels ?? []).forEach((l) => label(x, l, art.label));
  } else if (c.k === "공지 내용") {
    if (!flat) shade(x, [[0, 0.72], [1, 0.72]]);
    const A = wrap(x, c.t1 ?? "", 78, 700, 922, -0.02), B = wrap(x, c.body ?? "", 42, 400, 922), hh = (c.chip ? 96 : 0) + A.length * 100 + 28 + B.length * 64;
    let y = Math.max(170, (H - hh) / 2);
    if (c.chip) { const n = wid(x, c.chip, 32, 700, P) + 48; x.fillStyle = hi; x.beginPath(); x.roundRect(79, y, n, 56, 28); x.fill(); txt(x, c.chip, 103, y + 28, 32, 700, P, { color: "#1d1c1a", left: true }); y += 96; }
    for (const t of A) { txt(x, t, 79, y + 48, 78, 700, P, { left: true, ls: -0.02, hi, max: 922 }); y += 100; }
    y += 28;
    for (const t of B) { txt(x, t, 79, y + 32, 42, 400, P, { left: true, hi, bold: 700, color: "#f1effa", max: 922 }); y += 64; }
    over = y > 1330;
  } else {
    if (!flat) shade(x, [[0, 0.62], [1, 0.62]]);
    mark(x, art.logo, 363, 632, 354, hi);
    txt(x, c.g1, 540, 744, 37, 400, P, { max: 940 }); txt(x, c.g2, 540, 796, 37, 400, P, { max: 940 });
  }
  if (c.k !== "마무리") mark(x, art.logo, 78, 64, 161, "#fff");
  if (c.credit) { const n = Math.min(700, wid(x, c.credit, 22, 400, P)); x.fillStyle = "rgba(0,0,0,.45)"; x.fillRect(980 - n, 68, n + 20, 36); txt(x, c.credit, 990 - n, 86, 22, 400, P, { left: true, max: n }); }
  return over || spilled;
}

/** 누른 자리에 무엇이 있는지 */
export type Hit = { t: "photo" } | { t: "in2" } | { t: "ticket" } | { t: "label"; i: number };
export function hitTest(x: Ctx, c: Card, px: number, py: number): Hit {
  for (let i = (c.labels ?? []).length - 1; i >= 0; i--) {
    const l = c.labels![i], [w, h] = labelSize(x, l);
    if (Math.abs(px - l.x) < w / 2 + 8 && Math.abs(py - l.y) < h / 2 + 8) return { t: "label", i };
  }
  if (c.tk || c.k === "쿠폰 코드") {
    const [w, h] = ticketSize(x, c), { tx, ty } = ticketPos(x, c), a = (-(c.r ?? 0) * Math.PI) / 180, X = px - tx, Y = py - ty;
    if (Math.abs(X * Math.cos(a) - Y * Math.sin(a)) < w / 2 && Math.abs(X * Math.sin(a) + Y * Math.cos(a)) < h / 2) return { t: "ticket" };
  }
  const b = c.box;
  if (c.in2 && b && px > b.x && px < b.x + b.w && py > b.y && py < b.y + b.h) return { t: "in2" };
  return { t: "photo" };
}

/** 표지에 보이는 만큼의 사진 화소 — 강조색 뽑기용(90x120) */
export function coverPixels(d: Deck, img: (key: string) => HTMLImageElement | undefined): Uint8ClampedArray | null {
  const c = d.cards.find((k) => k.k === "표지"), p = c?.photo, i = p && img(p.key), ph = p && d.photos[p.key];
  if (!c || !p || !i || !ph) return null;
  const cv = document.createElement("canvas"); cv.width = 90; cv.height = 120;
  const x = cv.getContext("2d", { willReadFrequently: true })!; x.scale(90 / W, 120 / H);
  const q = clampPlaced(p, ph, frameOf(c, "photo")), s = Math.max(W / ph.w, H / ph.h) * q.z;
  x.drawImage(i, W / 2 - (ph.w * s) / 2 + q.x, H / 2 - (ph.h * s) / 2 + q.y, ph.w * s, ph.h * s);
  return x.getImageData(0, 0, 90, 120).data;
}
