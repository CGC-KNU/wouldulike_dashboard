/**
 * Probe 에이전트 「맡긴 일」 — 모양 · 문구 · 요청 검사 (화면과 라우트가 같이 쓴다).
 *
 * 백엔드(probe/agent_api.py)가 정본이다. 여기서는 받은 값을 사람이 읽을 말로 바꾸고,
 * 라우트가 넘길 칸만 고른다. 브라우저 · 서버 어디서나 돌게 순수 함수만 둔다.
 */

/* ═══════════ 모양 ═══════════ */

export type JobKind = "research" | "code";
export type JobRepo = "backend" | "dashboard";
export type JobState = "queued" | "running" | "waiting_limit" | "awaiting_approval" | "done" | "blocked" | "failed" | "canceled";
export type ApprovalState = "pending" | "approved" | "executing" | "executed" | "failed" | "unknown" | "declined" | "expired";

export interface AgentLink { label: string; url: string }
export interface AgentJob {
  n: number;
  source: "dm" | "satellite" | "mac" | "auto";
  kind: JobKind;
  repo: JobRepo | null;
  title: string;
  ask: string;
  state: JobState;
  attempt: number;
  not_before: string | null;
  cancel_requested: boolean;
  progress: string;
  result: { summary: string; detail: string; links: AgentLink[] } | null;
  error: { code: string; message: string } | null;
  approvals: number[];
  parent: number | null;
  dm_failed: boolean;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}
export interface AgentApproval {
  a: number;
  job: number;
  type: string;
  payload_json: string;
  payload_hash: string;
  state: ApprovalState;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  decided_via: "dm" | "satellite" | null;
  executed_at: string | null;
  result: { code: string; message: string; url: string | null } | null;
}
export interface AgentRunner {
  status: string;
  last_seen_at: string | null;
  limited_until: string | null;
  running_job: number | null;
  runs_today: number;
  app_version: string;
}
export interface AgentBrief {
  date: string;
  items: { title: string; why: string; due: string | null }[];
  suggestion: { title: string; why: string; ask: string } | null;
}
export interface AgentOn {
  enabled: true;
  paused: boolean;
  runner: AgentRunner;
  jobs: AgentJob[];
  approvals: AgentApproval[];
  brief: AgentBrief | null;
}
export type AgentDoc = { enabled: false } | AgentOn;

export const ASK_MAX = 4000;

/** 모양이 다르면 null — 빈 목록으로 그리지 않고 「읽지 못했어요」로 말한다. */
export function readAgentDoc(v: unknown): AgentDoc | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Omit<Partial<AgentOn>, "enabled"> & { enabled?: unknown };
  if (d.enabled === false) return { enabled: false };
  if (d.enabled !== true || !d.runner || !Array.isArray(d.jobs) || !Array.isArray(d.approvals)) return null;
  return { ...d, enabled: true, paused: d.paused === true, brief: d.brief ?? null } as AgentOn;
}

/* ═══════════ 문구 ═══════════ */

/** 「12/25 10:00」 — 보이는 곳에서만 한국 시각으로. 오늘이면 시각만 */
export function kst(iso: string | null | undefined, now: number = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "";
  const k = new Date(t + 9 * 3_600_000).toISOString();
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10) === k.slice(0, 10);
  return `${today ? "" : `${+k.slice(5, 7)}/${+k.slice(8, 10)} `}${k.slice(11, 16)}`;
}

export type RunnerTone = "good" | "busy" | "quiet" | "warn";

