"use client";

import { useEffect, useRef, useState } from "react";
import { IconCopy, IconCheck, IconExternalLink, IconPhotoDown } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import type { HubItem } from "./hubApi";
import { UsedBadge, UsedButton } from "./Used";
import { audLabel, daysOf, dominant, heroCaption, imageMode, inkFor, isPopup, isUrgent, copyLine, NAVY, noPeriod, periodText, popupLine, TOPIC_COLOR } from "./pull";

/**
 * 허브 쇼케이스(1211 v2) — 끌리는 혜택을 크게. 피처 카드와 중간 타일.
 * 12/11 15:50 민열님 「가독성도 안 좋고 예쁘지도 않다」 → 사진과 글자를 나눈다(Student Beans · App Store Today 카드 방식).
 *   사진은 덮개 · 글자 없이 제 칸(4:5 · 타일은 정사각 썸네일)에, 글자는 그 밖 흰 패널에. 혜택 크기는 브랜드 색 칩으로 한 번만.
 *   사진 없는 카드는 같은 칸에 브랜드 색 + 큰 숫자 — 격자가 고르게.
 * 「소재로 쓰기」는 카드에 올리거나 포커스가 들어올 때 나오는 아이콘 셋(카피 · 원문 · PNG), 터치 화면에선 늘 보인다.
 * PNG 에는 아이콘(data-noexport)을 빼고 사진 + 패널 전체를 담는다(html-to-image, 이미 있는 의존성).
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
type Done = "" | "copy" | "png" | "fail";
const DONE_TEXT: Record<Done, string> = { "": "", copy: "카피를 복사했습니다", png: "PNG 를 저장했습니다", fail: "실패했습니다 · 다시 눌러 주세요" };
/** 카피 복사 · 카드 면 PNG 저장 — 글 버튼(목록 · 상세)과 아이콘 버튼(카드 · 타일)이 같이 쓴다 */
function useMaterial(it: HubItem, target?: React.RefObject<HTMLElement | null>) {
  const [done, setDone] = useState<Done>("");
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
  return { done, busy, copy, png };
}

/** 목록 · 상세 안의 글 버튼(카피 · 원문) */
function MaterialText({ it }: { it: HubItem }) {
  const { done, copy } = useMaterial(it);
  const cls = `inline-flex items-center gap-1 rounded-[8px] bg-gray-100 px-2 py-1 text-[11.5px] font-bold text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900 ${focusRing}`;
  return (
    <div data-noexport="" role="group" aria-label={`소재로 쓰기 — ${it.one}`} className="flex flex-wrap items-center gap-1">
      <span className="mr-0.5 text-[11px] font-bold text-gray-500">소재로 쓰기</span>
      <button type="button" onClick={() => void copy()} className={cls} title={copyLine(it)}>
        {done === "copy" ? <IconCheck size={13} stroke={2.4} aria-hidden="true" /> : <IconCopy size={13} stroke={2.2} aria-hidden="true" />}카피
      </button>
      {it.source_url && (
        <a href={it.source_url} target="_blank" rel="noreferrer" className={cls}>
          <IconExternalLink size={13} stroke={2.2} aria-hidden="true" />원문<span className="sr-only"> (새 창)</span>
        </a>
      )}
      <UsedButton it={it} cls={cls} text />
      <span role="status" aria-live="polite" className="text-[11px] font-semibold">{DONE_TEXT[done]}</span>
    </div>
  );
}

/**
 * 카드 · 타일의 소재 버튼 — 아이콘 셋(카피 · 원문 · PNG). 마우스면 카드에 올리거나 키보드로 들어올 때만 보이고,
 * 터치 화면(hover 없음)에선 늘 보인다. 버튼 자체는 늘 탭 순서에 있다(보이지 않을 땐 포커스가 들어오면서 드러난다)
 */
