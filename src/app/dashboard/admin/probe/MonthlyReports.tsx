"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconCheck, IconExternalLink, IconRefresh, IconTrash } from "@tabler/icons-react";
import { campusOfMetric, previousPeriod } from "@/lib/draft/storeMetrics";
import { monthlyReportId, monthlyRowState } from "@/lib/draft/storeMonthlyRecord";
import type { ReportStatus, StoreMetric } from "@/lib/draft/types";
import { Button, Card, Chip, Empty, Select, Skeleton, Table, Td, Th, agoLabel } from "../_shared/ui";
import { PlanTag } from "./kit";
import { fetchJson } from "../_shared/fetchJson";

/**
 * Probe · 매장 리포트 · 매장 월간 보고서 탭 (1022 목업 → 1129 저장·승인).
 *
 * 사장님께 보내는 지난달 앱 기록을 매장마다 **초안으로 굳히고 승인**하는 곳이다.
 * 승인하면(보냄) 그 순간 사장님 앱(파트너 모드)·웹 점주 리포트의 「받은 리포트」에 보인다 — 게시물 리포트와 같은 저장소·같은 길.
 * 매달 2일 이후 GA4 가 말일까지 들어오면 자동이 초안을 만들고 #ops-partner 에 알린다(probe-monthly-report.yml).
 * 카톡으로 PNG 를 보내는 일은 그대로다 — 미리보기 위 띠에서 받는다.
 *
 * 이 탭에는 숫자(쿠폰 · 스탬프)를 두지 않는다 — 사장님께 내보내는 자리에 22곳 숫자가 나란히 있으면
 * 캡처 한 장이 동종 매장 비교 자료가 된다(두 계약 모두 금지). 숫자는 보고서 본문과 매장 지표에서 본다.
 */

interface Row {
  id: string;
  restaurant_id: number;
  status: ReportStatus;
  created_by: string;
  created_at: string;
  approved_by: string | null;
  sent_at: string | null;
  views?: { count: number };
}

/** 최근 여섯 달(지난달부터) — 늦게 만든 달도 고를 수 있게 */
function recentPeriods(): string[] {
  const out: string[] = [];
  let p = previousPeriod();
  for (let i = 0; i < 6; i++) {
    out.push(p);
    const y = Number(p.slice(0, 4)), m = Number(p.slice(5, 7));
    p = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  }
  return out;
}

