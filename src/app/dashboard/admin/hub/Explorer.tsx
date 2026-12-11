"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { IconChevronRight, IconSearch, IconX } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { SIDO_BY_CODE, sidoName, type Coverage, type Path, type SchoolStat } from "./geo";

/**
 * 허브 범위 탐색기(1211 전국판) — 전국 → 시도 → 학교 → 학과 로 좁혀 들어간다.
 *   학교 검색 · 빠른 선택(대구 3대학) · 시도 커버리지 격자(출처 없는 곳까지) · 학교 목록 · 학교 안 단위.
 * 시도 · 학교는 데이터(와 geo)에서 만들고 건수 순. 0건은 흐리게 두거나 「더 보기」로 접는다.
 */

const SEC = "text-[11px] font-bold tracking-[0.04em] text-gray-400";
const SCHOOLS_SHOWN = 6;

/** 칸 진하기 — 가장 많은 시도 대비 네 단계. 남색 통칠은 쓰지 않는다(한 칸만 튀지 않게) */
function heat(n: number, max: number) {
  const r = max ? n / max : 0;
  if (r >= 0.66) return "bg-navy/[0.14] text-navy border-navy/20 [:root[data-theme=dark]_&]:bg-[rgb(99_102_224/0.36)]";
  if (r >= 0.33) return "bg-navy/[0.10] text-navy border-transparent [:root[data-theme=dark]_&]:bg-[rgb(99_102_224/0.26)]";
  if (r >= 0.1) return "bg-navy/[0.07] text-navy border-transparent [:root[data-theme=dark]_&]:bg-[rgb(99_102_224/0.18)]";
  return "bg-navy/[0.04] text-navy border-transparent [:root[data-theme=dark]_&]:bg-[rgb(99_102_224/0.12)]";
}

/** 0건일 때 — 출처가 있으면 「수집 중」, 없거나 모르면 「출처 없음」 */
const emptyLabel = (sources: number | null) => (sources && sources > 0 ? "수집 중" : "출처 없음");

