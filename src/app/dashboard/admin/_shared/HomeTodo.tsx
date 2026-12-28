"use client";

import { useEffect, useMemo, useState } from "react";
import { IconArrowBackUp, IconArrowRight, IconChevronDown, IconX } from "@tabler/icons-react";
import { BLOCKER_KIND_LABEL, type Blocker } from "@/lib/draft/blockers";
import { groupTodos, runBulk, undoBulk, type BulkKind, type BulkResult, type DoneItem, type TodoStore } from "@/lib/draft/homeTodo";
import { Button, Input, focusRing, periodLocal, todayLocal } from "./ui";
import { useLast } from "./useLast";

/**
 * 매장 할 일(1224 민열님) — 종류로 묶고, 묶음을 열어 여러 곳을 골라 한 번에 처리하고, 되돌린다.
 * 무엇을 부르고 어떻게 되돌리는지는 lib/draft/homeTodo. 목록은 영업 홈 「지금 막힌 것」과 같은 계산(blockers)이다.
 * 두 곳에 산다(1228): 홈 「내 차례」에는 내가 맡은 매장만(`bare`), 영업 홈에는 전부(담당 없는 것 포함).
 * 지난 값은 **개수만** 보여 준다 — 지난 목록을 보고 처리하면 이미 끝난 매장을 다시 누르게 된다.
 */

const BULK: Record<BulkKind, { title: string; done: string; sub: string; act: string; did: string; urgent?: boolean }> = {
  pay: { title: "입금 확인", done: "입금 확인 끝", sub: "유료 매장, 이번 달 입금", act: "입금 확인", did: "입금 확인했습니다", urgent: true },
  kit: { title: "포스터와 스티커 전달", done: "포스터와 스티커 전달 끝", sub: "최근 계약, 아직 못 받은 곳", act: "전달 완료", did: "전달 완료로 바꿨습니다" },
};
type Key = BulkKind | "other";
type Notice = { text: string; quietFail?: boolean; failed: BulkResult["failed"]; undo?: { kind: BulkKind; items: DoneItem[] } };

