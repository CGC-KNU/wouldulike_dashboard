"use client";

import { useEffect, useRef, useState } from "react";
import { IconArrowUpRight, IconBrandInstagram, IconCopy, IconCheck, IconExternalLink, IconPhotoDown, IconTicket } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import type { HubItem } from "./hubApi";
import type { HubLink, LinkKind } from "./pull";
import { UsedBadge, UsedButton } from "./Used";
import { audLabel, bigOf, condLine, daysOf, dominant, heroCaption, imageCredit, imageMode, inkFor, isPopup, isStudent, isUrgent, copyLine, heroText, linksOf, NAVY, powTier, periodText, popupLine, priceLine, TOPIC_COLOR } from "./pull";

/**
 * 허브 쇼케이스(1211 v2) — 피처 카드. 12/13 대학생 · 20대 칸의 작은 갈래(팝업 · 할인 · 기타) 격자가 이 카드를 촘촘히 쓴다(가로 갤러리 · 중간 타일은 없앰).
 * 12/11 15:50 민열님 「가독성도 안 좋고 예쁘지도 않다」 → 사진과 글자를 나눈다(Student Beans · App Store Today 카드 방식).
 *   사진은 덮개 · 글자 없이 제 칸(4:5)에, 글자는 그 밖 흰 패널에. 혜택 크기는 브랜드 색 칩으로 한 번만.
 *   사진 없는 카드는 압축형 가로 타일(12/13 21:37) — 큰 빈 사진 칸을 없앴다.
 * 「소재로 쓰기」는 카드에 올리거나 포커스가 들어올 때 나오는 아이콘 셋(카피 · 링크 · PNG), 터치 화면에선 늘 보인다.
 * 12/14 링크: 「원문」 하나이던 자리를 대표 링크(link_best)로 — 쿠폰 · 신청은 카드에 늘 보이는 주 버튼, 상세 · 원문은 아이콘.
 * PNG 에는 아이콘(data-noexport)을 빼고 사진 + 패널 전체를 담는다(html-to-image, 이미 있는 의존성).
 * 12/18 지인 설문 v4(완료 18명) 결론 반영 — 틀(#467 사진 4:5 · 아래 글 패널)은 그대로:
 *   혜택(할인 폭)은 크게 · 브랜드는 작게(15:3), 조건 한 줄(안 쓰는 이유 1위 「조건이 복잡해서」 12/18), 원래 가격 → 할인 가격,
 *   기간 표기 없는 혜택도 다른 카드와 같은 무게로(기간 미상 40% > 기간 표시 30%, 14:4). 조건 · 가격은 원문에 있을 때만 나온다.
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

/** 로고 · 없으면 글자 두 개(흰 칸, 다크에선 옅은 남색 — 대비) */
function Mark({ it, src, size }: { it: HubItem; src?: string; size: number }) {
  const r = Math.round(size * 0.26);
  if (src) return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: r }} className="shrink-0 bg-white object-cover ring-1 ring-black/10" />;
  const t = it.account === "gov24" ? "정부" : (it.org || it.provider || "?").slice(0, 2);
  return <span style={{ width: size, height: size, borderRadius: r, fontSize: size * 0.34 }} className="grid shrink-0 place-items-center bg-white font-extrabold tracking-[-0.04em] text-[#0B0B2B] ring-1 ring-black/10 [:root[data-theme=dark]_&]:bg-[#9A9CF2]/15 [:root[data-theme=dark]_&]:text-[#C9CAFF] [:root[data-theme=dark]_&]:ring-white/10">{t}</span>;
}

/* ── 소재로 쓰기 ── */
function fileName(it: HubItem) {
  return `허브_${(it.org || it.account).replace(/[\\/:*?"<>|\s]+/g, "")}_${(it.one || "").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_").slice(0, 32)}.png`;
}
type Done = "" | "copy" | "png" | "fail";
const DONE_TEXT: Record<Done, string> = { "": "", copy: "카피를 복사했습니다", png: "PNG 를 저장했습니다", fail: "실패했습니다 · 다시 눌러 주세요" };
/** 카피 복사 · 카드 면 PNG 저장 — 글 버튼(목록 · 상세)과 아이콘 버튼(카드)이 같이 쓴다 */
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

