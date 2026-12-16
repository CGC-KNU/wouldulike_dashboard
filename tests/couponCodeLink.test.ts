import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE_LINK_SOURCES, canLinkCode, couponCodeLink, couponCodeQrFileName } from "../src/lib/coupons/codeLink";

test("쿠폰 코드 링크는 브릿지 + type=code + 코드(대문자) + 출처", () => {
  assert.equal(
    couponCodeLink("ig1216a", "code_link"),
    "https://cgc-knu.github.io/wouldulike_deeplink/?type=code&id=IG1216A&src=code_link",
  );
  assert.equal(
    couponCodeLink(" KNUWINTER ", "code_qr"),
    "https://cgc-knu.github.io/wouldulike_deeplink/?type=code&id=KNUWINTER&src=code_qr",
  );
});

test("영문·숫자가 아닌 코드는 링크로 만들지 않는다 (주소가 깨지지 않게)", () => {
  assert.equal(canLinkCode("KNU_FINAL"), false);
  assert.equal(canLinkCode("A/../B"), false);
  assert.equal(canLinkCode(""), false);
  assert.equal(canLinkCode(null), false);
  assert.equal(canLinkCode("KNUFINAL"), true);
  assert.throws(() => couponCodeLink("A&src=qr", "code_link"));
});

test("출처는 브릿지 src 규칙(소문자·숫자·_- 20자)에 맞고 매장 QR 값과 겹치지 않는다", () => {
  for (const s of CODE_LINK_SOURCES) {
    assert.match(s.key, /^[a-z0-9_-]{1,20}$/);
    assert.ok(!["qr", "sticker", "poster", "tent", "share"].includes(s.key), s.key);
  }
});

test("발급 방식은 링크·QR 두 가지 (코드 직접 입력은 Aether 밖, 앱에서)", () => {
  assert.deepEqual(CODE_LINK_SOURCES.map((s) => s.key), ["code_link", "code_qr"]);
});

test("QR 파일 이름에 코드와 출처가 들어간다", () => {
  assert.equal(couponCodeQrFileName("ig1216a", "code_link"), "쿠폰코드_IG1216A_링크.png");
  assert.equal(couponCodeQrFileName("IG1216A", "code_qr"), "쿠폰코드_IG1216A_QR.png");
});