const ICON_SIZE = {
  sm: { btn: "h-7 w-7", ic: 14 },
  md: { btn: "h-[28px] w-[28px] sm:h-8 sm:w-8", ic: 15 },
  lg: { btn: "h-8 w-8 sm:h-9 sm:w-9", ic: 17 },
} as const;
function MaterialIcons({ it, target, size = "md", place = "right-2 top-2" }: { it: HubItem; target: React.RefObject<HTMLElement | null>; size?: keyof typeof ICON_SIZE; place?: string }) {
  const { done, busy, copy, png } = useMaterial(it, target);
  const btn = `grid place-items-center rounded-full bg-[rgba(255,255,255,0.95)] text-[#0B0B2B] shadow-[0_2px_10px_-2px_rgba(11,11,43,0.35)] ring-1 ring-black/10 [@media(hover:none)]:shadow-[0_1px_4px_-1px_rgba(11,11,43,0.3)] transition-[background-color,transform] duration-150 hover:bg-[#fff] active:scale-[0.94] motion-reduce:active:scale-100 ${focusRing}`;
  const { btn: dim, ic } = ICON_SIZE[size];
  return (
    <div data-noexport="" role="group" aria-label={`소재로 쓰기 — ${it.one}`}
      className={`absolute ${place} z-10 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100`}>
      {done && <span role="status" aria-live="polite" className="rounded-full bg-[#0B0B2B] px-2.5 py-1 text-[11px] font-bold text-white shadow">{DONE_TEXT[done]}</span>}
      {!done && <span role="status" aria-live="polite" className="sr-only" />}
      <button type="button" onClick={() => void copy()} className={`${btn} ${dim}`} aria-label="카피 한 줄 복사" title={`카피 복사 — ${copyLine(it)}`}>
        {done === "copy" ? <IconCheck size={ic} stroke={2.4} aria-hidden="true" /> : <IconCopy size={ic} stroke={2} aria-hidden="true" />}
      </button>
      {it.source_url && (
        <a href={it.source_url} target="_blank" rel="noreferrer" className={`${btn} ${dim}`} aria-label="원문 열기 (새 창)" title="원문 열기">
          <IconExternalLink size={ic} stroke={2} aria-hidden="true" />
        </a>
      )}
      <UsedButton it={it} cls={`${btn} ${dim}`} ic={ic} />
      <button type="button" onClick={() => void png()} disabled={busy} className={`${btn} ${dim} disabled:opacity-60`} aria-label="카드 그림 PNG 저장" title="PNG 저장">
        {done === "png" ? <IconCheck size={ic} stroke={2.4} aria-hidden="true" /> : <IconPhotoDown size={ic} stroke={2} aria-hidden="true" />}
      </button>
    </div>
  );
}

/** 기간 표지 — 임박(3일 이내)만 빨강으로 튀게, 나머지는 조용한 회색 */
function PeriodBadge({ it, big }: { it: HubItem; big?: boolean }) {
  const d = daysOf(it);
  const urgent = isUrgent(it) && (d == null || d >= 0);
  const size = big ? "px-2.5 py-1 text-[12.5px]" : "px-2 py-[3px] text-[11.5px]";
  if (urgent) return <span className={`inline-flex shrink-0 items-center rounded-full bg-[#FDECEC] font-extrabold tabular-nums text-[#B91C1C] [:root[data-theme=dark]_&]:bg-red-400/15 [:root[data-theme=dark]_&]:text-red-200 ${size}`}>{d === 0 ? "오늘 마감" : `D-${d}`}</span>;
  return <span className={`inline-flex shrink-0 items-center rounded-full bg-gray-100 font-bold tabular-nums text-gray-600 ${size} ${noPeriod(it) ? "italic" : ""}`}>{periodText(it)}</span>;
}

function Badges({ it }: { it: ShowRow }) {
  return (
    <>
      {isPopup(it) && <span className="shrink-0 rounded-full bg-[#FFF4E0] px-2 py-[3px] text-[10.5px] font-extrabold text-[#8A4B00] [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200">팝업</span>}
      {it.isNew && <span className="shrink-0 rounded-full bg-[#D92D20] px-2 py-[3px] text-[10.5px] font-extrabold text-white">새로</span>}
      {it.kids.length > 0 && <span className="shrink-0 rounded-full bg-navy/[0.07] px-2 py-[3px] text-[10.5px] font-extrabold text-navy">채널 {it.kids.length + 1}곳</span>}
    </>
  );
}

/** 혜택 크기 칩 — 사진이 있는 카드에서만(사진 없는 카드는 사진 칸의 큰 숫자가 그 역할) */
function HeroChip({ it, color, big }: { it: HubItem; color: string; big?: boolean }) {
  const { bg, ink } = inkFor(color);
  const hero = (it.sl || "혜택").trim();
  const cap = heroCaption(it);
  return (
    <span style={{ backgroundColor: bg, color: ink }}
      className={`inline-flex shrink-0 items-baseline gap-1 rounded-[8px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${big ? "px-3 py-2 text-[26px]" : "px-2 py-[5px] text-[15px]"}`}>
      {hero}{cap && <span className={big ? "text-[14px]" : "text-[11px]"}>{cap}</span>}
    </span>
  );
}

/**
 * 사진 칸 — 덮개 · 글자 없이 원본 그대로. 인스타 포스터는 대부분 4:5 라 4:5 칸에 cover 로 거의 다 보인다.
 * 공공누리 3유형(변경금지)은 contain(자르지 않음). 사진이 없으면 같은 칸에 브랜드 색 + 큰 숫자(격자가 고르게)
 */