/* ── 링크(12/14) — 쿠폰 · 신청은 주 행동(네이비), 상세는 보조(선), 원문은 조용하게(글자만) ── */
const LINK_REL = "noopener noreferrer";
const LINK_PRESS = "transition-[background-color,border-color,filter,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 touch-manipulation";
const LINK_TONE: Record<LinkKind, string> = {
  coupon: "bg-[linear-gradient(180deg,#1512a3_0%,#050072_100%)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_16px_-8px_rgba(5,0,114,0.6)] hover:brightness-110 [:root[data-theme=dark]_&]:bg-none [:root[data-theme=dark]_&]:bg-[#3B3DB0]",
  detail: "border border-navy/20 bg-white text-navy hover:border-navy/40 hover:bg-navy/[0.04] [:root[data-theme=dark]_&]:border-[#9A9CF2]/30 [:root[data-theme=dark]_&]:text-[#C9CAFF]",
  source: "bg-black/[0.04] text-gray-600 hover:bg-black/[0.07] hover:text-gray-900",
};
function LinkGlyph({ l, size, stroke = 2 }: { l: HubLink; size: number; stroke?: number }) {
  const p = { size, stroke, "aria-hidden": true, className: "shrink-0" } as const;
  if (l.kind === "coupon") return <IconTicket {...p} />;
  if (l.kind === "detail") return <IconArrowUpRight {...p} />;
  return l.insta ? <IconBrandInstagram {...p} /> : <IconExternalLink {...p} />;
}

/**
 * 상세 안의 링크 줄 — 대표 링크 버튼 하나(갈래에 따라 무게가 다르다) + 주소가 다를 때만 작은 보조 링크(상세 · 원래 글).
 * 긴 주소는 글로 내지 않는다: 보조 링크엔 호스트만(잘림), 온 주소는 title 로. 링크가 없으면 한 줄 안내
 */
export function HubLinks({ it }: { it: HubItem }) {
  const { main, subs } = linksOf(it);
  if (!main) return <p className="text-[12px] italic text-gray-400">연결된 링크가 없습니다</p>;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <a href={main.href} target="_blank" rel={LINK_REL} title={main.href}
        className={`inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-[10px] font-bold tracking-[-0.01em] ${main.kind === "coupon" ? "px-4 text-[13.5px]" : "px-3 text-[12.5px]"} ${LINK_TONE[main.kind]} ${LINK_PRESS} ${focusRing}`}>
        <LinkGlyph l={main} size={main.kind === "coupon" ? 16 : 14} />
        <span className="truncate">{main.label}</span>
        {main.kind === "coupon" && <IconArrowUpRight size={14} stroke={2.2} aria-hidden="true" className="-mr-1 shrink-0 opacity-70" />}
        <span className="sr-only"> (새 창)</span>
      </a>
      {subs.map((l) => (
        <a key={l.kind} href={l.href} target="_blank" rel={LINK_REL} title={l.href}
          className={`group/sub inline-flex min-w-0 max-w-full items-center gap-1 rounded-[6px] py-1 text-[11.5px] font-semibold text-gray-500 transition-colors hover:text-navy [:root[data-theme=dark]_&]:hover:text-[#C9CAFF] ${focusRing}`}>
          <LinkGlyph l={l} size={13} />
          <span className="shrink-0 underline-offset-2 group-hover/sub:underline">{l.label}</span>
          <span className="min-w-0 truncate font-medium text-gray-400">{l.host}</span>
          <span className="sr-only"> (새 창)</span>
        </a>
      ))}
    </div>
  );
}

/**
 * 카드의 주 버튼 — 대표 링크가 쿠폰 · 신청일 때만. 늘 보인다(카드 전체를 덮는 펼침 버튼 위에 올린다).
 * PNG 에는 담지 않는다(data-noexport). 상세 · 원문은 카드에선 아이콘 줄(MaterialIcons)이 맡는다
 */
