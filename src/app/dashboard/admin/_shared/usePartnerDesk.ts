"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildBlockers } from "@/lib/draft/blockers";
import type { Lead, StoreMetric, StoreRow, TaxInvoice } from "@/lib/draft/types";
import { fetchJson } from "./fetchJson";
import { periodLocal, todayLocal } from "./ui";

/**
 * 파트너 매장의 막힌 일 — 홈(내 차례)과 영업 홈(묶음 처리 · 매장 표)이 같이 쓴다(1228 에 Launcher 에서 떼어 냄).
 * 계산은 영업 홈 「지금 막힌 것」과 같은 buildBlockers. fetchJson 이라 같은 주소는 한 번만 나간다.
 */
export function usePartnerDesk() {
  const [got, setGot] = useState<{ stores: StoreRow[] | null; leads: Lead[] | null; invoices: TaxInvoice[] | null; period: string; ok: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const fresh = tick > 0, period = periodLocal();
    Promise.all([fetchJson<{ stores: StoreRow[]; draft?: boolean; restaurants_source?: string }>("/api/astro/stores", { fresh }), fetchJson<{ leads: Lead[] }>("/api/astro/leads"), fetchJson<{ invoices: TaxInvoice[]; draft?: boolean }>(`/api/astro/invoices?period=${period}`, { fresh })])
      // 못 읽은 것은 null 로 둔다. 다시 읽다 실패하면 먼저 읽어 둔 것을 지우지 않는다
      .then(([s, l, i]) => {
        if (!alive) return;
        // 매장 원본을 못 읽으면 서버가 200 에 빈 목록을 준다 — 0곳이 아니라 못 읽은 것이다
        const rows = s && s.restaurants_source !== "unavailable" ? s.stores : null;
        // 할 일은 **이번에 다 읽었을 때만** 센다 — 옛 목록이나 임시 저장소 값으로 세면 이미 끝낸 매장을 다시 누르게 된다
        const ok = Boolean(rows && i) && (s!.restaurants_source === "preview-snapshot" || (s!.restaurants_source === "backend" && !s!.draft && !i!.draft));
        setGot((old) => ({ stores: rows ?? old?.stores ?? null, leads: l?.leads ?? old?.leads ?? null, invoices: i?.invoices ?? old?.invoices ?? null, period, ok }));
      });
    return () => { alive = false; };
  }, [tick]);
  /** 매장이나 청구를 못 읽으면 null — 청구를 모른 채 세면 유료 매장이 전부 「청구 안 됨」으로 뜨고, 그걸 한 번에 누를 수 있다 */
  const blockers = useMemo(() => (got?.ok && got.stores && got.invoices ? buildBlockers(got.stores, got.leads ?? [], got.invoices, got.period, todayLocal()) : null), [got]);
  /** 매장별 이번 달 쿠폰 · 스탬프 — Probe 매장 지표와 같은 응답. undefined = 읽는 중, null = 못 읽음 */
  const [metrics, setMetrics] = useState<StoreMetric[] | null | undefined>(undefined);
  useEffect(() => { fetchJson<{ stores: StoreMetric[]; stores_unreadable?: boolean }>("/api/probe/overview").then((d) => setMetrics(d && !d.stores_unreadable ? d.stores : null)); }, []);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { stores: got ? got.stores : undefined, invoices: got ? got.invoices : undefined, period: got?.period ?? null, failed: got !== null && !blockers, blockers, metrics, reload };
}