function PhotoSlot({ it, logo, color, big, className }: { it: HubItem; logo?: string; color: string; big?: boolean; className: string }) {
  const mode = imageMode(it);
  if (mode === "cover") return (
    <div className={`relative overflow-hidden bg-gray-100 ${className}`}>
      <img src={it.image ?? undefined} alt="" loading="lazy" decoding="async"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.025]" />
    </div>
  );
  if (mode === "contain") return (
    <div className={`relative overflow-hidden bg-gray-100 ${className}`}>
      <img src={it.image ?? undefined} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-contain" />
    </div>
  );
  const { bg, ink, soft } = inkFor(color);
  const hero = (it.sl || "혜택").trim();
  const cap = heroCaption(it);
  const heroSize = big ? (hero.length > 5 ? "clamp(40px, 5.2vw, 76px)" : "clamp(72px, 9vw, 140px)") : hero.length > 5 ? "clamp(26px, 2.4vw, 34px)" : "clamp(44px, 4.4vw, 64px)";
  return (
    <div style={{ backgroundColor: bg, color: ink }} className={`relative flex flex-col justify-between overflow-hidden ${big ? "p-6" : "p-4"} ${className}`}>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,0.20), transparent 55%), radial-gradient(80% 60% at 0% 100%, rgba(0,0,0,0.16), transparent 60%)" }} />
      <span className="relative flex items-center gap-2">
        <Mark it={it} src={logo} size={big ? 40 : 30} />
        <span style={{ color: soft }} className="min-w-0 truncate text-[12px] font-bold">{it.topic || "혜택"}</span>
      </span>
      <span className="relative block">
        <span style={{ fontSize: heroSize, lineHeight: 0.92 }} className="block font-display tracking-[-0.04em] tabular-nums">{hero}</span>
        {cap && <span className={`mt-1.5 block font-extrabold ${big ? "text-[20px]" : "text-[14px]"}`}>{cap}</span>}
      </span>
    </div>
  );
}

/** 출처 표기 — 사진이 있으면 늘 보이게(공공누리 · 인스타 출처 조건). 사진 칸 바로 아래 */
const credit = (it: HubItem) => (imageMode(it) !== "none" && it.image_credit ? `이미지 ${it.image_credit}` : "");

/**
 * 피처 카드 — 위: 사진 칸(4:5), 아래: 흰 패널(혜택 칩 · 제목 2줄 · 대상 · 브랜드 · 기간).
 * big(첫 장) 이면 넓은 화면에서 두 칸 × 두 줄, 좁은 화면에선 사진 왼쪽 · 글자 오른쪽으로 한 줄을 다 쓴다
 */
