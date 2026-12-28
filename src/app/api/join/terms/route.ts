import { NextResponse } from "next/server";
import { CHECKS, TERMS_VERSION, articles, boostFee, scheduleFrom, startsOnAfter, termsHash, todaySeoul } from "@/lib/onboard/contract";

/** 신청 화면이 보여 줄 약관 · 중요 내용 · 캠퍼스별 금액. 온보딩과 같은 약관(contract.ts)을 그대로 쓴다. */
export async function GET() {
  // 유료 플랜은 방학에 개시하지 않아 무료와 개시일이 다르다 — 화면이 고른 플랜에 맞는 쪽을 보여 준다
  const view = (plan: "FREE" | "BOOST") => {
    const starts_on = startsOnAfter(todaySeoul(), plan), schedule = scheduleFrom(starts_on);
    return { starts_on, schedule, checks: CHECKS.map((c) => ({ id: c.id, article: c.article, text: c.text(schedule) })) };
  };
  // 상권은 가격만 정한다 — 경북대 외에는 모두 같은 금액(contract.ts boostFee). 「기타」가 세 상권 밖 학교 몫이다.
  const fees = Object.fromEntries(["경북대", "영남대", "계명대", "기타"].map((c) => [c, { FREE: 0, BOOST: boostFee(c), PREMIUM: 80000 }]));
  return NextResponse.json({
    version: TERMS_VERSION, hash: termsHash(), ...view("FREE"), paid: view("BOOST"), fees,
    articles: articles(),
  });
}
