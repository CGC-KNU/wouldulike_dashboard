"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconArrowUpRight, IconRefresh, IconUpload } from "@tabler/icons-react";
import { focusRing, surface } from "../_shared/ui";
import PasswordDialog from "../coupons/PasswordDialog";
import { atShort, dayShort, openCount, sortNotes, splitUrls, type DamoaDoc, type DamoaNote } from "./damoaCalc";
import { frameDoc, heightOf, packHtml, unpackHtml } from "./damoaMock";

/**
 * 허브 「다모아」(1218 민열님) — 앱 혜택 탭 목업 + 그 근거 · 아직 확인할 것.
 *
 *   맨 위: 「앱에 보이기」(12/28) — 앱 왼쪽 탭을 다모아로 바꿀지. 기본 꺼짐, 관리자만 바꾼다. 켤 때는 2차 비밀번호를 받는다(12/29, 확인은 백엔드).
 *   위: 민찬 「다모아 최종 목업」(12/24) — 단독 HTML 파일을 격리된 iframe 에 그대로 띄운다. 눌러 보기 · 상태 바꾸기 · 표는 전부 그 파일 안에 있다.
 *     파일은 백엔드 hub:damoa:mock 에 있다 — 제휴 매장 이름 · 사진이 들어 있어 이 저장소(공개)에 두지 않는다.
 *     새 판은 관리자가 「목업 바꾸기」로 올린다(코드 배포 없음).
 *   아래: 「설계 근거」 · 「확인할 것 · 고민할 것」. 메모도 코드에 없다 — 백엔드 hub:damoa 를 읽는다.
 *     허브 정본의 `hub.py damoa notes …` 와 구맥의 하루 1번 슬랙 갱신이 고친다.
 */
export function Damoa() {
  return (
    <div className="min-w-0 space-y-3">
      <AppSwitch />
      <Mock />
      <Notes />
    </div>
  );
}

/* ───────────────────────── 앱에 보이기 ───────────────────────── */

interface SwitchState { on: boolean; updated_at: string | null; updated_by: string | null; can_edit: boolean }

