"use client";

import { useEffect, useMemo, useState } from "react";
import { dropOthers, mergeLast, readLast, writeLast, type LastCells } from "@/lib/lastValue";
import { periodLocal } from "./ui";

/** 아직 못 읽은 칸(undefined · null)을 지난 값으로 채운다. 규칙은 lib/lastValue. 브라우저에서만 그리는 화면(런처)용 */
export function useLast<T extends object>(user: string, name: string, live: T, opts: { monthly?: boolean } = {}) {
  const period = opts.monthly ? periodLocal() : undefined;
  const [cells] = useState<LastCells>(() => {
    try { dropOthers(localStorage, user); return readLast(localStorage, user, name, Date.now(), period); } catch { return {}; }
  });
  const text = JSON.stringify(live);
  useEffect(() => {
    try { writeLast(localStorage, user, name, JSON.parse(text), Date.now(), period); } catch { /* 저장소 없음 */ }
  }, [user, name, text, period]);
  // 내용이 같으면 같은 객체를 돌려준다 — 부르는 쪽 useMemo 가 매번 풀리지 않게
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => mergeLast(live, cells), [text, cells]);
}
