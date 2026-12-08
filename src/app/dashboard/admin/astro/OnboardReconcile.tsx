"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Notice } from "@/app/dashboard/admin/_shared/ui";

/**
 * 온보딩 결과 → 매장 반영 배너.
 *
 * 왜 자동이 아니고 버튼인가: 값을 **덮어쓰지 않는다**는 원칙 때문이다 (lib/onboard/reconcile.ts).
 * 비어 있는 칸만 채우고, 이미 다른 값이 있으면 다르다고만 말한다. 그 판단은 사람이 한다.
 * 그래서 먼저 무엇이 바뀔지 보여 주고(GET), 누르면 그때 쓴다(POST).
 *
 * 1208: 승인할 것(빈 칸·제휴·플랜·후보 단계)이 있는 매장과 **값이 다른 칸만 남은 매장**을 나눈다.
 * 전에는 둘을 같이 세어 "2곳이 기다립니다" → 일괄 승인 "1곳 승인" → 하나가 영원히 남았다.
 * 값이 다른 칸은 칸마다 「파트너 입력값으로 바꾸기」 또는 「지금 값 유지」로 닫는다.
 *
 * 데이터는 계약 탭(ContractBoard)이 한 번 읽어 내려 준다 — 행의 [승인] 버튼과 배너가 같은 것을 본다.
 * 반영할 게 없으면 아무것도 그리지 않는다 — 늘 떠 있는 배너는 아무도 안 본다.
 */

export interface Conflict { field: string; label: string; ours: string; theirs: string }
export interface ReconcileItem {
  rid: number; name: string; summary: string; actionable: boolean;
  fill: Record<string, string | number>;
  conflicts: Conflict[];
}
export interface ReconcileResult {
  applied?: { rid: number; name: string; summary: string }[];
  failed?: { rid: number; name: string; detail: string }[];
  skipped?: { rid: number; name: string; detail: string }[];
  detail?: string;
}

