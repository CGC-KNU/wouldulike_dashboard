/**
 * 쿠폰 코드 링크·QR (Aether › 쿠폰 코드 발급, 1216).
 *
 * 인스타 스토리 링크나 QR 로 쿠폰 코드를 나눠 준다. 누르거나 찍으면 앱이 코드가 채워진 「코드 입력」 창을 열고,
 * 사용자는 「쿠폰 받기」만 누른다. 받는 일은 손으로 코드를 넣을 때와 같은 서버 API 라 서버는 바뀌지 않는다.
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
  { key: "ig_story", label: "인스타 스토리", file: "스토리" },
  { key: "code_qr", label: "QR (포스터·전단)", file: "QR" },
  { key: "code_link", label: "그 밖의 링크 (카톡·DM)", file: "링크" },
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
