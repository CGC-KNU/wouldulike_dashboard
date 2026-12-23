"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CommunicationSide } from "./routes";
import type { CommunicationApi } from "./types";

export class CommunicationError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
let csrf: { token: string; session: string; at: number } | null = null;
async function csrfToken() {
  if (csrf && Date.now() - csrf.at < 45 * 60 * 1000) return csrf.token;
  const response = await fetch("/api/partner-communication/csrf", { cache: "no-store", credentials: "same-origin" });
  const data = await response.json();
  if (!response.ok) throw new CommunicationError(response.status, data.code ?? "authentication_required", data.detail ?? "로그인이 필요합니다.");
  csrf = { token: data.token, session: data.session, at: Date.now() };
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("partner.communication.pending:") && !key.startsWith(`partner.communication.pending:${data.session}:`)) sessionStorage.removeItem(key); } catch { /* Receipts still remain on the server. */ }
  return data.token as string;
}
export function useCommunicationApi(side: CommunicationSide, restaurantId?: string | number | null): CommunicationApi {
  return useCallback(async <T,>(path: string, method = "GET", body?: unknown, commandKey?: string, signal?: AbortSignal): Promise<T> => {
    const [resource, search = ""] = path.split("?");
    const params = new URLSearchParams(search);
    if (restaurantId != null && restaurantId !== "") params.set("restaurant_id", String(restaurantId));
    const url = `/api/partner-communication/${side}/${resource}${params.size ? `?${params}` : ""}`;
    async function perform(retry = true): Promise<T> {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (method !== "GET") headers["X-CSRF-Token"] = await csrfToken();
      if (commandKey) headers["Idempotency-Key"] = commandKey;
      const operation = resource === "groups" ? "group.create" : resource.startsWith("groups/") ? resource.endsWith("/delete") ? "group.delete" : "group.save" : resource === "notices" ? "notice.create" : resource.startsWith("notices/") ? resource.endsWith("/publish") ? "notice.publish" : "notice.save" : resource === "inquiries" ? "inquiry.create" : resource.endsWith("/review") ? "inquiry.review" : resource.endsWith("/messages") ? side === "admin" ? "inquiry.reply" : "inquiry.message" : null;
      const receiptKey = commandKey && operation && csrf?.session ? `partner.communication.pending:${csrf.session}:${side}:${restaurantId ?? "current"}:${commandKey}` : null;
      if (receiptKey) try { sessionStorage.setItem(receiptKey, JSON.stringify({ key: commandKey, operation, at: Date.now() })); } catch { /* Storage can be disabled. */ }
      const response = await fetch(url, { method, headers, credentials: "same-origin", cache: "no-store", signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (response.status === 204) return undefined as T;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (retry && data.code === "csrf_failed") { csrf = null; return perform(false); }
        if (receiptKey && response.status < 500) try { sessionStorage.removeItem(receiptKey); } catch { /* optional */ }
        throw new CommunicationError(response.status, data.code ?? "request_failed", data.detail ?? "요청을 처리하지 못했습니다.");
      }
      if (receiptKey) try { sessionStorage.removeItem(receiptKey); } catch { /* optional */ }
      return data as T;
    }
    return perform();
  }, [side, restaurantId]);
}

export async function recoverCommands(api: CommunicationApi, side: CommunicationSide, restaurantId?: string | null): Promise<{ resourceId: string; tab: "notices" | "inquiries" }[]> {
  await csrfToken();
  const found: { resourceId: string; tab: "notices" | "inquiries" }[] = [];
  try {
    const prefix = `partner.communication.pending:${csrf?.session}:${side}:${restaurantId ?? "current"}:`;
    for (const key of Object.keys(sessionStorage).filter(key => key.startsWith(prefix)).slice(-5)) {
      const pending = JSON.parse(sessionStorage.getItem(key) ?? "{}");
      if (Date.now() - pending.at > 86400000) { sessionStorage.removeItem(key); continue; }
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await api<{ item: { resource_id: string } }>(`commands/${pending.key}?operation=${encodeURIComponent(pending.operation)}`);
          found.push({ resourceId: pending.operation.startsWith("group.") ? "" : result.item.resource_id, tab: pending.operation.startsWith("notice.") || pending.operation.startsWith("group.") ? "notices" : "inquiries" });
          sessionStorage.removeItem(key); break;
        } catch (error) {
          if (!(error instanceof CommunicationError) || error.status !== 404) throw error;
          if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
    }
  } catch { /* Unknown outcomes can still be checked in the saved list; never resend blindly. */ }
  return found;
}

export function useQuery<T>(api: CommunicationApi, path: string | null, interval = 30000) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ path: string | null; api: CommunicationApi; data?: T; error?: string; loading: boolean }>({ path: null, api, loading: true });
  useEffect(() => {
    if (path === null) return;
    let alive = true, running = false;
    let controller: AbortController | null = null;
    let failures = 0;
    let nextAttempt = 0;
    const refresh = async () => {
      if (running || document.hidden || Date.now() < nextAttempt) return;
      running = true;
      controller = new AbortController();
      try {
        const data = await api<T>(path, "GET", undefined, undefined, controller.signal);
        if (alive) { setState({ path, api, data, loading: false }); failures = 0; }
      } catch (error) {
        if (alive && !controller.signal.aborted) {
          const revoked = error instanceof CommunicationError && [401, 403, 404].includes(error.status);
          setState(old => ({ path, api, data: !revoked && old.path === path && old.api === api ? old.data : undefined, error: error instanceof Error ? error.message : "연결을 확인해 주세요.", loading: false }));
          failures++;
          nextAttempt = Date.now() + Math.min(60000, 5000 * 2 ** (failures - 1));
        }
      } finally { running = false; }
    };
    void refresh();
    const focus = () => { nextAttempt = 0; void refresh(); };
    const timer = setInterval(() => void refresh(), interval);
    window.addEventListener("focus", focus); window.addEventListener("online", focus); document.addEventListener("visibilitychange", focus);
    return () => { alive = false; controller?.abort(); clearInterval(timer); window.removeEventListener("focus", focus); window.removeEventListener("online", focus); document.removeEventListener("visibilitychange", focus); };
  }, [api, path, interval, revision]);
  const current = state.path === path && state.api === api ? state : { data: undefined, error: undefined, loading: true };
  return { ...current, reload: useCallback(() => setRevision(x => x + 1), []) };
}

export function useCommand(api: CommunicationApi) {
  const command = useRef<{ fingerprint: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const execute = async <T,>(path: string, method: string, body: unknown): Promise<T | undefined> => {
    if (running.current) return;
    running.current = true; setBusy(true); setError("");
    const fingerprint = JSON.stringify([path, method, body]);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const result = await api<T>(path, method, body, command.current.key);
      command.current = null;
      return result;
    } catch (failure) { setError(failure instanceof Error ? failure.message : "연결을 확인한 뒤 같은 내용으로 다시 시도해 주세요."); return undefined; }
    finally { running.current = false; setBusy(false); }
  };
  return { execute, busy, error, clearError: () => setError("") };
}

export function useDebounced(value: string, ms = 300) {
  const [result, setResult] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setResult(value), ms); return () => clearTimeout(timer); }, [value, ms]);
  return result;
}
