"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { IconX } from "@tabler/icons-react";
export const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2";
export const field = `min-h-11 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-[16px] text-gray-900 ${focus}`;
export const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-4 py-2 text-[14px] font-semibold text-white disabled:cursor-wait disabled:opacity-50 ${focus}`;
export const secondary = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-[14px] font-semibold text-gray-700 ${focus}`;
export const panel = "rounded-[18px] border border-gray-200 bg-white";
export function date(value?: string | null) { return value ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—"; }
export const length = (value: string) => Array.from(value.normalize("NFC").replace(/\r\n?/g, "\n")).length;
export function Alert({ error, retry }: { error?: string; retry?: () => void }) { return error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}{retry && <button type="button" onClick={retry} className={`ml-3 min-h-11 underline ${focus}`}>다시 시도</button>}</div> : null; }
export function Loading() { return <p role="status" className="p-6 text-sm text-gray-500">불러오는 중입니다…</p>; }
export function Modal({ title, children, close, locked = false }: { title: string; children: ReactNode; close: () => void; locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); const el = ref.current; return () => el?.close(); }, []);
  return <dialog ref={ref} onCancel={event => { if (locked) event.preventDefault(); }} onClose={close} aria-label={title} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl border border-gray-200 bg-white p-5 shadow-2xl backdrop:bg-black/40 sm:p-7"><header className="mb-5 flex items-center justify-between gap-3"><h2 className="text-xl font-bold text-gray-900">{title}</h2><button type="button" disabled={locked} aria-label={`${title} 닫기`} onClick={close} className={`grid h-11 w-11 place-items-center rounded-xl hover:bg-gray-100 ${focus}`}><IconX size={20} /></button></header>{children}</dialog>;
}