function CardCta({ it, shape }: { it: HubItem; shape: "big" | "card" | "compact" }) {
  const { main } = linksOf(it);
  if (main?.kind !== "coupon") return null;
  const dim = shape === "big" ? "mt-1 h-10 gap-1.5 self-start rounded-[10px] px-4 text-[14px]"
    : shape === "card" ? "mt-1 h-[30px] w-full gap-1 rounded-[8px] px-2 text-[11.5px]"
    : "h-7 gap-1 self-start rounded-[8px] px-2.5 text-[11px]";
  return (
    <a data-noexport="" href={main.href} target="_blank" rel={LINK_REL} title={main.href}
      className={`relative z-10 inline-flex min-w-0 max-w-full shrink-0 items-center justify-center font-extrabold tracking-[-0.01em] ${dim} ${LINK_TONE.coupon} ${LINK_PRESS} ${focusRing}`}>
      <LinkGlyph l={main} size={shape === "big" ? 17 : 14} stroke={2.2} />
      <span className="truncate">{main.label}</span>
      <span className="sr-only"> (새 창)</span>
    </a>
  );
}

/** 목록 · 상세 안의 글 버튼(카피 · 사용 기록) — 링크는 바로 위 HubLinks 가 맡는다 */
function MaterialText({ it }: { it: HubItem }) {
  const { done, copy } = useMaterial(it);
  const cls = `inline-flex items-center gap-1 rounded-[8px] bg-gray-100 px-2 py-1 text-[11.5px] font-bold text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900 ${focusRing}`;
  return (
    <div data-noexport="" role="group" aria-label={`소재로 쓰기 — ${it.one}`} className="flex flex-wrap items-center gap-1">
      <span className="mr-0.5 text-[11px] font-bold text-gray-500">소재로 쓰기</span>
      <button type="button" onClick={() => void copy()} className={cls} title={copyLine(it)}>
        {done === "copy" ? <IconCheck size={13} stroke={2.4} aria-hidden="true" /> : <IconCopy size={13} stroke={2.2} aria-hidden="true" />}카피
      </button>
      <UsedButton it={it} cls={cls} text />
      <span role="status" aria-live="polite" className="text-[11px] font-semibold">{DONE_TEXT[done]}</span>
    </div>
  );
}

/**
 * 카드의 소재 버튼 — 아이콘 셋(카피 · 링크 · PNG). 링크 아이콘은 대표 링크(상세 · 원문) — 쿠폰이 대표면 주 버튼이 카드에 있으니 여기엔 보조(상세 · 원래 글)를 둔다. 마우스면 카드에 올리거나 키보드로 들어올 때만 보이고,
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
  const { main, subs } = linksOf(it);
  const link = main?.kind === "coupon" ? subs[0] ?? null : main;
  return (
    <div data-noexport="" role="group" aria-label={`소재로 쓰기 — ${it.one}`}
      className={`absolute ${place} z-10 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100`}>
      {done && <span role="status" aria-live="polite" className="rounded-full bg-[#0B0B2B] px-2.5 py-1 text-[11px] font-bold text-white shadow">{DONE_TEXT[done]}</span>}
      {!done && <span role="status" aria-live="polite" className="sr-only" />}
      <button type="button" onClick={() => void copy()} className={`${btn} ${dim}`} aria-label="카피 한 줄 복사" title={`카피 복사 — ${copyLine(it)}`}>
        {done === "copy" ? <IconCheck size={ic} stroke={2.4} aria-hidden="true" /> : <IconCopy size={ic} stroke={2} aria-hidden="true" />}
      </button>
      {link && (
        <a href={link.href} target="_blank" rel={LINK_REL} className={`${btn} ${dim}`} aria-label={`${link.label} 열기 (새 창)`} title={`${link.label} — ${link.host}`}>
          <LinkGlyph l={link} size={ic} />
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
  return <span className={`inline-flex shrink-0 items-center rounded-full bg-gray-100 font-bold tabular-nums text-gray-600 ${size}`}>{periodText(it)}</span>;
}

function Badges({ it }: { it: ShowRow }) {
  return (
    <>
      {isStudent(it) && <span className="shrink-0 rounded-full bg-navy/[0.07] px-2 py-[3px] text-[10.5px] font-extrabold text-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]/15 [:root[data-theme=dark]_&]:text-[#C9CAFF]">대학생</span>}
      {isPopup(it) && <span className="shrink-0 rounded-full bg-[#FFF4E0] px-2 py-[3px] text-[10.5px] font-extrabold text-[#8A4B00] [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200">팝업</span>}
      {it.isNew && <span className="shrink-0 rounded-full bg-[#D92D20] px-2 py-[3px] text-[10.5px] font-extrabold text-white">새로</span>}
      {it.kids.length > 0 && <span className="shrink-0 rounded-full bg-navy/[0.07] px-2 py-[3px] text-[10.5px] font-extrabold text-navy">채널 {it.kids.length + 1}곳</span>}
      {it.fit === "far" && <span data-noexport="" title="쓸모는 있지만 대학생이 당장 누릴 혜택과는 거리가 있어 같은 단계 맨 뒤로 보냅니다" className="shrink-0 rounded-full bg-gray-100 px-2 py-[3px] text-[10.5px] font-semibold text-gray-400">거리 있음</span>}
    </>
  );
}

/** 혜택 크기 칩(사진 카드) — 브랜드 색. 12/18 할인 폭 값(20% · 1+1 · 무료 · 금액)이면 크게, 갈래 이름(증정 · 혜택)이면 예전 크기 */
function HeroChip({ it, color, big }: { it: HubItem; color: string; big?: boolean }) {
  const { bg, ink } = inkFor(color);
  const hero = (it.sl || "혜택").trim();
  const cap = heroCaption(it);
  const strong = bigOf(it) != null;
  return (
    <span style={{ backgroundColor: bg, color: ink }}
      className={`inline-flex shrink-0 items-baseline gap-1 rounded-[8px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${big ? "px-3 py-2 text-[26px]" : strong ? "px-2 py-[5px] text-[19px]" : "px-1.5 py-[4px] text-[13px]"}`}>
      {hero}{cap && <span className={big ? "text-[14px]" : strong ? "text-[11px]" : "text-[10px]"}>{cap}</span>}
    </span>
  );
}

