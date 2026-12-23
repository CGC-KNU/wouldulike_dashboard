/**
 * 쿠폰 코드 링크·QR (Aether › 쿠폰 코드 발급, 1216).
 *
 * 쿠폰 받는 길은 세 가지다(1216 결정): 코드 직접 입력(기존) · QR 바로 발급 · 링크 바로 발급.
 * 링크를 누르거나 QR 을 찍으면 앱이 로그인 뒤 그 코드로 바로 받는다. 받는 일은 손으로 코드를 넣을 때와 같은
 * 서버 API 라 서버는 바뀌지 않는다.
 *
 * 주소 형식은 브릿지(wouldulike_deeplink `?type=code`)와 앱(`wouldulike://code/<코드>`)이 정한다.
 * 앱이 없으면 브릿지가 코드를 크게 보여 주고 스토어로 보낸다.
 */

import { QR_BRIDGE_BASE } from "@/lib/restaurantQr";

/**
 * 어디에 거는지. 앱이 GA4 deep_link_open.link_source 로 남긴다(받기·사용 수는 코드별로 서버에 따로 남는다).
 * 매장 QR 값(qr·sticker·poster·tent)은 쓰지 않는다 — 섞이면 매장 QR 효과를 못 가른다.
 */
export const CODE_LINK_SOURCES = [
  { key: "code_link", label: "링크", hint: "인스타 스토리·카톡·DM 에 거는 주소", file: "링크" },
  { key: "code_qr", label: "QR", hint: "포스터·전단에 인쇄하는 그림", file: "QR" },
] as const;
export type CodeLinkSource = (typeof CODE_LINK_SOURCES)[number]["key"];

/** 앱 쿠폰 코드와 같은 규칙(영문·숫자). 브릿지는 40자까지 받는다. */
const CODE_RE = /^[A-Z0-9]{1,40}$/;

/** 링크로 만들 수 있는 코드인지. 개발 명령으로 만든 옛 코드에는 다른 글자가 섞였을 수 있다. */
export function canLinkCode(code: string | null | undefined): boolean {
  return CODE_RE.test((code || "").trim().toUpperCase());
}

export function couponCodeLink(code: string, src: CodeLinkSource): string {
  const c = (code || "").trim().toUpperCase();
  if (!canLinkCode(c)) throw new Error("쿠폰 코드는 영문·숫자만 링크로 만들 수 있어요.");
  return `${QR_BRIDGE_BASE}?type=code&id=${c}&src=${src}`;
}

/** 내려받는 QR 이미지 이름. */
export function couponCodeQrFileName(code: string, src: CodeLinkSource): string {
  const label = CODE_LINK_SOURCES.find((s) => s.key === src)?.file ?? src;
  return `쿠폰코드_${code.trim().toUpperCase()}_${label}.png`;
}
