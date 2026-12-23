"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCircleCheck, IconX } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { addUsed, undoUsed, type HubItem, type HubUsed } from "./hubApi";
import { cleanChannel, localDay, usedBadge, usedLine, USED_CHANNELS } from "./pull";

/**
 * 사용한 소재 표시(1211 민열님 결정: 숨기지 않고 표시만).
 *   「사용함」 버튼 → 작은 팝오버(채널 칩 · 직접 입력 · 날짜 · 메모 · 저장). 저장하면 응답의 기록을 화면 상태에 바로 반영한다.
 *   배지 「사용 2회 · 최근 12/10 인스타」 → 올리거나 포커스하면 전체 기록과 기록별 되돌리기.
 * 팝오버는 body 로 띄운다(카드의 overflow-hidden · transform 에 잘리지 않게).
 */

/** Hub 가 넣는다 — 항목 id 의 사용 기록 전체를 새 값으로 바꾼다 */
const UsedCtx = createContext<(id: number, used: HubUsed[]) => void>(() => {});
export const UsedProvider = UsedCtx.Provider;

/** 앵커 아래(공간이 모자라면 위)에 고정 위치로 띄운다 */
function Pop({ anchor, label, onClose, children, className = "" }: { anchor: React.RefObject<HTMLElement | null>; label: string; onClose: () => void; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect(); const p = ref.current;
      if (!a || !p) return;
      const w = p.offsetWidth, h = p.offsetHeight;
      const left = Math.max(8, Math.min(a.left, window.innerWidth - w - 8));
      const below = a.bottom + 6;
      setPos({ left, top: below + h > window.innerHeight - 8 && a.top - h - 6 > 8 ? a.top - h - 6 : below });
    };
    place();
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [anchor]);
  useEffect(() => {
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(); };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [anchor, onClose]);
  return createPortal(
    <div ref={ref} role="dialog" aria-label={label} style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? 1 : 0, pointerEvents: pos ? "auto" : "none" }}
      className={`fixed z-[60] w-[290px] max-w-[calc(100vw-16px)] rounded-[12px] border border-gray-200 bg-white p-3 text-gray-900 shadow-[0_16px_40px_-12px_rgba(11,11,43,0.35)] ${className}`}>
      {children}
    </div>, document.body);
}

const FIELD = `w-full rounded-[8px] border border-gray-200 bg-white px-2 py-1.5 text-[12.5px] font-semibold text-gray-900 ${focusRing}`;
const CHIP_ON = "bg-gray-900 text-white [:root[data-theme=dark]_&]:bg-gray-100 [:root[data-theme=dark]_&]:text-gray-900";