/** 맥 상태 한 줄. 모르는 값은 괜찮은 척하지 않는다. */
export function runnerLine(runner: AgentRunner, jobs: AgentJob[], now: number = Date.now()): { text: string; tone: RunnerTone } {
  switch (runner.status) {
    case "ok": return { text: "맥이 켜져 있어요", tone: "good" };
    case "running": {
      const n = runner.running_job;
      const progress = jobs.find((j) => j.n === n)?.progress?.trim();
      return { text: `${n ? `#${n} ` : ""}하는 중${progress ? ` · ${progress}` : ""}`, tone: "busy" };
    }
    case "asleep": return { text: "맥이 쉬는 중 · 깨어나면 이어서 해요", tone: "quiet" };
    case "limited": {
      const at = kst(runner.limited_until, now);
      return { text: at ? `Claude 한도 · ${at} 뒤 이어서` : "Claude 한도 · 풀리면 이어서", tone: "warn" };
    }
    case "login_needed": return { text: "맥에서 Claude 로그인이 필요해요", tone: "warn" };
    case "overage_stop": return { text: "추가 요금이 보여 멈췄어요", tone: "warn" };
    case "daily_cap": return { text: "오늘 할 수 있는 만큼 했어요", tone: "quiet" };
    case "never": return { text: "맥 연결 전이에요", tone: "quiet" };
    default: return { text: "맥 상태를 알 수 없어요", tone: "warn" };
  }
}

export const JOB_LABEL: Record<JobState, string> = {
  queued: "대기", running: "하는 중", waiting_limit: "한도 대기", awaiting_approval: "승인 대기",
  done: "끝냄", blocked: "막힘", failed: "못 끝냄", canceled: "취소함",
};
export const APPROVAL_LABEL: Record<ApprovalState, string> = {
  pending: "승인 대기", approved: "승인함", executing: "하는 중", executed: "했어요",
  failed: "하지 못했어요", unknown: "확인 필요", declined: "거절함", expired: "시간 지남",
};
export const KIND_LABEL: Record<JobKind, string> = { research: "조사", code: "코드" };
export const REPO_LABEL: Record<JobRepo, string> = { backend: "백엔드", dashboard: "대시보드" };

/** 백엔드가 취소를 받는 상태만. 승인을 기다리는 일은 거절로 끝내므로(취소는 409) 단추를 두지 않는다. */
export const canCancel = (j: Pick<AgentJob, "state" | "cancel_requested">): boolean =>
  !j.cancel_requested && (j.state === "queued" || j.state === "waiting_limit" || j.state === "running");

/**
 * 「한 일」 한 줄에 적는 글. 결과와 까닭이 둘 다 있으면(고친 일이 승인 만료로 막힘 등) 둘 다 준다
 * — 결과만 보이면 왜 막혔는지 모른다.
 */
export function jobLines(j: AgentJob, now: number = Date.now()): { line: string; reason: string } {
  const summary = j.result?.summary ?? "";
  const error = j.error?.message ?? "";
  if (summary || error) return { line: summary || error, reason: summary && error !== summary ? error : "" };
  if (j.state === "waiting_limit" && j.not_before) return { line: `${kst(j.not_before, now)} 뒤 이어서 해요`, reason: "" };
  return { line: j.state === "running" ? j.progress : "", reason: "" };
}

const OPEN_APPROVAL: ApprovalState[] = ["pending", "approved", "executing"];
export const isOpenApproval = (a: Pick<AgentApproval, "state">): boolean => OPEN_APPROVAL.includes(a.state);

/** 승인 · 거절을 누른 뒤, 그리고 끝난 승인에 적는 한 줄 */
export function approvalLine(a: AgentApproval): string {
  const merge = a.type === "merge_pr";
  switch (a.state) {
    case "pending": return "승인을 기다려요";
    case "approved": return merge ? "승인했어요 · 맥이 검사를 보고 머지해요" : "승인했어요";
    case "executing": return merge ? "머지하는 중이에요" : "보내는 중이에요";
    case "executed": return merge ? "머지했어요" : "보냈어요";
    case "failed": return `하지 못했어요${a.result?.message ? ` — ${a.result.message}` : ""}`;
    case "unknown": return "갔는지 확인해 주세요";
    case "declined": return "거절했어요";
    case "expired": return "시간이 지나 끝났어요";
    default: return "상태를 알 수 없어요";
  }
}

/* ═══════════ 승인 내용 ═══════════ */

export interface PayloadField { key: string; label: string; value: string; long?: boolean }

const FIELD_LABEL: Record<string, Record<string, string>> = {
  merge_pr: {
    title: "제목", repo: "저장소", pr: "PR 번호", url: "주소", base: "합칠 브랜치", head_sha: "커밋",
    files: "바뀐 파일", additions: "더한 줄", deletions: "지운 줄",
  },
  slack_message: { channel_name: "채널 이름", channel: "채널 ID", thread_ts: "스레드", text: "보낼 글" },
};

const show = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v));