function AppSwitch() {
  const [state, setState] = useState<SwitchState | null>(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const [asking, setAsking] = useState(false);

  /** 실패하면 이유를 돌려준다 */
  const call = useCallback(async (init?: RequestInit): Promise<string | null> => {
    setBusy(true); setBad("");
    try {
      const r = await fetch("/api/hub/damoa/app", { cache: "no-store", ...init });
      const d = await r.json().catch(() => null);
      if (!r.ok || typeof d?.on !== "boolean") return d?.detail ?? `서버가 ${r.status} 응답을 냈습니다.`;
      setState(d as SwitchState);
      return null;
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }, []);
  const read = useCallback(async () => setBad((await call()) ?? ""), [call]);
  useEffect(() => { void read(); }, [read]);

  const put = (body: { on: boolean; password?: string }) =>
    call({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const toggle = async () => {
    if (!state) return;
    if (!state.on) { setBad(""); setAsking(true); return; }
    if (!window.confirm("앱에서 다모아를 숨길까요? 예전 이벤트 탭으로 돌아갑니다.")) return;
    setBad((await put({ on: false })) ?? "");
  };

  return (
    <section aria-label="앱에 보이기" className={`${surface} flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4`}>
      <div className="min-w-0 flex-1 basis-[240px]">
        <h3 className="text-[14px] font-extrabold text-gray-900">
          앱에 보이기{state && <span className={`ml-2 text-[12px] font-bold ${state.on ? "text-emerald-700 [:root[data-theme=dark]_&]:text-emerald-300" : "text-gray-500"}`}>{state.on ? "켜짐" : "꺼짐"}</span>}
        </h3>
        <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
          켜면 앱 왼쪽 탭이 다모아로 바뀝니다. 다모아가 들어간 앱 버전에서, 앱을 다시 열 때 적용됩니다.
          {state?.updated_at && ` ${atShort(state.updated_at)} ${state.updated_by ?? ""} 바꿈.`}
          {state && !state.can_edit && " 관리자만 바꿀 수 있습니다."}
        </p>
        {bad && <p role="alert" className="mt-1 text-[12px] font-semibold text-red-600">{state ? "바꾸지 못했습니다" : "읽지 못했습니다"} — {bad} {!state && <button type="button" onClick={() => void read()} className={`underline underline-offset-2 ${focusRing}`}>다시 읽기</button>}</p>}
      </div>
      <button type="button" role="switch" aria-checked={state?.on ?? false} aria-label="앱에 보이기" disabled={busy || !state?.can_edit} onClick={() => void toggle()}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 motion-reduce:transition-none ${focusRing} ${state?.on ? "bg-navy [:root[data-theme=dark]_&]:bg-[#5B5DE0]" : "bg-gray-300"}`}>
        <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform motion-reduce:transition-none ${state?.on ? "translate-x-5" : "translate-x-0"}`} />
      </button>
      {asking && (
        <PasswordDialog
          title="앱에 다모아를 보일까요?"
          summary="다모아가 들어간 앱 버전을 쓰는 모든 사용자에게 보입니다. 하트와 「찜한 혜택」도 함께 켜집니다."
          confirmLabel="켜기"
          onCancel={() => setAsking(false)}
          onConfirm={async (password) => {
            const fail = await put({ on: true, password });
            if (!fail) setAsking(false);
            return fail;
          }}
        />
      )}
    </section>
  );
}

/* ───────────────────────── 목업 ───────────────────────── */

interface MockFile { name: string; html: string; at: string | null; by: string; canEdit: boolean }
type MockLoad = { s: "loading" } | { s: "error"; detail: string } | { s: "ok"; file: MockFile };

function Mock() {
  const [load, setLoad] = useState<MockLoad>({ s: "loading" });
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const [height, setHeight] = useState(1000);
  const frame = useRef<HTMLIFrameElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const read = useCallback(async () => {
    setLoad({ s: "loading" });
    try {
      const r = await fetch("/api/hub/damoa/mock", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) { setLoad({ s: "error", detail: d?.detail ?? `서버가 ${r.status} 응답을 냈습니다.` }); return; }
      setLoad({ s: "ok", file: { name: d.name ?? "", html: d.gz ? frameDoc(await unpackHtml(d.gz)) : "", at: d.updated_at ?? null, by: d.updated_by ?? "", canEdit: Boolean(d.can_edit) } });
    } catch (e) {
      setLoad({ s: "error", detail: (e as Error).message });
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  // 목업이 알려 주는 제 높이 — 화면 안에 스크롤이 두 겹 생기지 않게
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const h = heightOf(e.data);
      if (h != null) setHeight(h);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);

  const replace = async (f: File) => {
    if (!window.confirm(`허브의 다모아 목업을 「${f.name}」(으)로 바꿀까요? 지금 목업은 덮어써집니다.`)) return;
    setBusy(true); setBad("");
    try {
      const r = await fetch("/api/hub/damoa/mock", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, gz: await packHtml(await f.text()) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) setBad(d?.detail ?? `서버가 ${r.status} 응답을 냈습니다.`);
      else await read();
    } catch (e) {
      setBad((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (load.s === "loading") return <div className={`${surface} h-[600px] animate-pulse motion-reduce:animate-none`} aria-busy="true" />;
  if (load.s === "error") {
    return (
      <div role="alert" className="rounded-[14px] border border-dashed border-black/[0.1] bg-white px-5 py-8 text-center">
        <p className="text-[13.5px] font-bold text-gray-900">목업을 읽지 못했습니다</p>
        <p className="mx-auto mt-1 max-w-[420px] text-[12px] leading-relaxed text-gray-500">{load.detail}</p>
        <button type="button" onClick={() => void read()} className={`mt-3 h-8 rounded-[9px] bg-navy px-3.5 text-[12px] font-bold text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0] ${focusRing}`}>다시 읽기</button>
      </div>
    );
  }
  const { file } = load;
  return (
    <section aria-label="다모아 목업" className={`${surface} overflow-hidden`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[12px] text-gray-500">
        <span className="min-w-0 break-all">{file.html ? `${file.name || "목업"} · ${atShort(file.at)} ${file.by} 올림` : "아직 올린 목업이 없습니다."}</span>
        {file.canEdit && (
          <>
            <input ref={picker} type="file" accept=".html,text/html" className="hidden" aria-label="목업 HTML 파일" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void replace(f); }} />
            <button type="button" disabled={busy} onClick={() => picker.current?.click()} className={`ml-auto inline-flex items-center gap-1 font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-50 ${focusRing}`}><IconUpload size={13} stroke={2} aria-hidden="true" />{busy ? "올리는 중" : "목업 바꾸기"}</button>
          </>
        )}
        {bad && <span role="alert" className="w-full font-semibold text-red-600">바꾸지 못했습니다 — {bad}</span>}
      </div>
      {file.html && <iframe ref={frame} title="다모아 목업" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" srcDoc={file.html} className="block w-full border-0 bg-white" style={{ height: height || "85svh" }} />}
    </section>
  );
}

/* ───────────────────────── 설계 근거 · 확인할 것 ───────────────────────── */

type Load = { s: "loading" } | { s: "error"; detail: string } | { s: "ok"; doc: DamoaDoc };

function Notes() {
  const [load, setLoad] = useState<Load>({ s: "loading" });
  const [filter, setFilter] = useState<"open" | "decided" | "all">("open");
  const read = useCallback(async () => {
    setLoad({ s: "loading" });
    try {
      const r = await fetch("/api/hub/damoa", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !Array.isArray(d.notes)) { setLoad({ s: "error", detail: d?.detail ?? `서버가 ${r.status} 응답을 냈습니다.` }); return; }
      setLoad({ s: "ok", doc: d as DamoaDoc });
    } catch (e) {
      setLoad({ s: "error", detail: (e as Error).message });
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  if (load.s === "loading") return <div className={`${surface} h-40 animate-pulse motion-reduce:animate-none`} aria-busy="true" />;
  if (load.s === "error") {
    return (
      <div role="alert" className="rounded-[14px] border border-dashed border-black/[0.1] bg-white px-5 py-8 text-center">
        <p className="text-[13.5px] font-bold text-gray-900">메모를 읽지 못했습니다</p>
        <p className="mx-auto mt-1 max-w-[420px] text-[12px] leading-relaxed text-gray-500">{load.detail}</p>
        <button type="button" onClick={() => void read()} className={`mt-3 h-8 rounded-[9px] bg-navy px-3.5 text-[12px] font-bold text-white [:root[data-theme=dark]_&]:bg-[#3B3DB0] ${focusRing}`}>다시 읽기</button>
      </div>
    );
  }
  const { doc } = load;
  const basis = sortNotes(doc.notes, "basis");
  const todo = [...sortNotes(doc.notes, "check"), ...sortNotes(doc.notes, "think")];
  const shown = todo.filter((n) => filter === "all" || n.status === filter).sort((a, b) => Number(a.status === "decided") - Number(b.status === "decided"));
  const nOpen = openCount(doc.notes), nDone = todo.length - nOpen;

  return (
    <>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <section aria-label="설계 근거" className={`${surface} px-5 py-4`}>
          <div className="flex items-baseline gap-2">
            <h3 className="text-[14px] font-extrabold text-gray-900">설계 근거</h3>
            <span className="text-[12px] tabular-nums text-gray-500">{basis.length}</span>
          </div>
          <p className="mt-0.5 text-[12px] text-gray-500">목업의 각 결정이 어디서 왔는지 — 설문 수치 · 민찬 자료 · 민열님 결정.</p>
          {basis.length === 0 ? <EmptyNotes /> : <ul className="mt-3 divide-y divide-black/[0.06]">{basis.map((n) => <NoteRow key={n.id} n={n} />)}</ul>}
        </section>

        <section aria-label="확인할 것 · 고민할 것" className={`${surface} px-5 py-4`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            <h3 className="text-[14px] font-extrabold text-gray-900">확인할 것 · 고민할 것</h3>
            <div role="group" aria-label="상태" className="ml-auto inline-flex rounded-[10px] bg-gray-100 p-[3px]">
              {([["open", `열림 ${nOpen}`], ["decided", `결정됨 ${nDone}`], ["all", "전체"]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                  className={`rounded-[7px] px-2.5 py-1 text-[12px] font-semibold tabular-nums transition-colors ${focusRing} ${filter === k ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>{label}</button>
              ))}
            </div>
          </div>
          <p className="mt-0.5 text-[12px] text-gray-500">설문에서 갈린 것, 민찬 자료 · 슬랙에서 아직 안 정한 것, 1월 앱에서 실제 클릭으로 볼 것.</p>
          {shown.length === 0 ? <EmptyNotes text={todo.length ? "이 상태인 메모가 없습니다." : undefined} /> : <ul className="mt-3 divide-y divide-black/[0.06]">{shown.map((n) => <NoteRow key={n.id} n={n} todo />)}</ul>}
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11.5px] leading-relaxed text-gray-500">
        <span>메모 {doc.notes.length}개{doc.updated_at ? ` · ${atShort(doc.updated_at)} 갱신` : ""} · 매일 08:30 슬랙(#development · #sat-astro · #sat-hub)을 읽어 새 고민을 더하고 결정된 것을 닫습니다. 직접 넣기는 허브 정본에서 <code className="rounded bg-gray-100 px-1 py-[1px] text-[11px] text-gray-700">hub.py damoa notes add</code>.</span>
        <button type="button" onClick={() => void read()} className={`inline-flex items-center gap-1 font-semibold text-gray-600 hover:text-gray-900 ${focusRing}`}><IconRefresh size={13} stroke={2} aria-hidden="true" />다시 읽기</button>
      </div>
    </>
  );
}

function EmptyNotes({ text }: { text?: string }) {
  return <p className="mt-3 rounded-[10px] border border-dashed border-black/[0.1] px-4 py-6 text-center text-[12px] text-gray-500">{text ?? "아직 올라온 메모가 없습니다. 허브 정본에서 hub.py damoa notes seed 를 돌리면 채워집니다."}</p>;
}

function NoteRow({ n, todo }: { n: DamoaNote; todo?: boolean }) {
  const decided = n.status === "decided";
  return (
    <li data-note={n.id} className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-1.5">
        {todo && <span className={`rounded-[6px] px-1.5 py-[2px] text-[11px] font-bold ${decided ? "bg-gray-100 text-gray-500" : "bg-amber-50 text-amber-800 [:root[data-theme=dark]_&]:bg-amber-400/15 [:root[data-theme=dark]_&]:text-amber-200"}`}>{decided ? "결정됨" : "열림"}</span>}
        {todo && <span className="rounded-[6px] bg-transparent px-1.5 py-[2px] text-[11px] font-bold text-gray-500 ring-1 ring-inset ring-gray-200">{n.sec === "think" ? "고민" : "확인"}</span>}
        {n.where && <span className="rounded-[6px] bg-navy/[0.07] px-1.5 py-[2px] text-[11px] font-bold text-navy [:root[data-theme=dark]_&]:bg-white/10 [:root[data-theme=dark]_&]:text-gray-200">{n.where}</span>}
        {n.by === "auto" && <span className="rounded-[6px] bg-transparent px-1.5 py-[2px] text-[11px] font-bold text-gray-500 ring-1 ring-inset ring-gray-200">자동</span>}
      </div>
      <p className={`mt-1.5 text-[13px] font-bold leading-snug ${decided ? "text-gray-500" : "text-gray-900"}`}>{n.title}</p>
      {n.body && <p className="mt-1 text-[12.5px] leading-[1.6] text-gray-600">{n.body}</p>}
      {decided && n.decision && (
        <p className="mt-1.5 rounded-[8px] bg-gray-100 px-2.5 py-1.5 text-[12.5px] leading-[1.55] text-gray-800">
          <b className="mr-1">결정</b>
          {splitUrls(n.decision).map((p, k) => (p.url ? <a key={k} href={p.text} target="_blank" rel="noreferrer" className={`font-semibold text-navy underline underline-offset-2 [:root[data-theme=dark]_&]:text-[#A9ABFF] ${focusRing}`}>링크</a> : <span key={k}>{p.text}</span>))}
        </p>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-gray-500">
        {n.url ? <a href={n.url} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-0.5 underline-offset-2 hover:text-gray-800 hover:underline ${focusRing}`}>{n.source || "출처"}<IconArrowUpRight size={12} stroke={2} aria-hidden="true" /></a> : <span>{n.source}</span>}
        {n.updated && <span className="tabular-nums">· {dayShort(n.updated)} 갱신</span>}
      </p>
    </li>
  );
}
