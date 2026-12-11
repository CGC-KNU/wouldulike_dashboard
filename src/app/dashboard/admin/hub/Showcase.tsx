"use client";

import { useEffect, useRef, useState } from "react";
import { IconCopy, IconCheck, IconExternalLink, IconPhotoDown } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import type { HubItem } from "./hubApi";
import { audLabel, daysOf, dominant, heroCaption, imageMode, inkFor, isUrgent, copyLine, NAVY, noPeriod, periodText, TOPIC_COLOR } from "./pull";

/**
 * 허브 쇼케이스(1211) — 끌리는 혜택을 크게. 피처 카드(브랜드 색 · 로고 · 큰 숫자 · D-day)와 중간 타일.
 * 카드마다 「소재로 쓰기」: 카피 한 줄 복사 · 원문 열기 · 카드 그림 PNG 저장(html-to-image, 이미 있는 의존성).
 * PNG 에는 버튼 줄(data-noexport)을 빼고 카드 면만 담는다.
 */

export type ShowRow = HubItem & { kids: HubItem[]; isNew: boolean };

/* ── 브랜드 색 — 로고 data URL 을 32px 캔버스에 그려 픽셀에서 뽑는다. 한 번만 ── */
const colorCache = new Map<string, string | null>();
function readColor(src: string): Promise<string | null> {
  if (colorCache.has(src)) return Promise.resolve(colorCache.get(src) ?? null);
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 32; c.height = 32;
        const g = c.getContext("2d", { willReadFrequently: true });
        if (!g) return res(null);
        g.drawImage(img, 0, 0, 32, 32);
        const v = dominant(g.getImageData(0, 0, 32, 32).data);
        colorCache.set(src, v);
        res(v);
      } catch { res(null); }
    };
    img.onerror = () => res(null);
    img.src = src;
  });
}
export function useBrandColors(logos: Record<string, string>): Record<string, string> {
  const [m, setM] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    void Promise.all(Object.entries(logos).map(async ([k, src]) => [k, await readColor(src)] as const)).then((pairs) => {
      if (live) setM(Object.fromEntries(pairs.filter((p): p is readonly [string, string] => Boolean(p[1]))));
    });
    return () => { live = false; };
  }, [logos]);
  return m;
}
export const baseColor = (it: HubItem, brand: Record<string, string>) => brand[it.account] ?? TOPIC_COLOR[it.topic ?? ""] ?? NAVY;

/** 로고 · 없으면 글자 두 개(흰 칸) */
function Mark({ it, src, size }: { it: HubItem; src?: string; size: number }) {
  const r = Math.round(size * 0.26);
  if (src) return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: r }} className="shrink-0 bg-white object-cover ring-1 ring-black/10" />;
  const t = it.account === "gov24" ? "정부" : (it.org || it.provider || "?").slice(0, 2);
  return <span style={{ width: size, height: size, borderRadius: r, fontSize: size * 0.34 }} className="grid shrink-0 place-items-center bg-white font-extrabold tracking-[-0.04em] text-[#0B0B2B] ring-1 ring-black/10">{t}</span>;
}

/* ── 소재로 쓰기 ── */
function fileName(it: HubItem) {
  return `허브_${(it.org || it.account).replace(/[\\/:*?"<>|\s]+/g, "")}_${(it.one || "").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_").slice(0, 32)}.png`;
}
function Material({ it, target, tone }: { it: HubItem; target?: React.RefObject<HTMLElement | null>; tone: "onColor" | "plain" }) {
  const [done, setDone] = useState<"" | "copy" | "png" | "fail">("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(""), 1800); return () => clearTimeout(t); }, [done]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(copyLine(it)); setDone("copy"); } catch { setDone("fail"); }
  };
  const png = async () => {
    if (!target?.current || busy) return;
    setBusy(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(target.current, { pixelRatio: 3, cacheBust: false, filter: (n) => !(n instanceof HTMLElement && n.dataset.noexport !== undefined) });
      const a = document.createElement("a"); a.href = url; a.download = fileName(it); a.click();
      setDone("png");
    } catch { setDone("fail"); }
    setBusy(false);
  };
  const btn = tone === "onColor"
    ? "bg-white/15 text-current hover:bg-white/25 ring-1 ring-inset ring-white/25"
    : "bg-gray-100 text-gray-700 hover:bg-gray-200 hover:text-gray-900";
  const cls = `inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11.5px] font-bold transition-colors ${btn} ${focusRing}`;
  return (
    <div data-noexport="" role="group" aria-label={`소재로 쓰기 — ${it.one}`} className="flex flex-wrap items-center gap-1">
      <span className={`mr-0.5 text-[11px] font-bold ${tone === "onColor" ? "opacity-80" : "text-gray-400"}`}>소재로 쓰기</span>
      <button type="button" onClick={() => void copy()} className={cls} title={copyLine(it)}>
        {done === "copy" ? <IconCheck size={13} stroke={2.4} aria-hidden="true" /> : <IconCopy size={13} stroke={2.2} aria-hidden="true" />}카피
      </button>
      {it.source_url && (
        <a href={it.source_url} target="_blank" rel="noreferrer" className={cls}>
          <IconExternalLink size={13} stroke={2.2} aria-hidden="true" />원문<span className="sr-only"> (새 창)</span>
        </a>
      )}
      {target && <button type="button" onClick={() => void png()} disabled={busy} className={`${cls} disabled:opacity-60`}>
        {done === "png" ? <IconCheck size={13} stroke={2.4} aria-hidden="true" /> : <IconPhotoDown size={13} stroke={2.2} aria-hidden="true" />}PNG
      </button>}
      <span role="status" aria-live="polite" className="text-[11px] font-semibold">
        {done === "copy" ? "카피를 복사했습니다" : done === "png" ? "PNG 를 저장했습니다" : done === "fail" ? "실패했습니다 · 다시 눌러 주세요" : ""}
      </span>
    </div>
  );
}