/**
 * payload_json 을 푼 **모든 칸**. 아는 칸은 정한 순서와 한국어 이름으로, 모르는 칸도 빼지 않고 제 이름으로 뒤에 붙인다.
 * 못 풀면 null — 무엇을 승인하는지 못 보이므로 화면이 승인 단추를 막는다.
 */
export function payloadFields(type: string, payloadJson: string): PayloadField[] | null {
  let p: unknown;
  try { p = JSON.parse(payloadJson); } catch { return null; }
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const obj = p as Record<string, unknown>;
  const labels = Object.hasOwn(FIELD_LABEL, type) ? FIELD_LABEL[type] : {};
  const keys = [...Object.keys(labels).filter((k) => Object.hasOwn(obj, k)), ...Object.keys(obj).filter((k) => !Object.hasOwn(labels, k))];
  return keys.map((key) => {
    const v = obj[key];
    if (type === "slack_message" && key === "thread_ts") return { key, label: labels[key], value: v === null ? "없음 · 채널에 새 글로" : `${show(v)} 스레드에 답글로` };
    return { key, label: Object.hasOwn(labels, key) ? labels[key] : key, value: show(v), long: type === "slack_message" && key === "text" };
  });
}

/** https 주소만 링크로 만든다. 아니면 null */
export function httpsUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? x.href : null; } catch { return null; }
}

/* ═══════════ 라우트가 쓰는 검사 ═══════════ */

export type AgentError = { status: number; body: { error: string; detail: string } };
const fail = (status: number, error: string, detail: string): AgentError => ({ status, body: { error, detail } });

/** 주소의 번호 — 숫자 9자리까지만. 아니면 null */
export const agentId = (v: string): string | null => (/^\d{1,9}$/.test(v) ? v : null);
export const NOT_FOUND: AgentError = fail(404, "not_found", "없는 번호예요.");

/**
 * 다른 사이트가 로그인된 브라우저로 승인을 누르게 하는 길을 막는다.
 * Origin 이 있으면 요청 host 와 같아야 하고, JSON 이 아닌 본문(그냥 폼으로 보낼 수 있는 것)은 받지 않는다.
 */
export function postDenied(headers: Headers): AgentError | null {
  const origin = headers.get("origin");
  if (origin !== null) {
    let host: string | null = null;
    try { host = new URL(origin).host; } catch { /* "null" 등 */ }
    if (!host || host !== headers.get("host")?.toLowerCase()) return fail(403, "bad_origin", "다른 곳에서 온 요청이라 받지 않았어요.");
  }
  const type = headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return fail(400, "bad_request", "JSON 요청만 받아요.");
  return null;
}

/** 검사를 통과한 POST 본문에서 정한 칸만 고른다. 본문은 어디에도 찍지 않는다. */
export async function readAgentPost(req: Request, keys: readonly string[]): Promise<{ denied: AgentError } | { body: Record<string, unknown> }> {
  const denied = postDenied(req.headers);
  if (denied) return { denied };
  const raw: unknown = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { denied: fail(400, "bad_request", "요청 내용을 읽지 못했어요.") };
  const src = raw as Record<string, unknown>;
  return { body: Object.fromEntries(keys.filter((k) => Object.hasOwn(src, k)).map((k) => [k, src[k]])) };
}
