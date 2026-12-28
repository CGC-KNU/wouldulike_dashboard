"use client";

import { IconBrandSlack } from "@tabler/icons-react";
import { md, overdue, ST, type Item, type Src } from "@/lib/teamroad";

export function Dot({ x }: { x: Pick<Item, "st"> }) {
  return <span className={`rd-dot ${x.st}`} role="img" aria-label={ST[x.st]} title={ST[x.st]} />;
}
export function People({ who }: { who: string[] }) {
  return who.length
    ? <span className="rd-ppl">{who.slice(0, 3).map((p) => <span key={p} className="rd-av" title={p}>{p.slice(-2)}</span>)}</span>
    : <span className="rd-av no" title="담당 정하기">?</span>;
}
export function SlackLink({ src, label }: { src?: Src | null; label?: string }) {
  if (!src) return null;
  return (
    <a className="rd-slack" href={src.url} target="_blank" rel="noopener noreferrer" title={src.label || "슬랙 글 보기"} aria-label={label ? undefined : `슬랙 글 보기${src.label ? `, ${src.label}` : ""}`}>
      <IconBrandSlack size={16} stroke={1.8} aria-hidden="true" />{label}
    </a>
  );
}
export const until = (x: Pick<Item, "e" | "fix">) => (x.e ? `${md(x.e)}${x.fix ? "" : " 예상"}` : "날짜 정하기");

/** 전체 보기의 한 줄 — 누르면 고치는 칸, 옆에 슬랙 글 */
export function Mini({ x, today, onOpen }: { x: Item; today: string; onOpen: (id: string) => void }) {
  const late = overdue(x, today), warn = x.st === "block" || late;
  return (
    <div className="rd-mi-row">
      <button type="button" className={`rd-mi ${x.st}`} onClick={() => onOpen(x.id)}>
        <Dot x={x} />
        <span>{x.t}
          <small className={warn ? "w" : ""}>{x.who.join(", ") || "담당 정하기"}, {x.st === "block" ? "막힘" : x.st === "done" ? "끝" : until(x)}{late && x.st !== "block" ? ", 날짜 지남" : ""}{x.req ? ", 민열님 부탁" : ""}{x.diff ? ", 슬랙 글과 다름" : ""}</small>
        </span>
      </button>
      <SlackLink src={x.src} />
    </div>
  );
}