/** 기간 표지 — 임박은 흰 바탕 빨강 글자로 튀게, 나머지는 반투명 */
function PeriodBadge({ it, onColor }: { it: HubItem; onColor: boolean }) {
  const d = daysOf(it);
  const urgent = isUrgent(it) && (d == null || d >= 0);
  const text = urgent ? (d === 0 ? "오늘 마감" : `D-${d}`) : periodText(it);
  if (urgent) return <span className="inline-flex items-center rounded-full bg-[#fff] px-2.5 py-1 text-[12px] font-extrabold tabular-nums text-[#B91C1C] shadow-sm ring-1 ring-red-200">{text}</span>;
  const vague = noPeriod(it);
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-bold tabular-nums ${onColor ? "bg-black/20 text-current" : "bg-gray-100 text-gray-700"} ${vague ? "italic opacity-90" : ""}`}>{text}</span>;
}

function Badges({ it, onColor }: { it: ShowRow; onColor: boolean }) {
  return (
    <>
      {it.isNew && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10.5px] font-extrabold text-white">새로</span>}
      {it.kids.length > 0 && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${onColor ? "bg-black/20" : "bg-navy/[0.07] text-navy"}`}>채널 {it.kids.length + 1}곳</span>}
    </>
  );
}

/** 피처 카드 — 브랜드 색 바탕 · 큰 숫자. big 이면 격자 두 칸 × 두 줄 */
export function FeatureCard({ it, logo, color, big, open, index, onOpen }: { it: ShowRow; logo?: string; color: string; big?: boolean; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const { bg, ink, soft } = inkFor(color);
  const cap = heroCaption(it);
  const aud = audLabel(it);
  const hero = (it.sl || "혜택").trim();
  const heroSize = big ? (hero.length > 5 ? "clamp(48px, 7vw, 88px)" : "clamp(96px, 13vw, 168px)") : hero.length > 5 ? 38 : 56;
  const mode = imageMode(it);
  return (
    <article style={{ animationDelay: `${index * 50}ms` }}
      className={`hub-rise group relative flex flex-col overflow-hidden rounded-[18px] transition-[transform,box-shadow] duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgba(5,0,114,0.55)] ${big ? "sm:col-span-2 lg:row-span-2" : ""} ${open ? "ring-[3px] ring-periwinkle ring-offset-2 ring-offset-[rgb(var(--bg))]" : ""}`}>
      {/* 카드 면 — PNG 로 저장되는 부분 */}
      <div ref={face} style={{ backgroundColor: bg, color: ink }} className={`relative flex flex-1 flex-col ${big ? "min-h-[360px] p-6" : "min-h-[200px] p-4"}`}>
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,0.22), transparent 55%), radial-gradient(80% 60% at 0% 100%, rgba(0,0,0,0.18), transparent 60%)" }} />
        {mode === "cover" && (
          /* 12/11 민열님: 사진은 카드 배경 전체에 — 브랜드 색을 위·아래로 덮어 글자 대비 유지 */
          <>
            <img src={it.image ?? undefined} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
            <span aria-hidden="true" className="pointer-events-none absolute inset-0"
              style={{ background: `linear-gradient(180deg, ${bg}e6 0%, ${bg}59 30%, ${bg}40 50%, ${bg}d9 78%, ${bg} 100%)` }} />
          </>
        )}
        <div className="relative flex items-start gap-2.5">
          <Mark it={it} src={logo} size={big ? 44 : 32} />
          <span className="min-w-0 flex-1">
            <b className={`block truncate font-extrabold ${big ? "text-[15px]" : "text-[13px]"}`}>{it.org || it.provider || it.account}</b>
            <span style={{ color: soft }} className="block truncate text-[11.5px] font-semibold">{it.topic || "혜택"}{it.where ? ` · ${it.where}` : ""}</span>
          </span>
          <PeriodBadge it={it} onColor />
        </div>
        {mode === "contain" && (
          /* 공공누리 3유형(변경금지) — 자르기 · 흐림 · 글자 얹기 없이 원본 비율 그대로, 글자와 겹치지 않는 제 칸에 */
          <img src={it.image ?? undefined} alt="" className={`pointer-events-none relative mt-3 block w-full rounded-[10px] bg-black/10 object-contain ${big ? "max-h-[220px]" : "max-h-[120px]"}`} />
        )}
        <div className={`relative flex items-end gap-2 ${big ? "mt-auto pt-8" : "mt-auto pt-4"}`}>
          <span style={{ fontSize: heroSize, lineHeight: 0.92 }} className="font-display tracking-[-0.04em] tabular-nums">{hero}</span>
          {cap && <span className={`pb-1 font-extrabold ${big ? "text-[20px]" : "text-[14px]"}`}>{cap}</span>}
        </div>
        <button type="button" onClick={onOpen} aria-expanded={open}
          className="mt-3 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-white/90">
          <span className={`block font-bold leading-snug tracking-[-0.02em] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden ${big ? "text-[22px]" : "text-[15px]"}`}>{it.one}</span>
          {aud !== "원문에 없음" && <span style={{ color: soft }} className={`mt-1 block truncate font-medium ${big ? "text-[13.5px]" : "text-[12px]"}`}>대상 {aud}</span>}
        </button>
        <span className="relative mt-2 flex flex-wrap gap-1"><Badges it={it} onColor /></span>
        {mode !== "none" && it.image_credit && (
          /* 출처 표기 — 이미지가 있으면 늘 보이게(공공누리 조건) */
          <span style={{ color: soft }} className="relative mt-2 block truncate text-right text-[10.5px] font-semibold">이미지 {it.image_credit}</span>
        )}
      </div>
      <div style={{ backgroundColor: bg, color: ink }} className="relative border-t border-black/10 px-3 py-2 [filter:brightness(0.92)]">
        <Material it={it} target={face} tone="onColor" />
      </div>
    </article>
  );
}