/** 원래 가격 → 할인 가격 · 조건 한 줄(12/18) — 원문에 있을 때만. 둘 다 없으면 아무것도 안 그린다 */
function Terms({ it, big }: { it: HubItem; big?: boolean }) {
  const price = priceLine(it), cond = condLine(it);
  if (!price && !cond) return null;
  const size = big ? "text-[13.5px]" : "text-[11px]";
  return (
    <>
      {price && (
        <span className={`flex min-w-0 items-baseline gap-1 tabular-nums ${size}`}>
          <s className="shrink-0 font-medium text-gray-400">{price.from}</s>
          <span aria-hidden="true" className="shrink-0 text-gray-400">→</span>
          <b className="truncate font-extrabold text-gray-900">{price.to}</b>
          <span className="sr-only">원래 가격 {price.from}, 할인 가격 {price.to}</span>
        </span>
      )}
      {cond && (
        <span title={cond} className={`flex min-w-0 items-baseline gap-1 ${size}`}>
          <span className="shrink-0 font-bold text-gray-400">조건</span>
          <span className="truncate font-semibold text-gray-700">{cond}</span>
        </span>
      )}
    </>
  );
}

/**
 * 사진 칸 — 덮개 · 글자 없이 원본 그대로. 인스타 포스터는 대부분 4:5 라 4:5 칸에 cover 로 거의 다 보인다.
 * 공공누리 3유형(변경금지)은 contain(자르지 않음). 사진 없는 카드는 이 칸 없이 압축형(CompactCard)으로 간다
 */
function PhotoSlot({ it, className }: { it: HubItem; className: string }) {
  const mode = imageMode(it);
  if (mode === "cover") return (
    <div className={`relative overflow-hidden bg-gray-100 ${className}`}>
      <img src={it.image ?? undefined} alt="" loading="lazy" decoding="async"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.025]" />
    </div>
  );
  // 12/12 공공누리 3유형(변경금지 · TourAPI Type3): 자르지도 흐리게 깔지도 않는다 — 원본 그대로 가운데, 남는 칸은 중립색
  if (mode === "contain") return (
    <div className={`relative overflow-hidden bg-[#EEF0F3] [:root[data-theme=dark]_&]:bg-[#1C1D24] ${className}`}>
      <img src={it.image ?? undefined} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-contain" />
    </div>
  );
  return null;
}

