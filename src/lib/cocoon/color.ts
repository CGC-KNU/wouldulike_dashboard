/**
 * 표지 강조색 뽑기 (OKLCH) — 아윤 규칙: 썸네일 배경의 대표색을, 검은 그라디언트 위에서 보이게 밝게(1223).
 * 배경이 되는 가장자리를 2.5배 무겁게 보고 가장 넓게 퍼진 색조를 고른 뒤, 그 색조에서 색이 살아 있는 가장 밝은 값으로 올린다.
 */
const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function toLch(R: number, G: number, B: number): [number, number, number] {
  const r = lin(R), g = lin(G), b = lin(B);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), n = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * n, C = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * n;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * n, Math.hypot(A, C), ((Math.atan2(C, A) * 180) / Math.PI + 360) % 360];
}
function toRgb(L: number, C: number, h: number): number[] {
  const A = C * Math.cos((h * Math.PI) / 180), B = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, n = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * n, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * n, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * n];
}
const fits = (L: number, C: number, h: number) => toRgb(L, C, h).every((v) => v > -0.001 && v < 1.001);
function toHex(L: number, C: number, h: number): string {
  while (C > 0 && !fits(L, C, h)) C -= 0.004;
  return `#${toRgb(L, Math.max(0, C), h).map((v) => { v = Math.max(0, Math.min(1, v)); v = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055; return Math.round(v * 255).toString(16).padStart(2, "0"); }).join("").toUpperCase()}`;
}
/** 밝기 0.92 에서 0.85 까지 내려가며 색이 가장 살아 있는 자리 */
function bright(h: number, C: number): string {
  let best: [number, number] = [0, 0.92];
  for (let L = 0.92; L >= 0.849; L -= 0.01) {
    let c = C;
    while (c > 0 && !fits(L, c, h)) c -= 0.004;
    if (c > best[0] + 0.006) best = [c, L];
  }
  return toHex(best[1], best[0], h);
}

/** 후보 색 최대 4개, 넓게 퍼진 순. px 는 w 칸짜리 RGBA. 색이 거의 없는 사진이면 빈 목록 */
export function palette(px: ArrayLike<number>, w = 90): string[] {
  const N = 36, h = px.length / 4 / w;
  const bins = Array.from({ length: N }, () => [0, 0, 0, 0, 0]);
  for (let i = 0; i < px.length; i += 4) {
    const [L, C, hue] = toLch(px[i], px[i + 1], px[i + 2]);
    if (L < 0.16 || C < 0.03) continue;
    const j = i / 4, X = ((j % w) / (w - 1)) * 2 - 1, Y = (Math.floor(j / w) / (h - 1)) * 2 - 1;
    const wt = C ** 0.35 * Math.min(1, 0.35 + L) * (Math.max(Math.abs(X), Math.abs(Y)) > 0.62 ? 2.5 : 1);
    const b = bins[Math.floor((hue / 360) * N) % N], a = (hue * Math.PI) / 180;
    b[0] += wt; b[1] += wt * Math.cos(a); b[2] += wt * Math.sin(a); b[3] += wt * C; b[4]++;
  }
  const soft = bins.map((_, i) => [-1, 0, 1].reduce((o, k) => { const b = bins[(i + k + N) % N], f = k ? 0.5 : 1; return o.map((v, j) => v + b[j] * f); }, [0, 0, 0, 0, 0]));
  const out: { h: number; hex: string }[] = [];
  for (const o of soft.filter((b) => b[4] > (w * h) / 154).sort((a, b) => b[0] - a[0])) {
    const hue = ((Math.atan2(o[2], o[1]) * 180) / Math.PI + 360) % 360;
    if (out.some((q) => Math.abs(((q.h - hue + 540) % 360) - 180) < 32)) continue;
    out.push({ h: hue, hex: bright(hue, Math.max(0.1, Math.min(0.17, (o[3] / o[0]) * 1.6))) });
    if (out.length === 4) break;
  }
  return out.map((o) => o.hex);
}
