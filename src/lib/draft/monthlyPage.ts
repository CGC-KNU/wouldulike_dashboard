import { downloadBar } from "./reportDownload";
import { insertAfterBody } from "./reportTemplate";
import { storePngPages, type Json } from "./storeMonthly";
import { fillStoreMonthlyTemplate, STORE_MONTHLY_BODY_TAG } from "./storeMonthlyTemplate";
import type { MonthlyStoreReport } from "./types";

/**
 * **저장된** 가게 월간 보고서 한 장(HTML) — 점주 화면이 여는 `/r/<열쇠>` 와 담당자 미리보기 `/r/preview-<id>` 가 같이 쓴다.
 *
 * `/r/store/<rid>` 는 지금 숫자를 그때그때 다시 세서 그리는 담당자용이고, 여기는 **초안을 만들 때 굳힌 양식 JSON** 을 그린다 —
 * 사장님이 나중에 다시 열어도 승인한 그 숫자가 나온다.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const isMonthlyReport = (r: { kind?: string } | null | undefined): boolean => r?.kind === "monthly";

/** 받는 파일 이름(확장자 없음) — `/r/store/<rid>` 와 같은 꼴 */
export function monthlyFilename(r: MonthlyStoreReport): string {
  return `우주라이크_${r.snapshot.store.name}_${r.snapshot.period}`.replace(/[\\/:*?"<>|\s]+/g, "_");
}

function headTags(r: MonthlyStoreReport, site: string): string {
  const photos = ((r.snapshot.data as Json).photos ?? []) as unknown[];
  const first = photos.find((p): p is string => typeof p === "string" && p.startsWith("https://"));
  const img = first ?? new URL("/brand/appicon.png", site).toString();
  return [
    `<meta name="robots" content="noindex,nofollow">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:title" content="${esc(r.title)}">`,
    `<meta property="og:description" content="${esc(r.summary)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta name="description" content="${esc(r.summary)}">`,
  ].join("\n");
}

/** 열람 1회 — 게시물 리포트(reportTemplate.ts)와 같은 비콘. 같은 브라우저 세션에서 한 번, 크롤러는 JS 를 안 돌려 빠진다. */
function beacon(token: string): string {
  return `<script>try{var k="r-viewed-${token}";if(!sessionStorage.getItem(k)){sessionStorage.setItem(k,"1");fetch("/api/r/${token}/view",{method:"POST",keepalive:true}).catch(function(){})}}catch(e){}</script>`;
}

export function monthlyPageHtml(
  r: MonthlyStoreReport,
  opts: { site: string; preview: boolean; beaconToken?: string }
): string {
  let html = fillStoreMonthlyTemplate(r.snapshot.data as Json);
  html = html.replace("</head>", `${headTags(r, opts.site)}\n</head>`);
  if (opts.preview) {
    const sent = r.status === "SENT" || r.status === "LINKED";
    const warn = r.snapshot.warnings?.length ? ` · 주의: ${r.snapshot.warnings.join(" ")}` : "";
    html = insertAfterBody(
      html,
      downloadBar({
        filename: monthlyFilename(r),
        canDownload: true, // 숫자만 담긴 양식이라 금지 표현 검사가 없다 — 승인 전에도 PNG 로 확인할 수 있다
        statusLabel: `${r.snapshot.store.name} · ${r.snapshot.period} · ${sent ? "보냄" : r.status === "REVOKED" ? "되돌림" : "승인 전"}${warn}`,
        pages: storePngPages(r.snapshot.data as Json),
      }),
      STORE_MONTHLY_BODY_TAG
    );
  } else if (opts.beaconToken && /^[0-9a-f]{40}$/.test(opts.beaconToken)) {
    html = html.replace("</body>", `${beacon(opts.beaconToken)}\n</body>`);
  }
  return html;
}