/** 출처 표기 — 사진이 있으면 늘 보이게(공공누리 · 인스타 출처 조건). 사진 칸 바로 아래, 관광공사 사진은 표기가 비어도 「한국관광공사」 */
const credit = imageCredit;

/**
 * 피처 카드 — 사진이 있으면 위: 사진 칸(4:5), 아래: 흰 패널(혜택 칩 · 제목 2줄 · 대상 · 브랜드 · 기간).
 * 사진이 없으면 압축형(CompactCard) — 빈 4:5 칸에 큰 글자만 차지하던 것(12/13 21:37 민열님 지적)을 없앤 가로 타일.
 * big(첫 장) 이면 넓은 화면에서 두 칸 × 두 줄, 좁은 화면에선 사진 왼쪽 · 글자 오른쪽으로 한 줄을 다 쓴다
 */
export function FeatureCard(p: { it: ShowRow; logo?: string; color: string; big?: boolean; open: boolean; index: number; onOpen: () => void }) {
  return imageMode(p.it) === "none" ? <CompactCard {...p} /> : <PhotoCard {...p} />;
}

function PhotoCard({ it, logo, color, big, open, index, onOpen }: { it: ShowRow; logo?: string; color: string; big?: boolean; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const aud = audLabel(it);
  const cr = credit(it);
  const org = it.org || it.provider || it.account;
  return (
    <article style={{ animationDelay: `${index * 50}ms` }}
      className={`hub-rise group relative flex h-full flex-col overflow-hidden ${big ? "rounded-[18px]" : "rounded-[14px]"} border bg-white transition-[transform,box-shadow,border-color] duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgba(5,0,114,0.5)] ${big ? "col-span-2 lg:row-span-2" : ""} ${open ? "border-periwinkle ring-[3px] ring-periwinkle/70 ring-offset-2 ring-offset-[rgb(var(--bg))]" : "border-gray-200 hover:border-gray-300"}`}>
      {/* 카드 면 — PNG 로 저장되는 부분(사진 + 패널 전체) */}
      <div ref={face} className={`flex flex-1 bg-white ${big ? "flex-row lg:flex-col" : "flex-col"}`}>
        <figure className={`m-0 flex flex-col ${big ? "w-1/2 shrink-0 lg:w-full lg:flex-1" : ""}`}>
          <PhotoSlot it={it} className={big ? "aspect-[4/5] lg:aspect-auto lg:min-h-[420px] lg:flex-1" : "aspect-[4/5]"} />
          {cr && <figcaption className={`truncate border-b border-gray-100 font-medium text-gray-500 ${big ? "px-4 py-1.5 text-[11px]" : "px-2.5 py-[3px] text-[10px]"}`}>{cr}</figcaption>}
        </figure>
        <div className={`flex min-w-0 flex-1 flex-col ${big ? "justify-center gap-2.5 p-4 sm:p-6 lg:flex-none lg:justify-start lg:gap-2 lg:p-5" : "gap-1 p-2.5"}`}>
          <span className="flex flex-wrap items-center gap-1.5">
            <HeroChip it={it} color={color} big={big} />
            <Badges it={it} />
          </span>
          <button type="button" onClick={onOpen} aria-expanded={open}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[18px] focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-periwinkle">
            <span className={`block overflow-hidden font-bold leading-[1.35] tracking-[-0.02em] text-gray-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] ${big ? "text-[17px] sm:text-[22px]" : "text-[13px]"}`}>{it.one}</span>
          </button>
          <Terms it={it} big={big} />
          {popupLine(it) && <span className={`block truncate font-semibold text-gray-600 ${big ? "text-[13.5px]" : "text-[11px]"}`}>{popupLine(it)}</span>}
          {aud !== "원문에 없음" && <span className={`block truncate font-medium text-gray-500 ${big ? "text-[13.5px]" : "text-[11px]"}`}>대상 {aud}</span>}
          <UsedBadge it={it} className="relative z-10 self-start" />
          {/* 브랜드는 작게(12/18) — 로고 · 이름을 한 단계 줄이고 색을 낮춘다 */}
          <span className={`mt-auto flex min-w-0 items-center gap-1.5 ${big ? "pt-2" : "pt-1"}`}>
            <Mark it={it} src={logo} size={big ? 18 : 14} />
            <span className={`min-w-0 flex-1 truncate font-semibold text-gray-500 ${big ? "text-[12px]" : "text-[10.5px]"}`}>{org}</span>
            <PeriodBadge it={it} big={big} />
          </span>
          <CardCta it={it} shape={big ? "big" : "card"} />
        </div>
      </div>
      {/* 큰 카드는 좁은 화면에서 사진이 왼쪽이라 아이콘도 사진 쪽 위에 — 오른쪽 패널의 칩을 가리지 않게 */}
      <MaterialIcons it={it} target={face} size={big ? "lg" : "md"} place={big ? "left-2 top-2 lg:left-auto lg:right-2" : "right-2 top-2"} />
    </article>
  );
}

/** 혜택 칩 색 — 세기 등급(목록 줄의 세기 칩과 같은 색) */
const POW_CHIP: Record<1 | 2 | 3, string> = {
  3: "bg-navy text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0]",
  2: "bg-navy/[0.08] text-navy [:root[data-theme=dark]_&]:bg-[#9A9CF2]/15 [:root[data-theme=dark]_&]:text-[#C9CAFF]",
  1: "bg-gray-100 text-gray-700",
};

/**
 * 압축형 카드(12/13) — 사진 없는 카드. 가로로 긴 타일: 왼쪽 로고/이니셜(12/18 38 → 30px, 브랜드는 작게), 오른쪽 혜택 칩(세기 등급 색 · 할인 폭 값이면 크게) · 새로 · 팝업 칩,
 * 제목 2줄, 장소 · 브랜드와 기간(D-day) 한 줄. 높이는 사진 카드의 1/3 안팎. 누르면 상세 펼침(사진 카드와 같다)
 */
function CompactCard({ it, logo, open, index, onOpen }: { it: ShowRow; logo?: string; open: boolean; index: number; onOpen: () => void }) {
  const face = useRef<HTMLDivElement>(null);
  const where = isPopup(it) ? (it.popup_info?.venue || it.place || "") : "";
  const org = it.org || it.provider || it.account;
  return (
    <article style={{ animationDelay: `${index * 50}ms` }}
      className={`hub-rise group relative overflow-hidden rounded-[12px] border bg-white transition-[box-shadow,border-color] duration-200 hover:shadow-[0_10px_28px_-20px_rgba(5,0,114,0.5)] ${open ? "border-periwinkle ring-[3px] ring-periwinkle/70 ring-offset-2 ring-offset-[rgb(var(--bg))]" : "border-gray-200 hover:border-gray-300"}`}>
      <div ref={face} className="flex h-full items-start gap-2.5 bg-white p-2.5">
        <Mark it={it} src={logo} size={30} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1 pr-0 [@media(hover:none)]:pr-[120px]">
            <span className={`inline-flex shrink-0 items-baseline rounded-[7px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${bigOf(it) != null ? "px-2 py-[4px] text-[16px]" : "px-1.5 py-[3px] text-[12px]"} ${POW_CHIP[powTier(it.s)]}`}>{heroText(it)}</span>
            <Badges it={it} />
          </span>
          <button type="button" onClick={onOpen} aria-expanded={open}
            className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[12px] focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-periwinkle">
            <span className="block overflow-hidden text-[13px] font-bold leading-[1.35] tracking-[-0.02em] text-gray-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">{it.one}</span>
          </button>
          <Terms it={it} />
          <UsedBadge it={it} className="relative z-10 self-start" />
          <span className="mt-auto flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-gray-500">{where ? `${where} · ${org}` : org}</span>
            <PeriodBadge it={it} />
          </span>
          <CardCta it={it} shape="compact" />
        </div>
      </div>
      <MaterialIcons it={it} target={face} size="sm" place="right-1.5 top-1.5" />
    </article>
  );
}

/** 목록 줄 · 상세 안에서 쓰는 소재 버튼(그림 없이 카피 · 사용 기록만) */
export function MaterialPlain({ it }: { it: HubItem }) {
  return <MaterialText it={it} />;
}