/** 사용함 기록 팝오버 내용 */
function UsedForm({ it, onDone, onClose }: { it: HubItem; onDone: (used: HubUsed[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLFormElement>(null);
  const [channel, setChannel] = useState("");
  const [date, setDate] = useState(() => localDay(new Date()));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { ref.current?.querySelector<HTMLElement>("button")?.focus(); }, []);
  const ch = cleanChannel(channel);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !ch) return;
    setBusy(true); setErr("");
    const u = await addUsed(it.id, ch, date, note.trim());
    setBusy(false);
    if (!u) { setErr("저장하지 못했습니다 · 다시 눌러 주세요"); return; }
    onDone([...(it.used ?? []), u]);
  };
  /** Esc 닫기 · Tab 은 팝오버 안에서만 돈다 */
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const els = [...(ref.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input")) ?? []];
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return (
    <form ref={ref} onSubmit={(e) => void submit(e)} onKeyDown={key} className="flex flex-col gap-2.5">
      <p className="text-[12px] font-extrabold text-gray-900">사용한 소재로 기록</p>
      <div role="group" aria-label="채널" className="flex flex-wrap gap-1">
        {USED_CHANNELS.map((c) => (
          <button key={c} type="button" aria-pressed={ch === c} onClick={() => setChannel(c)}
            className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${focusRing} ${ch === c ? CHIP_ON : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>{c}</button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-[11px] font-bold text-gray-500">직접 입력
        <input value={(USED_CHANNELS as readonly string[]).includes(ch) ? "" : channel} onChange={(e) => setChannel(e.target.value)} maxLength={20} placeholder="예: 스레드" className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-[11px] font-bold text-gray-500">날짜
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-[11px] font-bold text-gray-500">메모 (선택)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} className={FIELD} />
      </label>
      {err && <p role="alert" className="text-[11.5px] font-semibold text-red-600 [:root[data-theme=dark]_&]:text-red-300">{err}</p>}
      <button type="submit" disabled={busy || !ch}
        className={`rounded-[8px] bg-gray-900 px-3 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-50 [:root[data-theme=dark]_&]:bg-gray-100 [:root[data-theme=dark]_&]:text-gray-900 ${focusRing}`}>{busy ? "저장 중" : "저장"}</button>
    </form>
  );
}

/** 「사용함」 버튼. text 가 있으면 글 버튼(목록 · 상세), 없으면 소재 아이콘 줄의 동그란 버튼(cls · ic 로 모양을 받는다) */
export function UsedButton({ it, cls, ic = 15, text }: { it: HubItem; cls: string; ic?: number; text?: boolean }) {
  const apply = useContext(UsedCtx);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); btn.current?.focus(); }, []);
  const n = it.used?.length ?? 0;
  return (
    <>
      <button ref={btn} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog"
        className={cls} aria-label={text ? undefined : `사용함 기록${n ? ` (${n}회)` : ""}`} title="사용한 소재로 기록">
        <IconCircleCheck size={text ? 13 : ic} stroke={text ? 2.2 : 2} aria-hidden="true" />{text && "사용함"}
      </button>
      {open && (
        <Pop anchor={btn} label="사용함 기록" onClose={() => setOpen(false)}>
          <UsedForm it={it} onClose={close} onDone={(u) => { apply(it.id, u); close(); }} />
        </Pop>
      )}
    </>
  );
}

const BADGE = "inline-flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-[3px] text-[10.5px] font-extrabold tabular-nums text-emerald-800 [:root[data-theme=dark]_&]:bg-emerald-400/15 [:root[data-theme=dark]_&]:text-emerald-200";

/** 전체 기록 + 기록별 되돌리기 */
function UsedHistory({ it }: { it: HubItem }) {
  const apply = useContext(UsedCtx);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const list = [...(it.used ?? [])].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const undo = async (u: HubUsed) => {
    if (busy) return;
    setBusy(u.rid); setErr("");
    const ok = await undoUsed(u.rid);
    setBusy("");
    if (!ok) { setErr("되돌리지 못했습니다 · 다시 눌러 주세요"); return; }
    apply(it.id, (it.used ?? []).filter((x) => x.rid !== u.rid));
  };
  return (
    <>
      <p className="mb-1.5 text-[12px] font-extrabold text-gray-900">사용 기록 {list.length}건</p>
      <ul className="flex flex-col gap-1">
        {list.map((u) => (
          <li key={u.rid} className="flex items-start gap-1.5 text-[12px] leading-snug text-gray-700">
            <span className="min-w-0 flex-1 break-words">{usedLine(u)}</span>
            <button type="button" disabled={Boolean(busy)} onClick={() => void undo(u)} aria-label={`되돌리기 — ${usedLine(u)}`} title="이 기록 되돌리기"
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50 ${focusRing}`}>
              <IconX size={12} stroke={2.4} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {err && <p role="alert" className="mt-1.5 text-[11.5px] font-semibold text-red-600 [:root[data-theme=dark]_&]:text-red-300">{err}</p>}
    </>
  );
}

/**
 * 사용 배지. 기록이 없으면 아무것도 그리지 않는다.
 * interactive=false 는 목록 줄(줄 전체가 버튼이라 안에 버튼을 못 둔다)용 — 글만 보이고 전체 기록은 상세에서 본다.
 */
export function UsedBadge({ it, interactive = true, className = "" }: { it: HubItem; interactive?: boolean; className?: string }) {
  const text = usedBadge(it.used);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 140); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (!it.used?.length) setOpen(false); }, [it.used]);
  if (!text) return null;
  const dot = <IconCircleCheck size={11} stroke={2.4} aria-hidden="true" />;
  if (!interactive) return <span className={`${BADGE} ${className}`} title={text}>{dot}<span className="truncate">{text}</span></span>;
  return (
    <>
      <button ref={btn} type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show}
        onBlur={(e) => { if (!(e.relatedTarget instanceof Node) || !document.querySelector("[data-used-pop]")?.contains(e.relatedTarget)) hide(); }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
          else if (e.key === "Tab" && !e.shiftKey && open) {
            const first = document.querySelector<HTMLElement>("[data-used-pop] button:not(:disabled)");
            if (first) { e.preventDefault(); first.focus(); }
          }
        }}
        className={`${BADGE} relative z-10 ${focusRing} ${className}`}>{dot}<span className="truncate">{text}</span></button>
      {open && (
        <Pop anchor={btn} label="사용 기록" onClose={() => setOpen(false)}>
          <div data-used-pop="" onMouseEnter={show} onMouseLeave={hide}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); btn.current?.focus(); } }}
            onBlur={(e) => { if (!(e.relatedTarget instanceof Node) || (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== btn.current)) hide(); }}>
            <UsedHistory it={it} />
          </div>
        </Pop>
      )}
    </>
  );
}
