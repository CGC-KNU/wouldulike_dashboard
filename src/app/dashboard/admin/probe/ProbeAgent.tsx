"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconBulb, IconChevronDown, IconPlayerPause, IconPlayerPlay, IconShieldCheck } from "@tabler/icons-react";
import {
  APPROVAL_LABEL, ASK_MAX, JOB_LABEL, KIND_LABEL, REPO_LABEL, approvalLine, canCancel, httpsUrl, isOpenApproval, jobLines, kst, payloadFields, readAgentDoc, runnerLine,
  type AgentApproval, type AgentBrief, type AgentDoc, type AgentJob, type AgentOn, type ApprovalState, type JobKind, type JobRepo, type JobState, type RunnerTone,
} from "@/lib/probe/agent";
import { Button, Card, Chip, Field, Notice, PageHeader, Segmented, Skeleton, Textarea, focusRing, type ChipTone } from "../_shared/ui";
import { fetchJson } from "../_shared/fetchJson";
import { Fold, TagChip } from "./kit";

/**
 * Probe · 홈 › 맡긴 일 (1225) — 맡긴 일을 맥의 Probe 가 하고, 되돌리기 어려운 것만 여기서 승인받는다.
 *
 * 순서: 맥 상태 → 승인 대기 → 맡기기 → 한 일 → Probe 제언. 승인이 먼저인 이유는 그것만 사람을 기다리기 때문이다.
 *   · 승인 카드는 내용을 줄이지 않는다. 보이는 것이 그대로 나가는 것이고, 그 내용의 해시를 같이 보낸다.
 *   · 결과 글은 Slack · 문서에서 온 말이 섞일 수 있어 글자로만 그린다. 링크는 https 만.
 *   · 못 읽었으면 빈 목록이 아니라 「읽지 못했어요」. 읽은 적이 있으면 그 내용을 두고 언제 것인지 적는다.
 */

const POLL_MS = 30_000;
const URL_BASE = "/api/probe/agent";

const DOT: Record<RunnerTone, string> = { good: "bg-emerald-500", busy: "bg-periwinkle", quiet: "bg-gray-400", warn: "bg-amber-500" };
const JOB_TONE: Record<JobState, ChipTone> = {
  queued: "gray", running: "navy", waiting_limit: "amber", awaiting_approval: "amber", done: "green", blocked: "amber", failed: "red", canceled: "gray",
};
const APPROVAL_TONE: Record<ApprovalState, ChipTone> = {
  pending: "amber", approved: "navy", executing: "navy", executed: "green", failed: "red", unknown: "amber", declined: "gray", expired: "gray",
};

type Sent<T> = { ok: true; data: T } | { ok: false; status: number; message: string };
type Told = { tone: "amber" | "red" | "blue"; text: string };