export default function HomeTodo({ blockers, period, failed, user, actor, onChanged, onGo, bare = false, owners }: {
  /** null = 아직 읽는 중이거나 못 읽음 */
  blockers: Blocker[] | null;
  /** 목록을 읽은 달 — 달이 바뀐 채로 누르면 지난달 목록으로 이번 달 입금을 찍게 된다 */
  period: string | null; failed: boolean; user: string; actor: string; onChanged: () => void; onGo: (t: string) => void;
  /** 홈 「내 차례」 안 — 제목과 빈 묶음을 그리지 않는다 */
  bare?: boolean;
  /** 매장 → 담당. 있으면 줄마다 담당을 적는다(없는 곳은 「담당 없음」) */
  owners?: Map<number, string>;
}) {
  const [open, setOpen] = useState<Key | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [paidOn, setPaidOn] = useState(todayLocal);
  /** 처리했지만 목록을 다시 읽기 전 — 그동안 목록에서 뺀다. 새 목록이 오면 비운다 */
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<{ label: string; n: number; of: number } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => { setHidden(new Set()); }, [blockers]);

  const groups = useMemo(() => {
    const g = groupTodos(blockers ?? []);
    const left = (k: BulkKind) => g[k].filter((s) => !hidden.has(`${k}:${s.rid}`));
    return { pay: left("pay"), kit: left("kit"), other: g.other };
  }, [blockers, hidden]);
  const count = useLast(user, bare ? "todo-mine" : "todo", { pay: blockers ? groups.pay.length : undefined, kit: blockers ? groups.kit.length : undefined, other: blockers ? groups.other.length : undefined }, { monthly: true });
  const ready = blockers !== null;
  const storeN = new Set([...groups.pay, ...groups.kit].map((s) => s.rid).concat(groups.other.map((b) => Number(b.id.split(":")[1])))).size;
  const total = groups.pay.length + groups.kit.length + groups.other.length;

  const toggle = (k: Key) => { setOpen(open === k ? null : k); setPicked(new Set()); setPaidOn(todayLocal()); };

  async function run(kind: BulkKind, chosen: TodoStore[]) {
    if (busy || !chosen.length || !period) return;
    if (period !== periodLocal()) { setPicked(new Set()); setNotice({ text: "달이 바뀌어 목록을 새로 읽습니다. 다시 골라 주세요.", failed: [] }); onChanged(); return; }
    const label = BULK[kind].act;
    setNotice(null); setBusy({ label, n: 0, of: chosen.length });
    const r = await runBulk(kind, chosen, { period, paidOn, actor, onStep: () => setBusy((b) => b && { ...b, n: b.n + 1 }) });
    setBusy(null);
    setHidden((h) => new Set([...h, ...r.done.map((d) => `${kind}:${d.store.rid}`)]));
    setPicked(new Set(r.failed.map((x) => x.store.rid)));   // 안 된 곳은 골라 둔 채로 남긴다
    setNotice({ text: r.done.length ? `${r.done.length}곳을 ${BULK[kind].did}.` : `${label}을 하지 못했습니다.`, failed: r.failed, quietFail: r.noticeFailed, undo: r.done.length ? { kind, items: r.done } : undefined });
    onChanged();
  }
  async function undo(u: NonNullable<Notice["undo"]>) {
    if (busy) return;
    setNotice(null); setBusy({ label: "되돌리기", n: 0, of: u.items.length });
    const r = await undoBulk(u.kind, u.items, { actor, onStep: () => setBusy((b) => b && { ...b, n: b.n + 1 }) });
    setBusy(null);
    setHidden((h) => { const next = new Set(h); r.done.forEach((d) => next.delete(`${u.kind}:${d.store.rid}`)); return next; });
    // 못 되돌린 곳은 다시 눌러 볼 수 있게 남긴다
    const left = u.items.filter((i) => !r.done.includes(i));
    setNotice({ text: r.done.length ? `${r.done.length}곳을 되돌렸습니다.` : "되돌리지 못했습니다.", failed: r.failed, quietFail: r.noticeFailed, undo: left.length ? { kind: u.kind, items: left } : undefined });
    onChanged();
  }

  const keys = bare ? (["pay", "kit", "other"] as const).filter((k) => ready && groups[k].length > 0) : (["pay", "kit", ...((count.value.other ?? 0) > 0 ? ["other" as const] : [])] as Key[]);
  if (bare && !keys.length && !busy && !notice) return null;
  return (
    <section aria-labelledby={bare ? undefined : "h-todo"} aria-label={bare ? "맡은 매장의 할 일" : undefined} className={bare ? "my-2" : "sat-glass rounded-[16px] p-4 mb-4"}>
      {!bare && <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 id="h-todo" className="text-[15px] font-bold text-gray-900 tracking-[-0.01em]">매장 할 일 묶음
          <span className="ml-2 text-[12px] font-medium text-gray-500">{ready ? (total ? `매장 ${storeN}곳 · ${total}건` : "모두 끝났습니다") : failed ? "읽지 못했습니다. 새로 고쳐 주세요" : count.stale.size ? "지난 값 · 새로 읽는 중" : "읽는 중…"}</span>
        </h2>
      </div>}
      <div className={bare ? "grid gap-2" : `grid gap-3 items-start ${keys.length > 2 ? "lg:grid-cols-3" : ""} sm:grid-cols-2`}>
        {keys.map((k) => {
          const n = count.value[k];
          const meta = k === "other" ? { title: "그 밖의 할 일", done: "그 밖의 할 일 없음", sub: "매장마다 따로 봐야 하는 것", urgent: false } : BULK[k];
          const on = open === k && ready && Boolean(n);
          return (
            <div key={k} className="rounded-[14px] border border-black/[0.08] bg-white overflow-hidden min-w-0">
              <button type="button" onClick={() => toggle(k)} disabled={!ready || !n} aria-expanded={on} aria-controls={`todo-${k}`}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left enabled:hover:bg-navy/[0.03] disabled:cursor-default ${focusRing}`}>
                <span className={`min-w-[30px] text-[24px] font-bold tabular-nums leading-none ${count.stale.has(k) ? "opacity-55" : ""} ${meta.urgent && n ? "text-red-600" : n ? "text-navy" : "text-gray-400"}`}>{n ?? "—"}</span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-gray-900">{n === 0 ? meta.done : meta.title}</span>
                  <span className="block text-[11.5px] text-gray-500">{meta.sub}</span>
                </span>
                {ready && Boolean(n) && <IconChevronDown size={18} aria-hidden="true" className={`ml-auto shrink-0 text-gray-400 transition-transform duration-150 motion-reduce:transition-none ${on ? "rotate-180" : ""}`} />}
              </button>
              {on && (
                <div id={`todo-${k}`} className="border-t border-black/[0.06]">
                  {k === "other"
                    ? <OtherList items={groups.other} owners={owners} onGo={onGo} />
                    : <PickList kind={k} owners={owners} stores={groups[k]} picked={picked} setPicked={setPicked} busy={Boolean(busy)} paidOn={paidOn} setPaidOn={setPaidOn} onRun={(s) => run(k, s)} />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div role="status" aria-live="polite">
        {busy && <p className="mt-3 rounded-[12px] bg-navy/[0.05] px-3.5 py-2.5 text-[12.5px] font-semibold text-navy tabular-nums">{busy.label} 처리 중… {busy.n} / {busy.of}</p>}
        {notice && !busy && (
          <div className="mt-3 rounded-[12px] bg-navy/[0.05] px-3.5 py-2 text-[12.5px] text-gray-800">
            <div className="flex items-center gap-2">
              <p className="font-semibold min-w-0">{notice.text}{notice.failed.length > 0 && <span className="text-red-600"> {notice.failed.length}곳은 하지 못했습니다.</span>}</p>
              <span className="ml-auto flex items-center gap-1 shrink-0">
                {notice.undo && <Button size="sm" icon={<IconArrowBackUp />} onClick={() => undo(notice.undo!)}>되돌리기</Button>}
                <button type="button" aria-label="알림 닫기" onClick={() => setNotice(null)} className={`w-8 h-8 grid place-items-center rounded-lg text-gray-500 hover:bg-black/[0.05] ${focusRing}`}><IconX size={15} aria-hidden="true" /></button>
              </span>
            </div>
            {notice.quietFail && <p className="mt-1 text-[12px] text-gray-600">처리는 됐지만 슬랙 알림을 보내지 못했습니다. #ops-partner 에 직접 알려 주세요.</p>}
            {notice.failed.length > 0 && <ul className="mt-1 space-y-0.5 text-[12px] text-gray-600">{notice.failed.map((x) => <li key={x.store.rid}><b className="font-semibold text-gray-800">{x.store.name}</b> · {x.why}</li>)}</ul>}
          </div>
        )}
      </div>
    </section>
  );
}

function PickList({ kind, owners, stores, picked, setPicked, busy, paidOn, setPaidOn, onRun }: {
  kind: BulkKind; owners?: Map<number, string>; stores: TodoStore[]; picked: Set<number>; setPicked: (s: Set<number>) => void; busy: boolean;
  paidOn: string; setPaidOn: (v: string) => void; onRun: (s: TodoStore[]) => void;
}) {
  const chosen = stores.filter((s) => picked.has(s.rid));
  const all = chosen.length === stores.length;
  const flip = (rid: number) => { const next = new Set(picked); if (!next.delete(rid)) next.add(rid); setPicked(next); };
  const dateOk = kind !== "pay" || (Boolean(paidOn) && paidOn <= todayLocal());
  return (
    <>
      <ul className="max-h-[16.5rem] overflow-y-auto px-4 divide-y divide-black/[0.05]">
        {stores.map((s) => (
          <li key={s.rid}>
            <label className="flex items-center gap-2.5 py-2 cursor-pointer text-[13px]">
              <input type="checkbox" checked={picked.has(s.rid)} disabled={busy} onChange={() => flip(s.rid)} className="w-4 h-4 shrink-0 accent-[#4B48D6]" />
              <span className="min-w-0 truncate font-medium text-gray-900">{s.name}</span>
              <span className="ml-auto shrink-0 text-[11.5px] text-gray-500">{[s.campus, owners && (owners.get(s.rid) || "담당 없음")].filter(Boolean).join(", ")}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-t border-black/[0.06]">
        <Button size="sm" disabled={busy} onClick={() => setPicked(all ? new Set() : new Set(stores.map((s) => s.rid)))}>{all ? "모두 풀기" : "모두 고르기"}</Button>
        {kind === "pay" && (
          <label className="flex items-center gap-1.5 text-[12px] text-gray-600">입금된 날
            <Input type="date" value={paidOn} max={todayLocal()} disabled={busy} onChange={(e) => setPaidOn(e.target.value)} className="!w-[8.6rem] !h-8 !px-2" />
          </label>
        )}
        <Button size="sm" variant="primary" className="ml-auto" disabled={busy || !chosen.length || !dateOk} onClick={() => onRun(chosen)}>{chosen.length ? `${chosen.length}곳 ` : ""}{BULK[kind].act}</Button>
      </div>
    </>
  );
}

function OtherList({ items, owners, onGo }: { items: Blocker[]; owners?: Map<number, string>; onGo: (t: string) => void }) {
  return (
    <ul className="max-h-[19rem] overflow-y-auto px-4 divide-y divide-black/[0.05]">
      {items.map((b) => (
        <li key={b.id} className="py-2 flex items-start gap-2 text-[13px]">
          <span className="min-w-0"><span className="font-medium text-gray-900">{b.name}</span><span className="ml-1.5 text-[11.5px] text-gray-500">{BLOCKER_KIND_LABEL[b.kind]}{owners && `, ${owners.get(Number(b.id.split(":")[1])) || "담당 없음"}`}</span><span className="block text-[12px] text-gray-600">{b.why}</span></span>
          <button type="button" onClick={() => onGo(b.action.go)} className={`ml-auto shrink-0 inline-flex items-center gap-0.5 text-[12px] font-semibold text-navy hover:underline rounded ${focusRing}`}>{b.action.label}<IconArrowRight size={13} aria-hidden="true" /></button>
        </li>
      ))}
    </ul>
  );
}