export default function MonthlyReports() {
  const [stores, setStores] = useState<StoreMetric[] | null>(null);
  /** 목록을 못 읽었는가 — 「매장 없음」과 가른다(1116 점검 A3) */
  const [failed, setFailed] = useState(false);
  const periods = useMemo(recentPeriods, []);
  const [month, setMonth] = useState(periods[0]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [rowsFailed, setRowsFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "red" | "green" | "gray"; text: string } | null>(null);

  useEffect(() => {
    fetchJson<{ stores?: StoreMetric[]; stores_unreadable?: boolean }>("/api/probe/overview").then((d) => {
      setFailed(!d || Boolean(d.stores_unreadable));
      setStores(d?.stores ?? []);
    });
  }, []);

  // 상태는 누를 때마다 바뀐다 — 30초 캐시(fetchJson)를 쓰지 않는다
  const loadRows = useCallback(async () => {
    setRowsFailed(false);
    try {
      const res = await fetch(`/api/probe/monthly-reports?period=${month}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      setRows(((await res.json()) as { reports: Row[] }).reports);
    } catch {
      setRows([]);
      setRowsFailed(true);
    }
  }, [month]);
  useEffect(() => { setRows(null); void loadRows(); }, [loadRows]);

  const monthNo = Number(month.slice(5, 7));
  const list = useMemo(() => (stores ?? []).filter((s) => s.is_affiliate && !s.hidden_from_app).sort((a, b) => campusOfMetric(a).localeCompare(campusOfMetric(b), "ko") || a.name.localeCompare(b.name, "ko")), [stores]);
  const byId = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);
  const sentCount = (rows ?? []).filter((r) => monthlyRowState(r) === "sent").length;
  const draftCount = (rows ?? []).filter((r) => monthlyRowState(r) === "draft").length;

  async function call(url: string, body: object | null, method = "POST") {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === null ? undefined : JSON.stringify(body) });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: data as Record<string, unknown> };
  }

  /** 앱에 보이는 매장 전부 — 15곳씩 이어서. 이미 있는 것·그 달 기록 없는 매장은 건너뛴다 */
  async function makeAll() {
    if (!window.confirm(`${monthNo}월 가게 월간 보고서 초안을 아직 없는 매장마다 만듭니다.\n지금 숫자로 굳히고, 승인하기 전에는 사장님께 보이지 않습니다.`)) return;
    setBusy("all"); setMsg(null);
    let after: number | undefined, made = 0, empty = 0, fails = 0;
    try {
      for (let i = 0; i < 20; i++) {
        const r = await call("/api/probe/monthly-reports", { period: month, after });
        if (!r.ok && r.status !== 207) { setMsg({ tone: "red", text: String(r.data.detail ?? "초안을 만들지 못했습니다.") }); break; }
        made += (r.data.created as unknown[]).length; empty += (r.data.empty as unknown[]).length; fails += (r.data.failed as unknown[]).length;
        after = (r.data.next_after as number | null) ?? undefined;
        if (after === undefined) {
          setMsg({ tone: fails ? "red" : "green", text: `초안 ${made}곳을 만들었습니다${empty ? ` · 그 달 앱 기록이 없는 ${empty}곳은 건너뜀` : ""}${fails ? ` · 실패 ${fails}곳(다시 눌러 주세요)` : ""}` });
          break;
        }
      }
    } finally { setBusy(null); void loadRows(); }
  }

  async function makeOne(rid: number, redo: boolean) {
    setBusy(`make-${rid}`); setMsg(null);
    try {
      const r = await call("/api/probe/monthly-reports", { period: month, rids: [rid], redo });
      const created = (r.data.created as unknown[] | undefined)?.length ?? 0;
      const empty = (r.data.empty as unknown[] | undefined)?.length ?? 0;
      const fail = (r.data.failed as { detail: string }[] | undefined)?.[0]?.detail;
      setMsg(created ? { tone: "green", text: "초안을 만들었습니다. 미리보기로 확인한 뒤 승인해 주세요." }
        : empty ? { tone: "gray", text: "그 달 앱 기록(가게 화면 열람·쿠폰·스탬프)이 없어 만들지 않았습니다." }
        : { tone: "red", text: fail ?? String(r.data.detail ?? "초안을 만들지 못했습니다.") });
    } finally { setBusy(null); void loadRows(); }
  }

  async function act(id: string, action: "finalize" | "revoke" | "discard", name: string) {
    let reason: string | undefined;
    if (action === "finalize" && !window.confirm(`${name} ${monthNo}월 보고서를 승인합니다.\n승인하면 바로 사장님 앱(파트너 모드)·웹 점주 리포트에 보입니다.`)) return;
    if (action === "discard" && !window.confirm(`${name} 초안을 지웁니다. 다시 만들면 그때 숫자로 굳습니다.`)) return;
    if (action === "revoke") {
      const why = window.prompt(`${name} ${monthNo}월 보고서를 되돌립니다.\n사장님 화면에서 사라지고, 다시 만들 수 있습니다. 이미 카톡으로 보낸 파일은 거두지 못합니다.\n\n되돌리는 사유를 적어 주세요.`);
      if (why === null) return;
      if (why.trim().length < 2) { setMsg({ tone: "red", text: "되돌리는 사유를 적어 주세요." }); return; }
      reason = why.trim();
    }
    setBusy(id); setMsg(null);
    try {
      const url = `/api/probe/monthly-reports/${encodeURIComponent(id)}`;
      const r = action === "discard" ? await call(url, null, "DELETE") : await call(url, { action, reason });
      if (!r.ok) {
        const problems = (r.data.problems as string[] | undefined) ?? [];
        setMsg({ tone: "red", text: `${String(r.data.detail ?? "처리하지 못했습니다.")}${problems.length ? ` — ${problems.join(" · ")}` : ""}` });
      } else {
        setMsg({ tone: "green", text: action === "finalize" ? `${name} — 승인했습니다. 사장님 앱·웹에 보입니다.` : action === "revoke" ? `${name} — 되돌렸습니다.` : `${name} — 초안을 지웠습니다.` });
      }
    } finally { setBusy(null); void loadRows(); }
  }

  function statusCell(r: Row | undefined) {
    const state = monthlyRowState(r);
    if (state === "none") return r?.status === "REVOKED" ? <Chip tone="gray">되돌림</Chip> : <Chip tone="gray">초안 없음</Chip>;
    if (state === "draft") return <span className="inline-flex items-center gap-1.5"><Chip tone="amber" dot>승인 대기</Chip><span className="text-[11.5px] text-gray-500">{r!.created_by} · {agoLabel(r!.created_at)}</span></span>;
    return <span className="inline-flex items-center gap-1.5"><Chip tone="green">보냄</Chip><span className="text-[11.5px] text-gray-500">{r!.approved_by ?? ""}{r!.views ? ` · 열람 ${r!.views.count}` : ""}</span></span>;
  }

  return (
    <>
      <Card flush title={`${monthNo}월 매장 월간 보고서`}
        description={`사장님께 보내는 그 달 앱 기록입니다. 승인하면 사장님 앱(파트너 모드)·웹에 보입니다. 앱에서 숨긴 매장은 뺐습니다${stores && !failed ? ` · ${list.length}곳` : ""}${rows ? ` · 보냄 ${sentCount} · 승인 대기 ${draftCount}` : ""}`}
        actions={
          <span className="inline-flex items-center gap-2">
            <Select aria-label="보고 달" value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto">
              {periods.map((p) => <option key={p} value={p}>{`${p.slice(0, 4)}년 ${Number(p.slice(5, 7))}월`}</option>)}
            </Select>
            <Button size="sm" variant="primary" icon={<IconRefresh />} onClick={makeAll} disabled={busy !== null || !rows}>{busy === "all" ? "만드는 중…" : "초안 모두 만들기"}</Button>
            <a href="/r/partners" target="_blank" rel="noreferrer" title="모든 제휴 매장에 같은 내용으로 보내는 앱 전체 보고서"><Button size="sm" icon={<IconExternalLink />}>가게 공통 보고서</Button></a>
          </span>
        }>
        {msg && <p className={`px-4 py-2 text-[12.5px] ${msg.tone === "red" ? "text-red-700 bg-red-50" : msg.tone === "green" ? "text-emerald-800 bg-emerald-50" : "text-gray-700 bg-black/[0.03]"}`}>{msg.text}</p>}
        {rowsFailed && <p className="px-4 py-2 text-[12.5px] text-red-700 bg-red-50">보고서 상태를 읽지 못했습니다 — 「초안 없음」이 아니라 모르는 것입니다. 새로고침해 주세요.</p>}
        {!stores || !rows ? <Skeleton rows={6} cols={4} /> : failed ? <Empty title="매장 목록을 읽지 못했습니다" detail="매장이 없다는 뜻이 아닙니다. 새로고침해 주세요." /> : list.length === 0 ? <Empty title="보고서를 낼 매장이 없습니다" detail="앱에 보이는 제휴 매장이 없습니다." /> : (
          <Table minWidth="52rem">
            <thead><tr><Th>매장</Th><Th width="6rem">캠퍼스</Th><Th width="13rem">상태</Th><Th width="19rem" align="right">보고서</Th></tr></thead>
            <tbody>
              {list.map((s) => {
                const id = monthlyReportId(s.restaurant_id, month);
                const r = byId.get(id);
                const state = monthlyRowState(r);
                const working = busy === id || busy === `make-${s.restaurant_id}`;
                return (
                  <tr key={s.restaurant_id}>
                    <Td><span className="inline-flex items-center gap-1.5"><span className="font-semibold text-gray-900">{s.name}</span><PlanTag tier={s.tier} /></span></Td>
                    <Td className="text-[12px] text-gray-600">{campusOfMetric(s)}</Td>
                    <Td>{statusCell(r)}</Td>
                    <Td align="right">
                      <span className="inline-flex items-center gap-1.5 justify-end">
                        {state === "none" ? (
                          <>
                            <a href={`/r/store/${s.restaurant_id}?month=${month}`} target="_blank" rel="noreferrer" title="지금 숫자로 그린 미리보기 — 저장되지 않습니다"><Button size="sm" variant="ghost" icon={<IconExternalLink />}>미리보기</Button></a>
                            <Button size="sm" onClick={() => makeOne(s.restaurant_id, r?.status === "REVOKED")} disabled={busy !== null}>{working ? "만드는 중…" : r?.status === "REVOKED" ? "다시 만들기" : "초안 만들기"}</Button>
                          </>
                        ) : (
                          <a href={`/r/preview-${id}`} target="_blank" rel="noreferrer" title="굳힌 숫자로 그린 보고서 — 위 띠에서 PNG · HTML"><Button size="sm" variant="ghost" icon={<IconExternalLink />}>{state === "draft" ? "미리보기" : "보기"}</Button></a>
                        )}
                        {state === "draft" && (
                          <>
                            <Button size="sm" variant="ghost" icon={<IconTrash />} aria-label="초안 지우기" title="초안을 지우고 다시 만들 수 있게 합니다" onClick={() => act(id, "discard", s.name)} disabled={busy !== null} />
                            <Button size="sm" variant="primary" icon={<IconCheck />} onClick={() => act(id, "finalize", s.name)} disabled={busy !== null}>{working ? "승인 중…" : "승인"}</Button>
                          </>
                        )}
                        {state === "sent" && <Button size="sm" variant="ghost" onClick={() => act(id, "revoke", s.name)} disabled={busy !== null}>되돌리기</Button>}
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="text-[12px] text-gray-600 mt-3 leading-relaxed">
        매장마다 숫자를 나란히 두지 않습니다 — 이 화면을 캡처하면 동종 매장 비교 자료가 됩니다(두 계약 모두 금지). 숫자는 보고서 본문과 매장 지표에서 봅니다.
        초안은 만든 때의 숫자로 굳습니다 — 그 뒤에 다시 세면 탈퇴한 학생의 쿠폰·스탬프만큼 줄 수 있습니다.
      </p>
    </>
  );
}