/** 반영 대기 목록 — 배너와 그 화면의 행 버튼이 같이 쓴다(한 번 읽기) */
export function useReconcileItems(): { items: ReconcileItem[] | null; reload: () => void } {
  const [items, setItems] = useState<ReconcileItem[] | null>(null);
  const reload = useCallback(() => {
    fetch("/api/onboard/reconcile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items?: ReconcileItem[] } | null) => setItems(j?.items ?? []))
      .catch(() => setItems([]));
  }, []);
  useEffect(reload, [reload]);
  return { items, reload };
}

/** 승인 결과 한 줄 — 빠진 매장이 있으면 반드시 이름과 이유를 말한다 */
export function resultText(j: ReconcileResult): string {
  const ok = j.applied?.length ?? 0;
  const parts = [ok ? `${ok}곳 승인했습니다.` : "승인한 매장이 없습니다."];
  if (j.failed?.length) parts.push(`실패 ${j.failed.length}곳 — ${j.failed.map((f) => `${f.name}(${f.detail})`).join(", ")}`);
  if (j.skipped?.length) parts.push(`승인하지 않음 ${j.skipped.length}곳 — ${j.skipped.map((f) => `${f.name}(${f.detail})`).join(", ")}`);
  return parts.join(" ");
}

/**
 * 값이 다른 칸 하나 — 온보딩 값 vs 지금 값, 그리고 두 버튼.
 * 바꾸기는 운영 행 PATCH(수정자 남김), 유지는 활동기록에 남겨 다시 묻지 않는다(같은 온보딩 값일 때만).
 */
export function ConflictLine({ rid, c, actor, onChanged }: { rid: number; c: Conflict; actor: string; onChanged: (msg: { ok: boolean; text: string }) => void }) {
  const [busy, setBusy] = useState<"take" | "keep" | null>(null);
  async function take() {
    setBusy("take");
    try {
      const v = c.field === "monthly_fee" ? Number(c.ours) : c.ours;
      const res = await fetch(`/api/astro/stores/${rid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [c.field]: v, updated_by: `${actor} · 온보딩 값 채택` }) });
      onChanged(res.ok ? { ok: true, text: `${c.label}을(를) 파트너 입력값으로 바꿨습니다.` } : { ok: false, text: `${c.label}을(를) 바꾸지 못했습니다 (${res.status}).` });
    } catch { onChanged({ ok: false, text: "서버에 연결하지 못했습니다." }); }
    finally { setBusy(null); }
  }
  async function keep() {
    setBusy("keep");
    try {
      const res = await fetch("/api/onboard/reconcile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "keep", rid, ...c }) });
      const j = (await res.json().catch(() => ({}))) as { detail?: string };
      onChanged(res.ok ? { ok: true, text: `${c.label}은(는) 지금 값을 유지합니다.` } : { ok: false, text: j.detail ?? `기록하지 못했습니다 (${res.status}).` });
    } catch { onChanged({ ok: false, text: "서버에 연결하지 못했습니다." }); }
    finally { setBusy(null); }
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1 text-[12px]">
      <span className="min-w-0 text-gray-700">
        <b className="text-gray-900">{c.label}</b> <span className="text-gray-500">온보딩</span> <b className="text-amber-800 break-all">{c.ours}</b>
        <span className="text-gray-400"> · </span><span className="text-gray-500">지금</span> <b className="text-gray-900 break-all">{c.theirs}</b>
      </span>
      <span className="flex shrink-0 gap-1.5">
        <Button size="sm" disabled={busy !== null} onClick={take}>{busy === "take" ? "바꾸는 중…" : "파트너 입력값으로 바꾸기"}</Button>
        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={keep}>{busy === "keep" ? "기록 중…" : "지금 값 유지"}</Button>
      </span>
    </li>
  );
}

export default function OnboardReconcile({ items, actor, onChanged }: { items: ReconcileItem[] | null; actor: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState(false);

  const pending = (items ?? []).filter((i) => i.actionable);
  const review = (items ?? []).filter((i) => !i.actionable && i.conflicts.length > 0);
  const changed = (m: { ok: boolean; text: string }) => { setMsg(m); onChanged(); };

  const apply = async () => {
    setBusy(true); setMsg(null);
    try {
      // 배너가 센 매장만 보낸다 — 센 수와 승인한 수가 같아야 한다
      const r = await fetch("/api/onboard/reconcile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rids: pending.map((i) => i.rid) }) });
      const j = (await r.json().catch(() => ({}))) as ReconcileResult;
      setMsg(r.ok ? { ok: !(j.failed?.length || j.skipped?.length), text: resultText(j) } : { ok: false, text: j.detail ?? `승인하지 못했습니다 (${r.status}).` });
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  };

  const msgLine = msg && <p className={`text-[12px] mt-2 ${msg.ok ? "text-navy" : "text-red-600"}`} role="status">{msg.text}</p>;
  if (!pending.length && !review.length) return msg ? <div className="mb-3"><Notice tone={msg.ok ? "blue" : "amber"} title="온보딩 반영">{msg.text}</Notice></div> : null;

  const conflicts = pending.reduce((n, i) => n + i.conflicts.length, 0);
  return (
    <>
      {pending.length > 0 && (
        <div className="mb-3 rounded-xl border border-navy/20 bg-navy/[0.03] p-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-[13px] font-semibold text-gray-900">온보딩을 마친 매장 {pending.length}곳이 승인을 기다립니다</p>
              <p className="text-[12px] text-gray-600 mt-0.5">
                파트너가 등록한 값(대표자·사업자번호·개시일·청구 시작 월·플랜)을 매장에 채웁니다.
                <b> 이미 적혀 있는 값은 건드리지 않습니다.</b>
                {conflicts > 0 && <> 값이 다른 칸 {conflicts}개는 그대로 두고, [무엇이 바뀌나]에서 칸마다 고릅니다.</>}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setOpen((v) => !v)}>{open ? "접기" : "무엇이 바뀌나"}</Button>
              <Button size="sm" variant="primary" disabled={busy} onClick={apply}>{busy ? "승인 중…" : "일괄 승인"}</Button>
            </div>
          </div>

          {open && (
            <div className="mt-3 space-y-2">
              {pending.map((i) => (
                <div key={i.rid} className="rounded-lg border border-black/[0.08] bg-black/[0.03] px-3 py-2">
                  <p className="text-[12.5px] font-semibold text-gray-900">{i.name} <span className="text-gray-400 font-normal">({i.rid})</span></p>
                  <p className="text-[12px] text-gray-600 mt-0.5">{i.summary}</p>
                  {i.conflicts.length > 0 && (
                    <ul className="mt-1.5 divide-y divide-gray-100">
                      {i.conflicts.map((c) => <ConflictLine key={c.field} rid={i.rid} c={c} actor={actor} onChanged={changed} />)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
          {msgLine}
        </div>
      )}

      {review.length > 0 && (
        <div className="mb-3 rounded-xl border border-amber-300 bg-white p-3">
          <p className="text-[13px] font-semibold text-amber-700">값이 달라 확인이 필요한 매장 {review.length}곳</p>
          <p className="text-[12px] text-gray-600 mt-0.5">승인할 빈 칸은 없고, 이미 적힌 값과 파트너 입력값이 다른 칸만 남았습니다. 칸마다 골라 주세요.</p>
          <div className="mt-2 space-y-2">
            {review.map((i) => (
              <div key={i.rid} className="rounded-lg border border-black/[0.08] bg-black/[0.03] px-3 py-2">
                <p className="text-[12.5px] font-semibold text-gray-900">{i.name} <span className="text-gray-400 font-normal">({i.rid})</span></p>
                <ul className="mt-1 divide-y divide-gray-100">
                  {i.conflicts.map((c) => <ConflictLine key={c.field} rid={i.rid} c={c} actor={actor} onChanged={changed} />)}
                </ul>
              </div>
            ))}
          </div>
          {!pending.length && msgLine}
        </div>
      )}
    </>
  );
}