/** 보내기 — 다시 보내지 않는다. 답이 없으면 됐는지 모르는 것이라 그렇게 말한다. */
async function send<T>(path: string, body: unknown): Promise<Sent<T>> {
  try {
    const r = await fetch(`${URL_BASE}${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000),
    });
    const d = await r.json().catch(() => null);
    if (r.ok && d) return { ok: true, data: d as T };
    return { ok: false, status: r.status, message: typeof d?.detail === "string" && d.detail ? d.detail : "처리하지 못했어요. 잠시 뒤 다시 해 주세요." };
  } catch {
    return { ok: false, status: 0, message: "답을 받지 못했어요. 됐는지 아래 상태를 확인해 주세요." };
  }
}

export default function ProbeAgent() {
  /** undefined 는 읽는 중 · null 은 한 번도 못 읽음 */
  const [doc, setDoc] = useState<AgentDoc | null | undefined>(undefined);
  const [readAt, setReadAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [told, setTold] = useState<Told | null>(null);
  const [fill, setFill] = useState<{ ask: string; at: number } | null>(null);

  // 늦게 온 옛 답이 새 답을 덮지 않게 번호를 매긴다 — 방금 승인한 카드가 다시 「대기」로 돌아오지 않는다
  const seq = useRef(0);
  const seen = useRef(0);
  const alive = useRef(true);

  const load = useCallback(async () => {
    const my = ++seq.current;
    const d = readAgentDoc(await fetchJson(URL_BASE, { fresh: true }));
    if (!alive.current || my <= seen.current) return;
    seen.current = my;
    if (d) { setDoc(d); setReadAt(new Date().toISOString()); setStale(false); }
    else { setDoc((old) => old ?? null); setStale(true); }
  }, []);

  // 화면이 보이는 동안만 30초마다. 다시 보이면 바로 한 번
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const sync = () => {
      if (timer) { clearInterval(timer); timer = null; }
      if (document.visibilityState !== "visible") return;
      void load();
      timer = setInterval(() => void load(), POLL_MS);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { alive.current = false; if (timer) clearInterval(timer); document.removeEventListener("visibilitychange", sync); };
  }, [load]);

  /** 무언가 바꾼 뒤 — 그 전에 떠난 읽기는 버리고 새로 읽는다 */
  const after = useCallback((t: Told | null) => {
    if (!alive.current) return;
    seen.current = seq.current;
    setTold(t);
    void load();
  }, [load]);

  const head = <PageHeader title="맡긴 일" description="맡기면 맥의 Probe 가 하고, 머지와 Slack 글은 승인을 받아요." />;

  if (doc === undefined) return <>{head}<Card flush><Skeleton rows={4} cols={2} /></Card></>;
  if (doc === null) {
    return (
      <>
        {head}
        <Notice tone="red" title="읽지 못했어요">맡긴 일이 없는 게 아니라 지금 상태를 모르는 거예요. 30초마다 다시 읽어요.</Notice>
        <Button className="mt-3" onClick={() => void load()}>다시 읽기</Button>
      </>
    );
  }
  if (!doc.enabled) return <>{head}<Card><p className="text-[14px] font-semibold text-gray-700">아직 켜지 않았어요</p></Card></>;

  const waiting = doc.approvals.filter(isOpenApproval);
  const ended = doc.approvals.filter((a) => !isOpenApproval(a));

  return (
    <>
      {head}
      <div className="space-y-4">
        {stale && <Notice tone="amber" title="새로 읽지 못했어요">{kst(readAt)}에 읽은 내용이에요. 지금은 다를 수 있어요.</Notice>}
        <div aria-live="polite" className="empty:hidden">{told && <Notice tone={told.tone} title={told.text} />}</div>
        <RunnerBar doc={doc} onDone={after} />
        {(waiting.length > 0 || ended.length > 0) && <Approvals waiting={waiting} ended={ended} onDone={after} />}
        <Delegate fill={fill} onDone={after} />
        <Jobs jobs={doc.jobs} onDone={after} />
        <Suggest brief={doc.brief} onPick={(ask) => setFill({ ask, at: Date.now() })} />
      </div>
    </>
  );
}

/* ═══════════ 맥 상태 ═══════════ */

function RunnerBar({ doc, onDone }: { doc: AgentOn; onDone: (t: Told | null) => void }) {
  const [busy, setBusy] = useState(false);
  const line = runnerLine(doc.runner, doc.jobs);
  const toggle = async () => {
    setBusy(true);
    const r = await send<{ paused: boolean }>("/pause", { paused: !doc.paused });
    setBusy(false);
    onDone(r.ok ? null : { tone: "red", text: r.message });
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex-1 min-w-[12rem]">
          <p className="flex items-start gap-2 text-[15px] font-semibold text-gray-900 leading-snug">
            <span className={`mt-[7px] w-2 h-2 rounded-full shrink-0 ${DOT[line.tone]}`} aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{line.text}</span>
          </p>
          <p className="mt-1 pl-4 text-[12px] text-gray-500 tabular-nums">
            {doc.paused ? <b className="font-semibold text-amber-800 [:root[data-theme=dark]_&]:text-[#FCD34D]">멈춰 뒀어요 · 새 일과 승인한 일을 시작하지 않아요</b>
              : <>오늘 {doc.runner.runs_today}번 실행{doc.runner.last_seen_at ? ` · 맥 확인 ${kst(doc.runner.last_seen_at)}` : ""}</>}
          </p>
        </div>
        <Button size="sm" disabled={busy} onClick={toggle} icon={doc.paused ? <IconPlayerPlay /> : <IconPlayerPause />}>{doc.paused ? "다시 시작" : "멈추기"}</Button>
      </div>
    </Card>
  );
}

/* ═══════════ 승인 ═══════════ */

function Approvals({ waiting, ended, onDone }: { waiting: AgentApproval[]; ended: AgentApproval[]; onDone: (t: Told | null) => void }) {
  return (
    <Card title={waiting.length ? `승인 대기 ${waiting.length}` : "승인 대기 없음"}>
      {waiting.length > 0 && (
        <ul className="space-y-3">
          {/* 해시가 바뀌면 다른 카드다 — 「정말 승인할까요」를 누르던 중이면 처음으로 돌린다 */}
          {waiting.map((a) => <ApprovalCard key={`${a.a}:${a.payload_hash}`} a={a} onDone={onDone} />)}
        </ul>
      )}
      {ended.length > 0 && (
        // 위에 카드가 없으면 Fold 의 윗줄과 여백을 뺀다 — 제목 밑줄과 겹쳐 빈 띠로 보인다
        <div className={waiting.length ? "" : "[&>details]:mt-0 [&>details]:border-t-0 [&>details]:pt-0"}>
          <Fold label={`끝난 승인 ${ended.length}`}>
            <ul className="space-y-2.5">
              {ended.map((a) => (
                <li key={a.a} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-700">
                  <span className="font-semibold text-gray-900 tabular-nums">승인 {a.a}</span>
                  <Chip tone={APPROVAL_TONE[a.state] ?? "gray"}>{APPROVAL_LABEL[a.state] ?? "알 수 없음"}</Chip>
                  <span className="min-w-0 [overflow-wrap:anywhere]">#{a.job} · {approvalLine(a)}</span>
                  {a.result?.url && <SafeLink url={a.result.url}>열기</SafeLink>}
                </li>
              ))}
            </ul>
          </Fold>
        </div>
      )}
    </Card>
  );
}

function ApprovalCard({ a, onDone }: { a: AgentApproval; onDone: (t: Told | null) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const fields = payloadFields(a.type, a.payload_json);
  const merge = a.type === "merge_pr";
  const known = merge || a.type === "slack_message";

  const decide = async (decision: "approve" | "decline") => {
    setBusy(true);
    const r = await send<{ approval: AgentApproval }>(`/approvals/${a.a}/decide`, { decision, payload_hash: a.payload_hash });
    setBusy(false);
    setAsking(false);
    if (!r.ok) return onDone({ tone: r.status === 409 || r.status === 410 ? "amber" : "red", text: `승인 ${a.a} · ${r.message}` });
    const got = r.data.approval;
    onDone({ tone: got.state === "failed" || got.state === "unknown" ? "amber" : "blue", text: `승인 ${a.a} · ${approvalLine(got)}` });
  };

  return (
    <li className="rounded-[14px] border border-black/[0.06] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <IconShieldCheck size={17} className="text-navy shrink-0" aria-hidden="true" />
        <h3 className="text-[15px] font-semibold text-gray-900">승인 {a.a} · {merge ? "PR 머지" : a.type === "slack_message" ? "Slack 글 보내기" : a.type}</h3>
        <span className="text-[12px] text-gray-500 tabular-nums">#{a.job}에서 · {kst(a.expires_at)}까지</span>
      </div>
      {merge && <p className="mt-2 text-[13px] font-semibold text-red-700 [:root[data-theme=dark]_&]:text-[#FCA5A5]">머지하면 바로 운영에 배포돼요.</p>}

      {fields ? (
        <dl className="mt-3 rounded-xl bg-black/[0.03] divide-y divide-black/[0.05]">
          {fields.map((f) => (
            <div key={f.key} className={`px-3 py-2 ${f.long ? "" : "sm:flex sm:gap-4"}`}>
              <dt className="text-[12px] text-gray-500 sm:w-24 shrink-0 leading-5">{f.label}</dt>
              {/* 보낼 글은 줄바꿈 그대로 전체 — 접거나 자르지 않는다 */}
              <dd className={`min-w-0 text-[13px] text-gray-900 leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] ${f.long ? "mt-1 leading-relaxed" : ""}`}>
                {f.key === "url" ? <SafeLink url={f.value}>{f.value}</SafeLink> : f.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mt-3">
          <Notice tone="red" title="내용을 풀지 못해 승인할 수 없어요">받은 그대로예요.</Notice>
          <p className="mt-2 text-[12px] text-gray-700 whitespace-pre-wrap [overflow-wrap:anywhere]">{a.payload_json}</p>
        </div>
      )}

      {a.state !== "pending" ? (
        <p className="mt-3 text-[13px] font-semibold text-navy">{approvalLine(a)}</p>
      ) : asking ? (
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="승인 다시 확인">
          <p className="w-full sm:w-auto sm:mr-1 text-[13px] font-semibold text-gray-900">{merge ? "정말 머지할까요? 바로 배포돼요." : "정말 이 글을 보낼까요?"}</p>
          <Button variant="primary" disabled={busy} onClick={() => decide("approve")}>{busy ? "보내는 중…" : "네, 승인할게요"}</Button>
          <Button disabled={busy} onClick={() => setAsking(false)}>돌아가기</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy || !fields || !known} onClick={() => setAsking(true)}>승인</Button>
          <Button disabled={busy} onClick={() => decide("decline")}>거절</Button>
        </div>
      )}
    </li>
  );
}

/* ═══════════ 맡기기 ═══════════ */

function Delegate({ fill, onDone }: { fill: { ask: string; at: number } | null; onDone: (t: Told | null) => void }) {
  const [ask, setAsk] = useState("");
  const [kind, setKind] = useState<JobKind>("research");
  const [repo, setRepo] = useState<JobRepo>("backend");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 적기 시작할 때 한 번 만들고 맡겨져야 바꾼다 — 답을 못 받아 다시 눌러도 일이 둘이 되지 않는다 */
  const key = useRef<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const now = useRef(ask);
  now.current = ask;

  const write = (v: string) => {
    if (v && !key.current) key.current = crypto.randomUUID();
    setAsk(v);
    setError(null);
  };

  // 제언에서 「맡기기」 — 글 칸을 채우기만 한다. 맡기는 건 사람이 누른다
  useEffect(() => {
    if (!fill) return;
    if (now.current.trim() && now.current !== fill.ask && !confirm("적어 둔 글을 제언으로 바꿀까요?")) return;
    if (!key.current) key.current = crypto.randomUUID();
    setAsk(fill.ask);
    setError(null);
    box.current?.focus();
    box.current?.scrollIntoView({ block: "center" });
  }, [fill]);

  const text = ask.trim();
  const submit = async () => {
    if (!text || busy) return;
    if (!key.current) key.current = crypto.randomUUID();
    setBusy(true);
    const r = await send<{ job: AgentJob; duplicate: boolean }>("/jobs", { client_key: key.current, kind, repo: kind === "code" ? repo : null, ask: text });
    setBusy(false);
    if (!r.ok) { setError(r.message); if (r.status === 0 || r.status >= 500) onDone(null); return; }
    key.current = null;
    const { job, duplicate } = r.data;
    // 앞서 답을 못 받은 글이 이미 맡겨져 있었고, 그 뒤 글을 고쳤다 — 고친 글은 안 맡겨졌으니 지우지 않는다
    if (duplicate && job.ask.trim() !== text) {
      onDone({ tone: "amber", text: `앞서 보낸 글을 #${job.n}로 이미 맡았어요. 고친 글은 아직 맡기지 않았어요.` });
      return;
    }
    setAsk("");
    onDone({ tone: "blue", text: `#${job.n} 맡았어요` });
  };

  return (
    <Card title="맡기기">
      <Field label="맡길 일" error={error ?? undefined}>
        <Textarea ref={box} rows={4} maxLength={ASK_MAX} value={ask} disabled={busy} onChange={(e) => write(e.target.value)} placeholder="예: 지난주 앱 에러가 왜 늘었는지 알아봐 줘" />
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Segmented<JobKind> label="일의 종류" value={kind} onChange={setKind} options={[{ key: "research", label: "조사" }, { key: "code", label: "코드" }]} />
        {kind === "code" && <Segmented<JobRepo> label="저장소" value={repo} onChange={setRepo} options={[{ key: "backend", label: "백엔드" }, { key: "dashboard", label: "대시보드" }]} />}
        {ask.length > ASK_MAX - 500 && <span className="text-[12px] text-gray-500 tabular-nums">{ask.length.toLocaleString()} / {ASK_MAX.toLocaleString()}자</span>}
        <Button variant="primary" className="ml-auto" disabled={busy || !text} onClick={submit}>{busy ? "맡기는 중…" : "맡기기"}</Button>
      </div>
    </Card>
  );
}