export function FeatureCard({ it, logo, color, big, open, index, onOpen }: { it: ShowRow; logo?: string; color: string; big?: boolean; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const aud = audLabel(it);
  const photo = imageMode(it) !== "none";
  const cr = credit(it);
  const org = it.org || it.provider || it.account;
  return (
    <article style={{ animationDelay: `${index * 50}ms` }}
      className={`hub-rise group relative flex flex-col overflow-hidden rounded-[18px] border bg-white transition-[transform,box-shadow,border-color] duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgba(5,0,114,0.5)] ${big ? "col-span-2 lg:row-span-2" : ""} ${open ? "border-periwinkle ring-[3px] ring-periwinkle/70 ring-offset-2 ring-offset-[rgb(var(--bg))]" : "border-gray-200 hover:border-gray-300"}`}>
      {/* 카드 면 — PNG 로 저장되는 부분(사진 + 패널 전체) */}
      <div ref={face} className={`flex flex-1 bg-white ${big ? "flex-row lg:flex-col" : "flex-col"}`}>
        <figure className={`m-0 flex flex-col ${big ? "w-1/2 shrink-0 lg:w-full lg:flex-1" : ""}`}>
          <PhotoSlot it={it} logo={logo} color={color} big={big} className={big ? "aspect-[4/5] lg:aspect-auto lg:min-h-[420px] lg:flex-1" : "aspect-[4/5]"} />
          {cr && <figcaption className={`truncate border-b border-gray-100 font-medium text-gray-500 ${big ? "px-4 py-1.5 text-[11px]" : "px-3 py-1 text-[10.5px]"}`}>{cr}</figcaption>}
        </figure>
        <div className={`flex min-w-0 flex-1 flex-col ${big ? "justify-center gap-2.5 p-4 sm:p-6 lg:flex-none lg:justify-start lg:gap-2 lg:p-5" : "gap-1.5 p-3 sm:p-3.5"}`}>
          {(photo || it.isNew || it.kids.length > 0 || isPopup(it)) && (
            <span className="flex flex-wrap items-center gap-1.5">
              {photo && <HeroChip it={it} color={color} big={big} />}
              <Badges it={it} />
            </span>
          )}
          <button type="button" onClick={onOpen} aria-expanded={open}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[18px] focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-periwinkle">
            <span className={`block overflow-hidden font-bold leading-[1.35] tracking-[-0.02em] text-gray-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] ${big ? "text-[17px] sm:text-[22px]" : "text-[14px] sm:text-[15px]"}`}>{it.one}</span>
          </button>
          {popupLine(it) && <span className={`block truncate font-semibold text-gray-600 ${big ? "text-[13.5px]" : "text-[12px]"}`}>{popupLine(it)}</span>}
          {aud !== "원문에 없음" && <span className={`block truncate font-medium text-gray-500 ${big ? "text-[13.5px]" : "text-[12px]"}`}>대상 {aud}</span>}
          <UsedBadge it={it} className="relative z-10 self-start" />
          <span className={`mt-auto flex min-w-0 items-center gap-1.5 ${big ? "pt-2" : "pt-1.5"}`}>
            <Mark it={it} src={logo} size={big ? 22 : 18} />
            <b className={`min-w-0 flex-1 truncate font-bold text-gray-700 ${big ? "text-[13px]" : "text-[12px]"}`}>{org}</b>
            <PeriodBadge it={it} big={big} />
          </span>
        </div>
      </div>
      {/* 큰 카드는 좁은 화면에서 사진이 왼쪽이라 아이콘도 사진 쪽 위에 — 오른쪽 패널의 칩을 가리지 않게 */}
      <MaterialIcons it={it} target={face} size={big ? "lg" : "md"} place={big ? "left-2 top-2 lg:left-auto lg:right-2" : "right-2 top-2"} />
    </article>
  );
}

/** 중간 타일 — 왼쪽 정사각 썸네일(사진 · 없으면 브랜드 색 숫자), 오른쪽 글자 */
export function Tile({ it, logo, color, open, index, onOpen }: { it: ShowRow; logo?: string; color: string; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const mode = imageMode(it);
  const photo = mode !== "none";
  const aud = audLabel(it);
  const cr = credit(it);
  const { bg, ink } = inkFor(color);
  const hero = (it.sl || "혜택").trim();
  const cap = heroCaption(it);
  return (
    <article style={{ animationDelay: `${120 + index * 30}ms` }}
      className={`hub-rise group relative flex overflow-hidden rounded-[14px] border bg-white transition-[border-color,box-shadow] ${open ? "border-periwinkle ring-2 ring-periwinkle/60" : "border-gray-200 hover:border-gray-300 hover:shadow-[0_10px_28px_-20px_rgba(5,0,114,0.45)]"}`}>
      <div ref={face} className="flex min-w-0 flex-1 items-start gap-3 bg-white p-2.5">
        {photo ? (
          <span className="relative block h-[92px] w-[92px] shrink-0 overflow-hidden rounded-[10px] bg-gray-100 ring-1 ring-inset ring-black/5">
            <img src={it.image ?? undefined} alt="" loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full ${mode === "contain" ? "object-contain" : "object-cover"}`} />
          </span>
        ) : (
          <span style={{ backgroundColor: bg, color: ink }} className="flex h-[92px] w-[92px] shrink-0 flex-col items-center justify-center rounded-[10px] px-1.5 text-center">
            <span className={`font-display leading-none tracking-[-0.04em] tabular-nums ${hero.length > 5 ? "text-[17px]" : "text-[28px]"}`}>{hero}</span>
            {cap && <span className="mt-1 text-[11px] font-extrabold">{cap}</span>}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1 py-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 [@media(hover:none)]:pr-[92px]">
            {photo && <HeroChip it={it} color={color} />}
            <PeriodBadge it={it} />
            <Badges it={it} />
          </span>
          <button type="button" onClick={onOpen} aria-expanded={open}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-periwinkle">
            <span className="block overflow-hidden text-[14px] font-bold leading-snug tracking-[-0.015em] text-gray-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">{it.one}</span>
          </button>
          {popupLine(it) && <span className="truncate text-[11.5px] font-semibold text-gray-600">{popupLine(it)}</span>}
          <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-gray-500">
            <Mark it={it} src={logo} size={16} />
            <b className="max-w-[55%] shrink-0 truncate font-bold text-gray-700">{it.org || it.provider || it.account}</b>
            {aud !== "원문에 없음" && <span className="min-w-0 truncate">· 대상 {aud}</span>}
          </span>
          <UsedBadge it={it} className="relative z-10 self-start" />
          {cr && <span className="truncate text-[10.5px] font-medium text-gray-500">{cr}</span>}
        </span>
      </div>
      <MaterialIcons it={it} target={face} size="sm" />
    </article>
  );
}

/** 목록 줄 · 상세 안에서 쓰는 소재 버튼(그림 없이 카피 · 원문만) */
export function MaterialPlain({ it }: { it: HubItem }) {
  return <MaterialText it={it} />;
}