export function Explorer({ cov, path, nationalOn, unitList, onPath, onNational }: {
  cov: Coverage;
  path: Path;
  /** 「전국 공통」 층만 보는 중 */
  nationalOn: boolean;
  unitList: { key: string; name: string; n: number }[];
  onPath: (p: Path) => void;
  onNational: () => void;
}) {
  const [q, setQ] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [moreSchools, setMoreSchools] = useState(false);
  const pinned = cov.schools.filter((s) => s.pinned);
  const maxR = Math.max(0, ...cov.regions.map((r) => r.n));
  const filled = cov.regions.filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const empty = cov.regions.filter((r) => r.n === 0);

  /** 학교를 고르면 입력칸 포커스를 푼다 — 검수 대기 단축키(J/K)가 바로 먹게 */
  const pickSchool = (s: SchoolStat) => { onPath({ region: s.region, school: s.key, unit: null }); setQ(""); setListOpen(false); inputRef.current?.blur(); };

  const hits = useMemo(() => {
    const t = q.replace(/\s+/g, "");
    if (!t) return [];
    return cov.schools.filter((s) => [s.name, ...s.aliases].some((a) => a.replace(/\s+/g, "").toUpperCase().includes(t.toUpperCase()))).sort((a, b) => b.n - a.n).slice(0, 8);
  }, [q, cov.schools]);
  useEffect(() => { setActive(0); }, [q]);
  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!listOpen) return;
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setListOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [listOpen]);
  const expanded = listOpen && q.trim().length > 0;

  const inRegion = cov.schools.filter((s) => !path.region || s.region === path.region);
  const withData = inRegion.filter((s) => s.n > 0);
  const zero = inRegion.filter((s) => s.n === 0 && !s.pinned);
  const shown = moreSchools ? [...withData, ...zero] : withData.slice(0, SCHOOLS_SHOWN);
  const hidden = withData.length + zero.length - shown.length;
  const maxS = Math.max(1, ...withData.map((s) => s.n));

  return (
    <nav aria-label="범위" className="flex flex-col gap-4 rounded-[16px] border border-gray-200 bg-white p-4">
      {/* 학교 검색 — 전국 학교가 늘어나도 바로 찾게 */}
      <div ref={boxRef} className="relative">
        <label htmlFor="hub-school-q" className="sr-only">학교 검색</label>
        <IconSearch size={15} stroke={2} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input ref={inputRef} id="hub-school-q" value={q} placeholder="학교 검색" autoComplete="off"
          role="combobox" aria-expanded={expanded} aria-controls="hub-school-list" aria-autocomplete="list"
          aria-activedescendant={expanded && hits[active] ? `hub-school-opt-${active}` : undefined}
          onChange={(e) => { setQ(e.target.value); setListOpen(true); }} onFocus={() => setListOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault(); setListOpen(true);
              if (hits.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
            } else if (e.key === "Enter" && expanded && hits[active]) { e.preventDefault(); pickSchool(hits[active]); }
            else if (e.key === "Escape") { if (expanded) setListOpen(false); else { setQ(""); inputRef.current?.blur(); } }
          }}
          className={`h-9 w-full rounded-[10px] border border-gray-200 bg-gray-50 pl-8 pr-8 text-[13px] text-gray-900 placeholder:text-gray-400 ${focusRing}`} />
        {q && (
          <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="검색 지우기" className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-700 ${focusRing}`}>
            <IconX size={14} stroke={2.2} aria-hidden="true" />
          </button>
        )}
        {expanded && (
          <ul id="hub-school-list" role="listbox" aria-label="학교 검색 결과" className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-72 overflow-auto rounded-[12px] border border-gray-200 bg-white p-1 shadow-[0_12px_32px_-12px_rgba(5,0,114,0.28)]">
            {hits.length ? hits.map((s, i) => (
              <li key={s.key} id={`hub-school-opt-${i}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()} onClick={() => pickSchool(s)} onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[13px] ${i === active ? "bg-navy/[0.06]" : ""}`}>
                <span className="font-semibold text-gray-900">{s.name}</span>
                <span className="text-[11.5px] text-gray-400">{sidoName(s.region)}</span>
                <Count n={s.n} sources={s.sources} />
              </li>
            )) : <li role="option" aria-selected={false} aria-disabled="true" className="px-2.5 py-2 text-[12.5px] text-gray-500">검색 결과 없음</li>}
          </ul>
        )}
      </div>

      {/* 빠른 선택 — 대구 3대학 */}
      <section aria-labelledby="hub-pin">
        <h3 id="hub-pin" className={`${SEC} mb-2`}>빠른 선택</h3>
        <div className="grid grid-cols-3 gap-1.5">
          {pinned.map((s) => {
            const on = path.school === s.key;
            const none = s.n === 0;
            return (
              <button key={s.key} type="button" onClick={() => pickSchool(s)} aria-pressed={on}
                className={`flex flex-col items-start rounded-[10px] border px-2.5 py-2 text-left transition-colors ${focusRing} ${on
                  ? "border-navy/40 bg-navy/[0.06] ring-1 ring-navy/20"
                  : none ? "border-dashed border-gray-300 hover:border-gray-400" : "border-gray-200 hover:border-navy/30"}`}>
                <span className={`text-[13px] font-bold ${none ? "text-gray-500" : "text-gray-900"}`}>{s.name}</span>
                <span className={`mt-0.5 text-[11px] tabular-nums ${none ? "text-gray-400" : "font-semibold text-navy"}`}>{none ? emptyLabel(s.sources) : `${s.n}건`}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 시도 커버리지 — 지도 대신 건수 순 격자. 비어 있는 시도는 아래 작은 칩으로 한눈에 */}
      <section aria-labelledby="hub-cov">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 id="hub-cov" className={SEC}>시도 커버리지</h3>
          <span className="text-[11px] tabular-nums text-gray-400">17곳 중 <b className="font-bold text-gray-700">{filled.length}</b>곳 채움</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <Tile label="전국 공통" n={cov.national} on={nationalOn} cls="bg-gray-100 text-gray-800 border-transparent" onClick={onNational}
            title={cov.nationalSources != null ? `전국 출처 ${cov.nationalSources}곳` : undefined} />
          {filled.map((r) => (
            <Tile key={r.code} label={SIDO_BY_CODE[r.code].short} n={r.n} on={path.region === r.code && !path.school} cls={heat(r.n, maxR)}
              onClick={() => onPath({ region: r.code, school: null, unit: null })} />
          ))}
        </div>
        {empty.length > 0 && (
          <div className="mt-2.5">
            <p className="mb-1.5 text-[11px] text-gray-400">아직 비어 있음 {empty.length}곳</p>
            <div className="flex flex-wrap gap-1">
              {empty.map((r) => {
                const on = path.region === r.code;
                return (
                  <button key={r.code} type="button" onClick={() => onPath({ region: r.code, school: null, unit: null })} aria-pressed={on}
                    title={`${SIDO_BY_CODE[r.code].name} · ${emptyLabel(r.sources)}`}
                    className={`rounded-[6px] border border-dashed px-1.5 py-0.5 text-[11px] ${focusRing} ${on ? "border-navy/50 text-navy" : r.sources ? "border-gray-300 text-gray-600" : "border-gray-200 text-gray-400 hover:text-gray-600"}`}>
                    {SIDO_BY_CODE[r.code].short}{r.sources ? <span className="ml-1 text-[10px]">수집 중</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 학교 — 고른 시도 안, 없으면 전국 */}
      <section aria-labelledby="hub-sch">
        <div className="mb-1.5 flex items-baseline justify-between">
          <h3 id="hub-sch" className={SEC}>학교{path.region ? ` · ${sidoName(path.region)}` : " · 전국"}</h3>
          <span className="text-[11px] tabular-nums text-gray-400">{withData.length}곳</span>
        </div>
        {shown.length ? (
          <ul className="flex flex-col">
            {shown.map((s) => (
              <li key={s.key}>
                <Bar label={s.name} sub={path.region ? undefined : sidoName(s.region)} n={s.n} max={maxS} on={path.school === s.key} empty={s.n === 0 ? emptyLabel(s.sources) : undefined}
                  onClick={() => pickSchool(s)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-[10px] bg-gray-50 px-3 py-2.5 text-[12px] leading-relaxed text-gray-500">{path.region ? `${sidoName(path.region)}에는` : "아직"} 학교 출처가 없습니다. 학생회 · 학교 계정을 sources 에 넣으면 다음 바퀴부터 채워집니다.</p>
        )}
        {hidden > 0 && (
          <button type="button" onClick={() => setMoreSchools(true)} className={`mt-1 w-full rounded-[8px] py-1.5 text-[12px] font-semibold text-gray-500 hover:bg-gray-50 hover:text-gray-800 ${focusRing}`}>
            더 보기 {hidden}곳
          </button>
        )}
        {moreSchools && zero.length + withData.length > SCHOOLS_SHOWN && (
          <button type="button" onClick={() => setMoreSchools(false)} className={`mt-1 w-full rounded-[8px] py-1.5 text-[12px] font-semibold text-gray-500 hover:bg-gray-50 hover:text-gray-800 ${focusRing}`}>
            접기
          </button>
        )}
      </section>

      {/* 학교 안 — 단과대 · 학과 · 학생회 */}
      {path.school && unitList.length > 0 && (
        <section aria-labelledby="hub-unit">
          <h3 id="hub-unit" className={`${SEC} mb-1.5`}>단과대 · 학과</h3>
          <ul className="flex flex-col">
            {unitList.map((u) => (
              <li key={u.key}>
                <Bar label={u.name} n={u.n} max={Math.max(1, ...unitList.map((x) => x.n))} on={path.unit === u.key}
                  onClick={() => onPath({ ...path, unit: path.unit === u.key ? null : u.key })} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  );
}

function Count({ n, sources }: { n: number; sources: number | null }) {
  return n > 0
    ? <span className="ml-auto text-[12px] font-semibold tabular-nums text-navy">{n}건</span>
    : <span className="ml-auto text-[11px] text-gray-400">{emptyLabel(sources)}</span>;
}

function Tile({ label, n, cls, on, title, onClick }: { label: string; n: number; cls: string; on: boolean; title?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title}
      className={`flex min-h-[48px] flex-col justify-between rounded-[9px] border px-2 py-1.5 text-left transition-[transform,box-shadow] duration-150 hover:-translate-y-px ${focusRing} ${cls} ${on ? "ring-2 ring-periwinkle ring-offset-1" : ""}`}>
      <span className="text-[11.5px] font-semibold opacity-80">{label}</span>
      <span className="text-[15px] font-extrabold leading-none tabular-nums tracking-[-0.02em]">{n}</span>
    </button>
  );
}

function Bar({ label, sub, n, max, on, empty, onClick }: { label: string; sub?: string; n: number; max: number; on: boolean; empty?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`group relative flex w-full items-center gap-2 overflow-hidden rounded-[8px] px-2 py-1.5 text-left ${focusRing} ${on ? "bg-navy/[0.06]" : "hover:bg-gray-50"}`}>
      {/* 건수 막대 — 글자 뒤 옅은 띠 */}
      {n > 0 && <span aria-hidden="true" className="absolute inset-y-1 left-0 rounded-r-[4px] bg-navy/[0.05] [:root[data-theme=dark]_&]:bg-[rgb(99_102_224/0.12)]" style={{ width: `${Math.max(6, (n / max) * 100)}%` }} />}
      <span className={`relative min-w-0 flex-1 truncate text-[13px] ${on ? "font-bold text-navy" : empty ? "text-gray-400" : "font-medium text-gray-800"}`}>
        {label}{sub && <span className="ml-1.5 text-[11px] font-normal text-gray-400">{sub}</span>}
      </span>
      <span className={`relative shrink-0 tabular-nums ${empty ? "text-[11px] text-gray-400" : "text-[12px] font-semibold text-gray-600"}`}>{empty ?? n}</span>
      <IconChevronRight size={14} stroke={2.2} aria-hidden="true" className={`relative shrink-0 ${on ? "text-navy" : "text-gray-300 group-hover:text-gray-500"}`} />
    </button>
  );
}

/** 지금 고른 경로 — 전국 › 대구 › 경북대 › IT대학. 앞 마디를 누르면 그 층으로 올라간다 */
export function Crumbs({ path, schoolName, unitName, onPath }: { path: Path; schoolName?: string; unitName?: string; onPath: (p: Path) => void }) {
  const segs: { label: string; p: Path }[] = [{ label: "전국", p: { region: null, school: null, unit: null } }];
  if (path.region) segs.push({ label: sidoName(path.region), p: { region: path.region, school: null, unit: null } });
  if (path.school) segs.push({ label: schoolName ?? path.school, p: { region: path.region, school: path.school, unit: null } });
  if (path.unit) segs.push({ label: unitName ?? path.unit, p: path });
  return (
    <ol aria-label="지금 범위" className="flex min-w-0 flex-wrap items-center gap-1 text-[13px]">
      {segs.map((s, i) => {
        const last = i === segs.length - 1;
        return (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <IconChevronRight size={13} stroke={2.4} aria-hidden="true" className="text-gray-300" />}
            {last
              ? <span aria-current="page" className="font-bold text-gray-900">{s.label}</span>
              : <button type="button" onClick={() => onPath(s.p)} className={`rounded-[6px] px-1 font-medium text-gray-500 hover:text-navy ${focusRing}`}>{s.label}</button>}
          </li>
        );
      })}
    </ol>
  );
}