/* ═══════════ 한 일 ═══════════ */

function Jobs({ jobs, onDone }: { jobs: AgentJob[]; onDone: (t: Told | null) => void }) {
  return (
    <Card title="한 일" flush>
      {jobs.length === 0 ? <p className="px-4 py-6 text-[14px] text-gray-600">아직 맡긴 일이 없어요</p>
        : <ul className="divide-y divide-black/[0.05]">{jobs.map((j) => <JobRow key={j.n} j={j} onDone={onDone} />)}</ul>}
    </Card>
  );
}

function JobRow({ j, onDone }: { j: AgentJob; onDone: (t: Told | null) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    const r = await send<{ job: AgentJob }>(`/jobs/${j.n}/cancel`, {});
    setBusy(false);
    onDone(r.ok ? null : { tone: r.status === 409 ? "amber" : "red", text: `#${j.n} · ${r.message}` });
  };
  const { line, reason } = jobLines(j);
  const links = (j.result?.links ?? []).filter((l) => httpsUrl(l.url));
  return (
    <li className="p-4">
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`flex-1 min-w-0 text-left rounded-md ${focusRing}`}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-semibold text-gray-900 leading-snug [overflow-wrap:anywhere]"><span className="tabular-nums text-gray-500">#{j.n}</span> {j.title}</span>
            <Chip tone={JOB_TONE[j.state] ?? "gray"}>{j.cancel_requested && j.state === "running" ? "취소하는 중" : JOB_LABEL[j.state] ?? "알 수 없음"}</Chip>
          </span>
          {line && <span className="block mt-1.5 text-[13px] text-gray-700 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{line}</span>}
          {reason && <span className="block mt-1 text-[13px] font-semibold text-amber-800 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] [:root[data-theme=dark]_&]:text-[#FCD34D]">{reason}</span>}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-gray-500 tabular-nums">
            <TagChip>{KIND_LABEL[j.kind] ?? j.kind}{j.repo ? ` · ${REPO_LABEL[j.repo] ?? j.repo}` : ""}</TagChip>
            {j.source === "auto" && <TagChip>스스로 고른 일</TagChip>}
            {kst(j.finished_at ?? j.started_at ?? j.created_at)}
            {j.dm_failed && <span className="font-semibold text-amber-800 [:root[data-theme=dark]_&]:text-[#FCD34D]">DM 을 못 보냈어요</span>}
            <IconChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </span>
        </button>
        {canCancel(j) && <Button size="sm" disabled={busy} onClick={cancel} aria-label={`#${j.n} 취소`}>취소</Button>}
      </div>
      {open && (
        <div className="mt-3 rounded-xl bg-black/[0.03] px-3.5 py-3 space-y-3 text-[13px] text-gray-800 leading-relaxed">
          <Part label="맡긴 말">{j.ask}</Part>
          {j.result?.detail && <Part label="자세히">{j.result.detail}</Part>}
          {links.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1">{links.map((l, i) => <SafeLink key={i} url={l.url}>{l.label || l.url}</SafeLink>)}</div>}
          {(j.parent || j.approvals.length > 0) && (
            <p className="text-[12px] text-gray-500 tabular-nums">{[j.parent ? `#${j.parent}에서 이어진 일` : "", j.approvals.length ? `승인 ${j.approvals.join(" · ")}` : ""].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      )}
    </li>
  );
}

/** 글자로만 그린다 — 마크다운 · HTML 을 풀지 않는다 */
function Part({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <p className="text-[12px] font-semibold text-gray-500">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</p>
    </div>
  );
}

function SafeLink({ url, children }: { url: string; children: ReactNode }) {
  const href = httpsUrl(url);
  if (!href) return <>{children}</>;
  return <a href={href} target="_blank" rel="noreferrer" className={`text-[13px] font-medium text-navy underline underline-offset-2 [overflow-wrap:anywhere] [:root[data-theme=dark]_&]:text-[#9A9CF2] ${focusRing} rounded-sm`}>{children}</a>;
}

/* ═══════════ Probe 제언 ═══════════ */

function Suggest({ brief, onPick }: { brief: AgentBrief | null; onPick: (ask: string) => void }) {
  const s = brief?.suggestion ?? null;
  const items = brief?.items ?? [];
  return (
    <section className="rounded-[20px] border border-periwinkle/25 bg-periwinkle/[0.06] p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h2 className="inline-flex items-center gap-1.5 text-[14px] font-bold text-navy [:root[data-theme=dark]_&]:text-[#9A9CF2]"><IconBulb size={17} stroke={2} aria-hidden="true" />Probe 제언</h2>
        {brief?.date && <span className="text-[11px] text-gray-500 tabular-nums">{+brief.date.slice(5, 7)}/{+brief.date.slice(8, 10)} 브리핑</span>}
      </div>
      {!s && items.length === 0 ? <p className="text-[12.5px] text-gray-500">아직 제언이 없어요</p> : (
        <div className="space-y-2">
          {s && (
            <div className="rounded-[14px] bg-white/80 px-3.5 py-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[12rem]">
                <p className="text-[13.5px] font-bold text-gray-900 [overflow-wrap:anywhere]">{s.title}</p>
                <p className="mt-1 text-[12.5px] text-gray-700 leading-relaxed [overflow-wrap:anywhere]">{s.why}</p>
              </div>
              <Button size="sm" onClick={() => onPick(s.ask)}>맡기기</Button>
            </div>
          )}
          {items.length > 0 && (
            <ul className="grid gap-2 md:grid-cols-2">
              {items.map((it, i) => (
                <li key={i} className="rounded-[14px] bg-white/80 px-3.5 py-3 min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-[13px] font-semibold text-gray-900">{it.title}{it.due && <span className="ml-1.5 text-[12px] font-medium text-gray-500">{it.due}까지</span>}</p>
                  <p className="mt-1 text-[12.5px] text-gray-700 leading-relaxed">{it.why}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
