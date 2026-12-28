"use client";

import { useEffect, useState } from "react";
import { doneToday, type DoneRow } from "@/lib/draft/doneLog";
import { fetchJson } from "./fetchJson";
import { todayLocal } from "./ui";

/** 오늘 누가 무엇을 끝냈나 — 함께 보는 매장 일이라 사라진 까닭을 알 수 있어야 한다. `stamp` 가 바뀌면(목록을 다시 읽으면) 같이 다시 읽는다 */
export default function DoneToday({ stamp }: { stamp: unknown }) {
  const [rows, setRows] = useState<DoneRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    if (stamp) void fetchJson<{ activities: DoneRow[] }>("/api/astro/activities?done=1", { fresh: true }).then((d) => { if (alive && d) setRows(d.activities); });
    return () => { alive = false; };
  }, [stamp]);
  const list = rows ? doneToday(rows, todayLocal()) : [];
  if (!list.length) return null;
  return <p className="mt-3 text-[13px] text-gray-600">오늘 끝낸 매장 일: {list.map((x) => `${x.who} ${x.label} ${x.n}곳`).join(", ")}</p>;
}
