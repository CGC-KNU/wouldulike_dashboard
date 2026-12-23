"use client";

import { useEffect, useState } from "react";
import { IconBulb, IconChartBar } from "@tabler/icons-react";
import { fetchJson } from "./fetchJson";
import { agoLabel } from "./ui";

/**
 * 리브라 제언 — 메인 로드맵 아래 (1121 업무 대시보드에서 옮김, 1216 민열님 「최대한 자주 갱신 — 세틀라이트 / 슬랙 / 리브라 앱 기반」).
 * 리브라 core/advice.py 가 1시간마다(08~24시, 재료가 바뀐 때만) 세틀라이트 현황 · 슬랙 · 원장 · 로드맵을 보고 다시 쓴다.
 * 저장은 백엔드 home:workboard 의 advice — 화면은 읽기만.
 */
interface Advice { title: string; body: string; who?: string[] }
interface Doc { advice?: Advice[]; advice_at?: string }

export default function LibraAdvice() {
  const [doc, setDoc] = useState<Doc | null | undefined>(undefined);
  useEffect(() => { fetchJson<Doc>("/api/workboard").then(setDoc); }, []);
  const advice = doc?.advice ?? [];
  return (
    <div className="mt-3 rounded-[20px] border border-libra/25 bg-[linear-gradient(135deg,rgba(43,190,155,0.07),rgba(127,233,203,0.12))] p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <p className="inline-flex items-center gap-1.5 text-[14px] font-bold text-libra-deep"><IconBulb size={17} stroke={2} aria-hidden="true" />리브라 제언</p>
        {doc?.advice_at && <span className="text-[11px] text-gray-500">{agoLabel(doc.advice_at)} 갱신</span>}
      </div>
      {doc === undefined ? <p className="text-[12.5px] text-gray-500">읽는 중…</p>
        : doc === null ? <p className="text-[12.5px] text-red-600">제언을 읽지 못했습니다 — 새로고침해 주세요.</p>
        : advice.length === 0 ? <p className="text-[12.5px] text-gray-500">아직 제언이 없습니다.</p>
        : (
          <ol className="grid gap-2 md:grid-cols-2">
            {advice.map((a, i) => (
              <li key={i} className="rounded-[14px] bg-white/80 px-3.5 py-3 min-w-0">
                <p className="text-[13.5px] font-bold text-gray-900 flex items-start gap-1.5"><span className="text-libra-deep tabular-nums">{i + 1}.</span>{a.title}</p>
                <p className="mt-1 text-[12.5px] text-gray-700 leading-relaxed">{a.body}</p>
                {a.who?.length ? <p className="mt-1.5 flex flex-wrap gap-1">{a.who.map((w) => <span key={w} className="text-[11px] font-semibold text-navy bg-navy/[0.07] rounded-full px-2 py-0.5">{w}</span>)}</p> : null}
              </li>
            ))}
          </ol>
        )}
      <p className="mt-2 text-[11px] text-gray-500 inline-flex items-center gap-1"><IconChartBar size={12} aria-hidden="true" />세틀라이트 현황 · 슬랙 · 리브라 원장과 로드맵을 보고 리브라가 한 시간마다 다시 씁니다. 결정은 사람이 합니다.</p>
    </div>
  );
}
