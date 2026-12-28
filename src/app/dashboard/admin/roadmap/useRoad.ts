"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyOp, normalize, OpError, type Op, type Road } from "@/lib/teamroad";

export type SendResult = { ok: true; added?: string } | { ok: false; error: string };
export type Send = (op: Op) => Promise<SendResult>;

/**
 * 로드맵 읽기 · 고치기. 다른 사람이 고친 것은 몇 초 안에 따라온다(보고 있을 때만 다시 읽는다).
 * 고치면 화면을 먼저 바꾸고 서버에 보낸다. 서버가 거절하면 서버의 지금 값으로 돌아간다.
 * 보내는 순서를 지킨다 — 막대를 두 번 옮기면 두 번째 것이 뒤에 도착해야 한다.
 */
export function useRoad(every = 8000) {
  const [road, setRoad] = useState<Road | null>(null);
  const [state, setState] = useState<"load" | "ok" | "off" | "down">("load");
  const [asWho, setAs] = useState("");
  const cur = useRef<Road | null>(null), queue = useRef<Promise<unknown>>(Promise.resolve());
  /** 보내는 중인 것 수 · 고친 횟수 — 그 전에 떠난 읽기 답은 버린다 */
  const busy = useRef(0), stamp = useRef(0), hold = useRef(false);
  const url = asWho ? `/api/teamroad?as=${encodeURIComponent(asWho)}` : "/api/teamroad";
  const urlRef = useRef(url); urlRef.current = url;

  const show = useCallback((r: Road | null) => { cur.current = r; setRoad(r); }, []);
  const read = useCallback(async () => {
    if (busy.current || hold.current) return;
    const at = stamp.current, from = urlRef.current;
    try {
      const res = await fetch(from, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as { road?: Road } | null;
      if (at !== stamp.current || busy.current || hold.current || from !== urlRef.current) return;
      const r = res.ok ? normalize(body?.road ?? null) : null;
      if (r) { if (r.rev !== cur.current?.rev || !cur.current || r.me.name !== cur.current.me.name || JSON.stringify(r) !== JSON.stringify(cur.current)) show(r); setState("ok"); }
      // 404 = 백엔드에 아직 길이 없음, 503 = 열쇠가 아직 없음. 한 번 읽은 뒤의 끊김은 읽은 것을 그대로 둔다
      else if (!cur.current) setState(res.status === 404 || res.status === 503 ? "off" : "down");
      else setState("down");
    } catch { if (at === stamp.current) setState("down"); }
  }, [show]);

  useEffect(() => {
    void read();
    const t = window.setInterval(() => { if (!document.hidden) void read(); }, every);
    const back = () => { if (!document.hidden) void read(); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [read, every, url]);

  const send = useCallback<Send>((op) => {
    const base = cur.current;
    if (!base) return Promise.resolve({ ok: false, error: "아직 읽는 중입니다." });
    try { show(applyOp(base, op).road); } catch (e) {
      if (e instanceof OpError) return Promise.resolve({ ok: false, error: e.message });
      throw e;
    }
    stamp.current++; busy.current++;
    const run = queue.current.then(async (): Promise<SendResult> => {
      let out: SendResult, next: Road | null = null;
      try {
        const res = await fetch(urlRef.current, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(op) });
        const b = (await res.json().catch(() => null)) as { road?: Road; added?: string; detail?: string } | null;
        next = normalize(b?.road ?? null);
        out = res.ok ? { ok: true, added: b?.added } : { ok: false, error: b?.detail || "고치지 못했습니다. 잠시 뒤 다시 해 주세요." };
      } catch { out = { ok: false, error: "연결이 끊겨 고치지 못했습니다. 다시 해 주세요." }; }
      busy.current--; stamp.current++;
      // 뒤에 보낼 것이 남았으면 그 답으로 그린다. 다만 거절된 것은 바로 거둔다
      if (next && !busy.current) show(next);
      else if (!busy.current) { if (!out.ok) show(base); void read(); }
      return out;
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, [read, show]);

  /** 끌고 있는 동안에는 새로 읽은 것으로 바꾸지 않는다 */
  const freeze = useCallback((on: boolean) => { hold.current = on; }, []);
  return { road, state, send, freeze, asWho, setAs, reload: read };
}
