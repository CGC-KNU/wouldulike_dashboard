"use client";

import { useEffect, useRef, useState } from "react";
import { IconChevronDown, IconMapPin } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { Explorer } from "./Explorer";
import { SIDO_BY_CODE, ZONE_OF, type Coverage, type Path } from "./geo";

/**
 * 범위 막대(1211) — 「넓게 잡고 좁혀 가기」. 전국 → 지역 → 학교 → 학과 를 칩 한 줄로.
 *   첫 줄: 전국 · 데이터가 있는 지역(많은 순 둘) · 빠른 선택 학교 · 「다른 지역 · 학교」(전체 탐색기 · 시도 커버리지 펼침)
 *   학교를 고르면 둘째 줄에 단과대 · 학과.
 * 시도 커버리지 · 학교 목록은 운영 도구라 접어 둔다(Explorer 를 그대로 띄운다).
 */

const REGION_CHIPS = 2;

function Chip({ on, dashed, children, onClick, title }: { on: boolean; dashed?: boolean; children: React.ReactNode; onClick: () => void; title?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title}
      className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold transition-colors ${focusRing} ${on
        ? "bg-navy text-white shadow-[0_6px_16px_-10px_rgba(5,0,114,0.8)] [:root[data-theme=dark]_&]:bg-[#3B3DB0]"
        : dashed ? "border border-dashed border-gray-300 text-gray-500 hover:border-gray-400 hover:text-gray-800"
          : "border border-gray-200 bg-white text-gray-800 hover:border-navy/30 hover:text-navy"}`}>
      {children}
    </button>
  );
}
const N = ({ n, on }: { n: number | string; on: boolean }) => <span className={`tabular-nums text-[12px] font-semibold ${on ? "text-white/75" : "text-gray-400"}`}>{n}</span>;

export function ScopeBar({ cov, path, total, unitList, schoolName, student, onStudent, onPath, onNational, nationalOn }: {
  cov: Coverage;
  path: Path;
  /** 전국(경로 없음)일 때 줄 수 */
  total: number;
  unitList: { key: string; name: string; n: number }[];
  schoolName?: string;
  student: boolean;
  onStudent: (v: boolean) => void;
  onPath: (p: Path) => void;
  onNational: () => void;
  nationalOn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const isRoot = !path.region && !path.school && !path.unit;
  const regions = cov.regions.filter((r) => r.n > 0).sort((a, b) => b.n - a.n).slice(0, REGION_CHIPS);
  // 지금 고른 지역이 칩에 없으면 하나 더 단다(다른 지역 · 학교에서 고른 것)
  if (path.region && !regions.some((r) => r.code === path.region)) {
    const r = cov.regions.find((x) => x.code === path.region);
    regions.push(r ?? { code: path.region, n: 0, sources: null });
  }
  const pinned = cov.schools.filter((s) => s.pinned);
  const picked = path.school && !pinned.some((s) => s.key === path.school) ? cov.schools.find((s) => s.key === path.school) : undefined;
  const schools = picked ? [...pinned, picked] : pinned;
  const go = (p: Path) => { onPath(p); setOpen(false); };

  return (
    <div ref={box} className="relative mb-4 rounded-[16px] border border-gray-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] font-extrabold tracking-[0.02em] text-gray-400">
          <IconMapPin size={15} stroke={2.2} aria-hidden="true" />어디 학생에게
        </span>
        <div role="group" aria-label="범위" className="flex flex-wrap items-center gap-1.5">
          <Chip on={isRoot && !nationalOn} onClick={() => go({ region: null, school: null, unit: null })}>전국<N n={total} on={isRoot && !nationalOn} /></Chip>
          {regions.map((r) => {
            const on = path.region === r.code && !path.school;
            const zone = ZONE_OF[r.code] === "daegyeong";
            return (
              <Chip key={r.code} on={on} dashed={r.n === 0} onClick={() => go({ region: r.code, school: null, unit: null })}
                title={zone ? "대구경북 권역 · 경산 · 상주 캠퍼스 포함" : SIDO_BY_CODE[r.code]?.name}>
                {SIDO_BY_CODE[r.code]?.short ?? r.code}{zone && <span className={`text-[11px] font-semibold ${on ? "text-white/75" : "text-gray-400"}`}>권역</span>}<N n={r.n} on={on} />
              </Chip>
            );
          })}
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-gray-200" />
          {schools.map((s) => {
            const on = path.school === s.key;
            return (
              <Chip key={s.key} on={on} dashed={s.n === 0} onClick={() => go({ region: s.region, school: s.key, unit: null })}
                title={s.n === 0 ? (s.sources ? "출처는 있고 수집 중" : "출처 없음") : undefined}>
                {s.name}<N n={s.n === 0 ? (s.sources ? "수집 중" : "출처 없음") : s.n} on={on} />
              </Chip>
            );
          })}
          <button ref={btn} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="hub-explorer"
            className={`inline-flex h-9 items-center gap-1 rounded-full px-3 text-[12.5px] font-bold text-navy hover:bg-navy/[0.06] ${focusRing}`}>
            다른 지역 · 학교<IconChevronDown size={14} stroke={2.4} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
        {!isRoot && (
          <label className="ml-auto inline-flex cursor-pointer select-none items-center gap-2 text-[12px] text-gray-600" title="그 학교 · 지역 학생이 앱에서 함께 보게 될 위층(전국 공통 · 시도 · 캠퍼스)을 더합니다">
            <input type="checkbox" className="peer sr-only" checked={student} onChange={(e) => onStudent(e.target.checked)} />
            <span aria-hidden="true" className="relative h-[18px] w-8 rounded-full bg-gray-200 transition-colors peer-checked:bg-navy peer-focus-visible:ring-2 peer-focus-visible:ring-periwinkle/50 after:absolute after:left-[2px] after:top-[2px] after:h-[14px] after:w-[14px] after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-[14px] [:root[data-theme=dark]_&]:peer-checked:bg-[#5B5EDB]" />
            학생 시점 · 위층 포함
          </label>
        )}
      </div>

      {path.school && unitList.length > 0 && (
        <div role="group" aria-label={`${schoolName ?? "학교"} 안`} className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-dashed border-gray-200 pt-2.5">
          <span className="mr-1 text-[11.5px] font-bold text-gray-400">{schoolName} 안</span>
          <button type="button" onClick={() => go({ ...path, unit: null })} aria-pressed={!path.unit}
            className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${focusRing} ${!path.unit ? "bg-navy/[0.08] text-navy" : "text-gray-600 hover:bg-gray-100"}`}>학교 전체</button>
          {unitList.map((u) => (
            <button key={u.key} type="button" onClick={() => go({ ...path, unit: path.unit === u.key ? null : u.key })} aria-pressed={path.unit === u.key}
              className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${focusRing} ${path.unit === u.key ? "bg-navy/[0.08] text-navy" : "text-gray-600 hover:bg-gray-100"}`}>
              {u.name}<span className="ml-1 tabular-nums opacity-60">{u.n}</span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div id="hub-explorer" className="absolute left-3 top-[calc(100%+6px)] z-30 w-[min(340px,calc(100vw-48px))] max-h-[72vh] overflow-auto rounded-[16px] shadow-[0_24px_60px_-24px_rgba(5,0,114,0.45)]">
          <div>
            <Explorer cov={cov} path={path} unitList={unitList} onPath={go} nationalOn={nationalOn} onNational={() => { onNational(); setOpen(false); }} />
          </div>
        </div>
      )}
    </div>
  );
}