/** 중간 타일 — 흰 카드 왼쪽에 브랜드 색 숫자 칸 */
export function Tile({ it, logo, color, open, index, onOpen }: { it: ShowRow; logo?: string; color: string; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const { bg, ink } = inkFor(color);
  const hero = (it.sl || "혜택").trim();
  const cap = heroCaption(it);
  return (
    <article style={{ animationDelay: `${120 + index * 30}ms` }}
      className={`hub-rise relative flex flex-col overflow-hidden rounded-[14px] border bg-white transition-[border-color,box-shadow] ${open ? "border-navy/40 ring-2 ring-periwinkle/60" : "border-gray-200 hover:border-gray-300 hover:shadow-[0_10px_28px_-20px_rgba(5,0,114,0.45)]"}`}>
      <div ref={face} className="relative flex flex-1 items-stretch bg-white">
        <span style={{ backgroundColor: bg, color: ink }} className="relative flex w-[92px] shrink-0 flex-col items-center justify-center overflow-hidden px-1.5 py-3 text-center">
          {imageMode(it) === "cover" && (
            /* 12/11 사진이 있으면 숫자 칸 배경에 — 브랜드 색을 덮어 숫자가 읽히게 */
            <>
              <img src={it.image ?? undefined} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundColor: `${bg}b3` }} />
            </>
          )}
          <span className={`relative font-display leading-none tracking-[-0.04em] tabular-nums ${hero.length > 5 ? "text-[17px]" : "text-[26px]"}`}>{hero}</span>
          {cap && <span className="relative mt-1 text-[11px] font-extrabold opacity-90">{cap}</span>}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5">
          <span className="flex items-center gap-1.5">
            <Mark it={it} src={logo} size={18} />
            <b className="min-w-0 truncate text-[12px] font-bold text-gray-700">{it.org || it.provider || it.account}</b>
            <span className="ml-auto"><PeriodBadge it={it} onColor={false} /></span>
          </span>
          <button type="button" onClick={onOpen} aria-expanded={open}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-periwinkle">
            <span className="block overflow-hidden text-[14px] font-bold leading-snug tracking-[-0.015em] text-gray-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">{it.one}</span>
          </button>
          <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-gray-500">
            <span className="truncate">대상 {audLabel(it)}</span>
            <Badges it={it} onColor={false} />
          </span>
        </span>
      </div>
      <div className="relative border-t border-gray-100 px-2.5 py-1.5">
        <Material it={it} target={face} tone="plain" />
      </div>
    </article>
  );
}

/** 목록 줄 · 상세 안에서 쓰는 소재 버튼(그림 없이 카피 · 원문만) */
export function MaterialPlain({ it }: { it: HubItem }) {
  return <Material it={it} tone="plain" />;
}
