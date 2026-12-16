"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconRefresh } from "@tabler/icons-react";
import { focusRing } from "../_shared/ui";
import { atText, byCount, cellText, dayText, dropPoints, ladderCumulative, ladderMedian, minutesText, pct, pctText, type Cell, type MaskedOpt, type SurveyQuestion, type SurveyServer, type SurveyStats as Stats } from "./surveyCalc";

/**
 * 허브 「설문 통계」(1215 민열님) — 지인용 혜택 설문의 집계를 본 서버 · 테스트 서버로 바꿔 가며 본다.
 *
 * 읽는 것은 집계뿐이다(`/api/hub/survey-stats` → 설문 Worker `GET /stats`). 응답자 줄은 오지 않고,
 * 1~2명인 칸은 Worker 가 가려서 보낸다 — 여기서는 그 칸을 「3명 미만」으로 적는다.
 *
 * 그림 규칙: 색은 뜻이 있을 때만 쓴다. 한 가지를 재는 막대는 한 색(보라), 둘을 견주는 막대는 보라 · 금색,
 * 전환점은 금색 한 계열의 진하기(일찍 갈아탈수록 진하게) + 「끝까지 아는 브랜드」만 보라.
 * 글자는 늘 글자색이고, 막대 옆에 수를 같이 적어 색만으로 읽지 않게 한다. 표본 수는 칸마다 적는다.
 */

const SERVERS: [SurveyServer, string][] = [["prod", "본 서버"], ["qa", "테스트 서버"]];

/** 그림 색 — 밝은 화면 · 어두운 화면 각각 고른 값(바탕 #fff · #12123A 에서 색각 · 대비 검사를 통과한 조합) */
const VIZ_CSS = `
.svs{--sv-a:#6366E0;--sv-b:#D9952A;--sv-l1:#704A08;--sv-l2:#99670F;--sv-l3:#C0841F;--sv-l4:#E0A23C;--sv-track:rgb(5 0 114 / 0.06);--sv-gap:#fff}
:root[data-theme="dark"] .svs{--sv-a:#8587F0;--sv-b:#CF8D24;--sv-l1:#EDB85C;--sv-l2:#CF8D24;--sv-l3:#A87420;--sv-l4:#7A5312;--sv-track:rgb(255 255 255 / 0.08);--sv-gap:#12123A}
`;
const LADDER_VARS = ["var(--sv-l1)", "var(--sv-l2)", "var(--sv-l3)", "var(--sv-l4)", "var(--sv-a)"];

type Load = { state: "loading" } | { state: "error"; detail: string } | { state: "ok"; data: Stats };

export function SurveyStats() {
  const [server, setServer] = useState<SurveyServer>("prod");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const read = useCallback(async (which: SurveyServer, quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoad({ state: "loading" });
    setBusy(true);
    try {
      const res = await fetch(`/api/hub/survey-stats?env=${which}`, { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!res.ok || !body || body.ok !== true) setLoad({ state: "error", detail: (body && body.detail) || `설문 통계를 읽지 못했습니다(${res.status}).` });
      else setLoad({ state: "ok", data: body as Stats });
    } catch {
      if (mine === seq.current) setLoad({ state: "error", detail: "설문 통계를 읽지 못했습니다. 연결을 확인하고 다시 눌러 주세요." });
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, []);
  useEffect(() => { void read(server); }, [read, server]);

  const data = load.state === "ok" ? load.data : null;
  return (
    <div className="svs">
      <style>{VIZ_CSS}</style>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label="서버" className="inline-flex rounded-[11px] bg-gray-100 p-[3px]">
          {SERVERS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={server === k} onClick={() => { if (server !== k) setServer(k); }}
              className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${focusRing} ${server === k ? "bg-white text-gray-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-gray-500 hover:text-gray-800"}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="min-w-0 flex-1 text-[12.5px] text-gray-500">
          {server === "prod" ? "지인에게 돌린 실제 설문의 응답입니다." : "테스트 서버의 가상 응답자입니다 — 화면 점검용이라 실제 의견이 아닙니다."}
          {data && <span className="tabular-nums"> 문항 {data.qcount}개 · {atText(data.at)} 기준</span>}
        </p>
        <button type="button" onClick={() => void read(server, load.state === "ok")} disabled={busy}
          className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-black/[0.08] bg-white px-3 text-[12.5px] font-semibold text-gray-700 transition-colors hover:text-gray-900 disabled:opacity-60 ${focusRing}`}>
          <IconRefresh size={14} stroke={2} aria-hidden="true" className={busy ? "animate-spin motion-reduce:animate-none" : ""} />
          새로고침
        </button>
      </div>

      {load.state === "loading" && <Skeleton />}
      {load.state === "error" && (
        <div role="alert" className="rounded-[14px] border border-dashed border-black/[0.1] bg-white px-5 py-10 text-center">
          <p className="text-[14px] font-bold text-gray-900">설문 통계를 읽지 못했습니다</p>
          <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-relaxed text-gray-500">{load.detail}</p>
          <button type="button" onClick={() => void read(server)} className={`mt-4 h-9 rounded-[10px] bg-navy px-4 text-[12.5px] font-bold text-white [:root[data-theme=dark]_&]:bg-[#7275EA] ${focusRing}`}>다시 읽기</button>
        </div>
      )}
      {data && <Board s={data} />}
    </div>
  );
}

/* ═══════════ 전체 판 ═══════════ */

function Board({ s }: { s: Stats }) {
  const k = s.kpi;
  const none = k.started === 0;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="시작" value={`${k.started}`} unit="명" sub={`기본 정보까지 ${k.basic}명${k.repeat === undefined ? "" : ` · 같은 기기 재응답 ${k.repeat}명`}`} />
        <Tile label="완료" value={`${k.done}`} unit="명" sub={`자유 글 적은 사람 ${k.wish}명`} />
        <Tile label="완료율" value={k.rate === null ? "-" : `${Math.round(k.rate * 100)}`} unit={k.rate === null ? "" : "%"} sub="완료 ÷ 시작" />
        <Tile label="중앙 소요 시간" value={minutesText(k.med_min)} sub={k.med_n ? `완료 ${k.med_n}명 기준` : "완료한 사람이 아직 없음"} />
        <Tile label="공유 누름" value={`${k.share_taps}`} unit="번" sub={`${k.share_people}명이 누름`} />
        <Tile label="공유로 들어온 시작" value={`${k.in_starts}`} unit="명" sub="공유 링크로 들어와 시작" />
      </div>

      {none ? (
        <Note title="아직 응답이 없습니다" body="설문 주소로 누군가 시작하면 여기에 수가 채워집니다." />
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="날짜별 시작 · 완료" base={`시작 ${k.started}명 · 완료 ${k.done}명`}><Days days={s.days} /></Card>
            <Card title="문항별 답한 사람 수" base={`시작한 ${k.started}명 기준`} note="막대가 낮아지는 곳이 그만두는 곳입니다."><Drop s={s} /></Card>
          </div>

          <SectionTitle title="누가 답했나" note={`시작한 ${s.basic.n}명 기준 · ${s.min}명 미만인 칸은 이름까지 가리고 「기타」 하나로 묶습니다`} />
          {s.basic.n < s.min ? (
            <Note title={`시작한 사람이 ${s.min}명이 되면 열립니다`} body={`지금 ${s.basic.n}명입니다. 한두 명일 때는 년생 · 학년 · 단과대가 곧 그 사람이라 보이지 않게 해 두었습니다.`} />
          ) : (
            <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
              <Card title="학년"><MaskedBars list={s.basic.grade} total={s.basic.n} min={s.min} /></Card>
              <Card title="단과대학"><MaskedBars list={byCount(s.basic.college)} total={s.basic.n} min={s.min} /></Card>
              <Card title="년생"><MaskedBars list={s.basic.born} total={s.basic.n} min={s.min} /></Card>
              <Card title="스스로 고른 유형"><MaskedBars list={s.basic.self} total={s.basic.n} min={s.min} /></Card>
            </div>
          )}

          {!s.enough && <Note title={`완료한 사람이 ${s.min}명이 되면 답 분포가 열립니다`} body={`지금 완료 ${k.done}명입니다. 유형 · 문항별 선택 · 전환점은 그때부터 보입니다.`} />}
          {s.enough && <Answers s={s} />}

          {s.channels && (
            <>
              <SectionTitle title="유입 채널" note={`시작한 ${s.channels.n}명이 어디서 들어왔나 · 주소의 채널 표시 기준, 표시가 없으면 「직접」`} />
              <Card title="유입 채널" base={`시작 ${s.channels.n}명`} note="에타 = 에브리타임 글 링크 · 인스타 = 스토리 링크 스티커 · QR = 포스터 큐알 · 카톡 공유 · 공유 · 복사 = 결과 화면에서 친구가 보낸 링크">
                <div className="space-y-1.5">
                  {s.channels.rows.map((r) => <Bar key={r.label} label={r.label} hint={r.n ? `완료 ${r.done}` : undefined} n={r.n} total={s.channels!.n} />)}
                </div>
              </Card>
            </>
          )}

          <SectionTitle title="공유" note="결과 화면의 공유 버튼 · 공유 링크로 들어온 시작. 누가 누구에게 보냈는지는 남기지 않습니다" />
          <div className="grid gap-3 md:grid-cols-2">
            <Card title="공유 누름"><CountRows rows={s.share.taps} unit="번" /></Card>
            <Card title="공유로 들어와 시작"><CountRows rows={s.share.inflow} unit="번" /></Card>
          </div>
        </>
      )}
      <p className="max-w-[760px] pt-3 text-[11.5px] leading-relaxed text-gray-500">
        익명 설문입니다 — 이름 · 연락처를 받지 않고, 이 화면에는 응답자 한 명 한 명의 답이 오지 않습니다(수와 비율만).
        자유 글은 개수만 셉니다. 기본 정보에서 {s.min}명 미만인 칸은 이름까지 가려 「기타」 하나로 묶고, 교차표에서는 「{s.min}명 미만」으로 가리며,
        같은 기기에서 완료한 뒤 다시 답한 응답(같은 기기 재응답)은 막지 않고 집계에 그대로 넣되 수만 따로 적습니다. 답 분포는 완료한 사람이 {s.min}명 이상일 때만 보입니다.
      </p>
    </div>
  );
}

function Answers({ s }: { s: Stats }) {
  const t = s.types;
  return (
    <>
      {t && (
        <>
          <SectionTitle title="유형" note={`완료한 ${t.n}명 기준 · 실제 유형은 답에서 계산한 것`} />
          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="유형 별명" note="실제 선택으로 붙는 별명 10종입니다.">
              <div className="space-y-1.5">
                {[...t.nick].sort((a, b) => b.n - a.n).map((x) => <Bar key={x.label} label={x.label} hint={x.type} title={x.desc} n={x.n} total={t.n} />)}
              </div>
            </Card>
            <Card title="스스로 고른 유형과 실제 유형" note={`같게 나온 사람 ${t.cross.same}명(${pctText(t.cross.same, t.n)}) · 진할수록 많음 · 테두리 칸이 같은 유형`}>
              <Cross cross={t.cross} min={s.min} />
              <div className="mt-4 space-y-1.5">
                <p className="text-[11.5px] font-bold text-gray-500">실제 유형</p>
                {t.real.map((x) => <Bar key={x.label} label={x.label} n={x.n} total={t.n} />)}
              </div>
            </Card>
          </div>
        </>
      )}

      {s.duels && (
        <>
          <SectionTitle title="둘 중 하나" note="두 카드 가운데 더 끌리는 쪽. 막대 양 끝의 수가 각 쪽을 고른 비율입니다" />
          <div className="grid gap-3 lg:grid-cols-2">
            {s.duels.map((g) => (
              <Card key={g.title} title={g.title}>
                <Legend items={[[g.sides[0], "var(--sv-a)"], [g.sides[1], "var(--sv-b)"]]} />
                <div className="mt-3 space-y-3">{g.rows.map((r, i) => <Split key={i} row={r} sides={g.sides} />)}</div>
              </Card>
            ))}
          </div>
        </>
      )}

      {s.ladder && (
        <>
          <SectionTitle title="전환점" note="아는 브랜드는 10% 그대로 두고, 낯선 브랜드 할인을 20 → 50%로 올릴 때 어디서 갈아타는지" />
          <Card title="카테고리별 갈아타는 지점">
            <Legend items={s.ladder.steps.map((label, i) => [i < s.ladder!.steps.length - 1 ? `${label}에서 갈아탐` : label, LADDER_VARS[i]] as [string, string])} />
            <div className="mt-3 space-y-3.5">{s.ladder.rows.map((r) => <LadderRow key={r.label} row={r} steps={s.ladder!.steps} />)}</div>
          </Card>
        </>
      )}

      {s.ab && s.ab.length > 0 && (
        <>
          <SectionTitle title="보이는 방식" note={`같은 혜택을 다르게 그린 카드 가운데 더 끌리는 쪽${s.ab.some((q) => q.asked > 1) ? " · 카드와 좌우를 바꿔 여러 번 물은 것은 합쳤습니다" : " · 축마다 한 번 물었습니다"}`} />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{s.ab.map((q) => <QuestionCard key={q.label} q={q} title={q.label} sub={q.title} />)}</div>
        </>
      )}

      {s.ranks && s.ranks.length > 0 && (
        <>
          <SectionTitle title="순위" note="3개 이상 순서대로 고르기 · 점수는 1위 3점 · 2위 2점 · 3위 1점, 평균 순위는 그 항목을 고른 사람끼리" />
          <div className="grid gap-3 lg:grid-cols-2">{s.ranks.map((r) => <Rank key={r.title} r={r} />)}</div>
        </>
      )}

      {s.axes && (
        <>
          <SectionTitle title="네 가지 축" note="한 사람의 답을 0~100%로 바꿔 다섯 칸에 나눈 것 · 왼쪽이 0%, 오른쪽이 100%" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{s.axes.map((a) => <Axis key={a.label} a={a} />)}</div>
        </>
      )}

      {s.questions && s.questions.length > 0 && (
        <>
          <SectionTitle title="그 밖의 문항" note="여러 개 고르기는 답한 사람 가운데 그 항목을 고른 비율입니다" />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{s.questions.map((q) => <QuestionCard key={q.title} q={q} title={q.title} sub={q.sec} />)}</div>
        </>
      )}
    </>
  );
}

/* ═══════════ 조각 ═══════════ */

function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub: string }) {
  return (
    <div className="rounded-[14px] border border-black/[0.06] bg-white px-4 py-3.5">
      <p className="text-[12px] font-semibold text-gray-500">{label}</p>
      <p className="mt-1 whitespace-nowrap text-[26px] font-extrabold leading-none tracking-[-0.02em] text-gray-900">
        {value}{unit && <span className="ml-0.5 text-[14px] font-bold text-gray-500">{unit}</span>}
      </p>
      <p className="mt-1.5 truncate text-[11.5px] text-gray-500" title={sub}>{sub}</p>
    </div>
  );
}

function Card({ title, base, note, children }: { title: string; base?: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-[14px] border border-black/[0.06] bg-white p-4">
      <header className="mb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="text-[13.5px] font-bold text-gray-900">{title}</h3>
          {base && <span className="text-[11.5px] tabular-nums text-gray-500">{base}</span>}
        </div>
        {note && <p className="mt-0.5 text-[11.5px] leading-relaxed text-gray-500">{note}</p>}
      </header>
      {children}
    </section>
  );
}

function SectionTitle({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-0.5 pt-5">
      <h2 className="text-[15px] font-bold tracking-[-0.01em] text-gray-900">{title}</h2>
      {note && <p className="text-[11.5px] text-gray-500">{note}</p>}
    </div>
  );
}

function Note({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[14px] border border-dashed border-black/[0.1] bg-white px-5 py-7 text-center">
      <p className="text-[13.5px] font-bold text-gray-900">{title}</p>
      <p className="mx-auto mt-1 max-w-[460px] text-[12.5px] leading-relaxed text-gray-500">{body}</p>
    </div>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-gray-600">
      {items.map(([label, color]) => (
        <li key={label} className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />{label}</li>
      ))}
    </ul>
  );
}

/** 가로 막대 한 줄 — 이름 · 막대 · 수와 비율. 막대는 바탕선(왼쪽)에서 자라고 끝만 둥글다 */
function Bar({ label, hint, title, n, total, top }: { label: string; hint?: string; title?: string; n: number; total: number; top?: boolean }) {
  const p = pct(n, total) ?? 0;
  return (
    <div className="grid grid-cols-[minmax(0,42%)_minmax(0,1fr)_74px] items-center gap-2.5 text-[12.5px]" title={title}>
      <span className={`min-w-0 truncate ${top ? "font-bold text-gray-900" : "text-gray-700"}`} title={title ? undefined : label}>
        {label}{hint && <span className="ml-1.5 text-[11px] font-normal text-gray-400">{hint}</span>}
      </span>
      <span aria-hidden="true" className="h-2.5 rounded-r-[4px]" style={{ background: "var(--sv-track)" }}>
        <i className="block h-full rounded-r-[4px]" style={{ width: `${p}%`, minWidth: n > 0 ? 2 : 0, background: "var(--sv-a)" }} />
      </span>
      <span className="text-right tabular-nums text-gray-600"><b className="font-bold text-gray-900">{n}</b> · {p}%</span>
    </div>
  );
}

/** 가린 칸이 섞인 막대 — 1~2명인 칸은 Worker 가 이름째 가려 「기타(3명 미만 n개 묶음)」 하나로 보낸다. 묶은 합도 3명 미만이면 막대 없이 한 줄로 */
function MaskedBars({ list, total, min }: { list: MaskedOpt[]; total: number; min: number }) {
  if (!list.length) return <p className="text-[12.5px] text-gray-500">아직 없음</p>;
  const shown = list.filter((x): x is { label: string; n: number } => x.n !== null);
  const hidden = list.filter((x) => x.n === null);
  return (
    <div className="space-y-1.5">
      {shown.map((x) => <Bar key={x.label} label={x.label} n={x.n} total={total} />)}
      {hidden.length > 0 && (
        <p className={`rounded-[8px] border border-dashed border-black/[0.1] px-2.5 py-2 text-[11.5px] leading-relaxed text-gray-500 ${shown.length ? "!mt-2.5" : ""}`}>
          <span className="text-gray-600">{hidden.map((x) => x.label).join(" · ")}</span> — <b className="font-bold text-gray-700">{cellText(null, min)}</b>
        </p>
      )}
    </div>
  );
}

function CountRows({ rows, unit }: { rows: { label: string; c: number; p: number }[]; unit: string }) {
  return (
    <ul className="divide-y divide-black/[0.05] text-[12.5px]">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center justify-between gap-3 py-1.5">
          <span className="min-w-0 truncate text-gray-700">{r.label}</span>
          <span className="shrink-0 tabular-nums text-gray-600"><b className="font-bold text-gray-900">{r.c}</b>{unit} · {r.p}명</span>
        </li>
      ))}
    </ul>
  );
}

/** 날짜별 — 시작 · 완료 두 기둥. 수는 가장 높은 날과 마지막 날에만 적고 나머지는 올려 보면 나온다 */
function Days({ days }: { days: Stats["days"] }) {
  const shown = days.slice(-31);
  const max = Math.max(1, ...shown.map((d) => Math.max(d.started, d.done)));
  const peak = shown.reduce((b, d, i) => (d.started > shown[b].started ? i : b), 0);
  const every = Math.ceil(shown.length / 7);
  return (
    <div>
      <Legend items={[["시작", "var(--sv-a)"], ["완료", "var(--sv-b)"]]} />
      <div className="mt-3 flex h-[150px] items-end gap-[3px] border-b border-black/[0.1] pt-5" role="img" aria-label={`날짜별 시작 · 완료. ${shown.map((d) => `${dayText(d.d)} 시작 ${d.started} 완료 ${d.done}`).join(", ")}`}>
        {shown.map((d, i) => (
          <div key={d.d} className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]" title={`${dayText(d.d)} · 시작 ${d.started}명 · 완료 ${d.done}명`}>
            {(i === peak || i === shown.length - 1) && d.started > 0 && (
              <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10.5px] font-bold tabular-nums text-gray-700" style={{ bottom: `calc(${(Math.max(d.started, d.done) / max) * 100}% + 3px)` }}>{d.started} · {d.done}</span>
            )}
            <i className="block w-full max-w-[18px] rounded-t-[4px]" style={{ height: `${(d.started / max) * 100}%`, minHeight: d.started ? 2 : 0, background: "var(--sv-a)" }} />
            <i className="block w-full max-w-[18px] rounded-t-[4px]" style={{ height: `${(d.done / max) * 100}%`, minHeight: d.done ? 2 : 0, background: "var(--sv-b)" }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[3px] text-[10.5px] tabular-nums text-gray-500" aria-hidden="true">
        {shown.map((d, i) => <span key={d.d} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{i % every === 0 || i === shown.length - 1 ? dayText(d.d) : ""}</span>)}
      </div>
      {days.length > shown.length && <p className="mt-1.5 text-[11px] text-gray-400">최근 {shown.length}일만 그렸습니다.</p>}
    </div>
  );
}

/** 문항별 답한 사람 수 — 문항 순서대로 가는 기둥, 묶음 사이를 띄운다. 가장 많이 빠진 곳 셋은 글로 */
function Drop({ s }: { s: Stats }) {
  const started = s.kpi.started;
  const groups: { sec: string; steps: Stats["drop"] }[] = [];
  for (const d of s.drop) { const g = groups[groups.length - 1]; if (g && g.sec === d.sec) g.steps.push(d); else groups.push({ sec: d.sec, steps: [d] }); }
  const lost = dropPoints(s.drop, started);
  return (
    <div>
      <div className="flex h-[112px] items-end gap-[7px] border-b border-black/[0.1]" role="img" aria-label={`문항별 답한 사람 수. ${s.drop.map((d) => `${d.i}번 ${d.n}명`).join(", ")}`}>
        {groups.map((g) => (
          <div key={g.sec} className="flex h-full min-w-0 items-end gap-[2px]" style={{ flex: g.steps.length }}>
            {g.steps.map((d) => (
              <i key={d.i} title={`${d.i}. ${d.label} · ${d.n}명(${pctText(d.n, started)})${d.optional ? " · 안 적어도 되는 문항" : ""}`}
                className="block min-w-0 flex-1 rounded-t-[3px]" style={{ height: `${started ? (d.n / started) * 100 : 0}%`, minHeight: d.n ? 2 : 0, background: "var(--sv-a)", opacity: d.optional ? 0.45 : 1 }} />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[7px] text-[10.5px] text-gray-500" aria-hidden="true">
        {groups.map((g) => <span key={g.sec} className="min-w-0 truncate text-center" style={{ flex: g.steps.length }} title={`${g.sec} · ${g.steps.length}문항`}>{g.sec}</span>)}
      </div>
      <div className="mt-3 text-[12.5px]">
        {lost.length === 0 ? <p className="text-gray-500">중간에 그만둔 사람이 없습니다.</p> : (
          <>
            <p className="mb-1 text-[11.5px] font-bold text-gray-500">가장 많이 그만둔 곳</p>
            <ol className="space-y-1">
              {lost.map((p) => (
                <li key={p.i} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-gray-700" title={p.label}><span className="tabular-nums text-gray-400">{p.i}번</span> {p.label} <span className="text-[11px] text-gray-400">{p.sec}</span></span>
                  <span className="shrink-0 tabular-nums text-gray-600"><b className="font-bold text-gray-900">{p.lost}명</b> 빠짐 · 앞 문항 {p.before}명</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}

/** 교차표 — 줄: 스스로 고른 유형 · 칸: 실제 유형. 진하기가 수, 가린 칸은 「3명 미만」 */
function Cross({ cross, min }: { cross: NonNullable<Stats["types"]>["cross"]; min: number }) {
  const max = Math.max(1, ...cross.cells.flat().map((n) => n ?? 0));
  const cell = (n: Cell, same: boolean) => {
    const base = `flex h-10 items-center justify-center rounded-[7px] text-[12.5px] tabular-nums ${same ? "ring-1 ring-inset ring-gray-400" : ""}`;
    if (n === null) return <span className={`${base} border border-dashed border-black/[0.1] text-[11px] text-gray-500`}>{cellText(n, min)}</span>;
    const strong = n / max > 0.55;
    return <span className={`${base} font-bold ${n === 0 ? "font-normal text-gray-400" : strong ? "text-white" : "text-gray-900"}`} style={{ background: n === 0 ? "var(--sv-track)" : `color-mix(in srgb, var(--sv-a) ${Math.round(18 + (n / max) * 82)}%, transparent)` }}>{n}</span>;
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[340px] border-separate border-spacing-[3px] text-[12px]">
        <caption className="sr-only">스스로 고른 유형(줄)과 실제 유형(칸)의 교차표</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[76px] text-left text-[11px] font-semibold text-gray-400">스스로 \ 실제</th>
            {cross.cols.map((c) => <th key={c} scope="col" className="pb-0.5 text-center font-semibold text-gray-600">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {cross.rows.map((r, i) => (
            <tr key={r}>
              <th scope="row" className="whitespace-nowrap pr-1 text-left font-semibold text-gray-600">{r}</th>
              {cross.cells[i].map((n, j) => <td key={j} className="p-0">{cell(n, cross.cols[j] === r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 둘 중 하나 한 줄 — 100% 막대를 둘로 나누고 양 끝에 비율을 적는다 */
function Split({ row, sides }: { row: { label: string; sub: string; n: number; a: number; b: number }; sides: [string, string] }) {
  const pa = pct(row.a, row.a + row.b);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3 text-[12.5px]">
        <span className="min-w-0 truncate"><b className="font-bold text-gray-900">{row.label}</b><span className="ml-1.5 text-[11.5px] text-gray-500" title={row.sub}>{row.sub}</span></span>
        <span className="shrink-0 text-[11.5px] tabular-nums text-gray-500">{row.n}명</span>
      </div>
      {pa === null ? <p className="text-[12px] text-gray-500">아직 답이 없음</p> : (
        <div className="grid grid-cols-[38px_minmax(0,1fr)_38px] items-center gap-2 text-[12.5px] tabular-nums">
          <b className={`text-right ${pa >= 50 ? "font-extrabold text-gray-900" : "font-semibold text-gray-500"}`}>{pa}%</b>
          <span className="flex h-3.5 gap-[2px]" role="img" aria-label={`${sides[0]} ${row.a}명 ${pa}%, ${sides[1]} ${row.b}명 ${100 - pa}%`}>
            <i className="block h-full rounded-l-[4px]" title={`${sides[0]} · ${row.a}명(${pa}%)`} style={{ width: `${pa}%`, minWidth: row.a ? 3 : 0, background: "var(--sv-a)" }} />
            <i className="block h-full flex-1 rounded-r-[4px]" title={`${sides[1]} · ${row.b}명(${100 - pa}%)`} style={{ minWidth: row.b ? 3 : 0, background: row.b ? "var(--sv-b)" : "transparent" }} />
          </span>
          <b className={pa < 50 ? "font-extrabold text-gray-900" : "font-semibold text-gray-500"}>{100 - pa}%</b>
        </div>
      )}
    </div>
  );
}

/** 전환점 한 줄 — 다섯 칸으로 나눈 100% 막대. 넓은 칸에만 비율을 적는다 */
function LadderRow({ row, steps }: { row: { label: string; n: number; counts: number[] }; steps: string[] }) {
  const total = row.counts.reduce((a, b) => a + b, 0);
  const cum = ladderCumulative(row.counts);
  const mid = ladderMedian(steps, row.counts);
  const stay = pct(row.counts[row.counts.length - 1], total);
  // 밝은 화면에서는 진한 칸(앞쪽)에 흰 글자, 어두운 화면에서는 밝은 칸(앞쪽)에 검은 글자 — 칸 색의 밝기가 화면마다 뒤집힌다
  const ink = ["text-white [:root[data-theme=dark]_&]:text-[#0b0b0b]", "text-white [:root[data-theme=dark]_&]:text-[#0b0b0b]", "text-[#0b0b0b] [:root[data-theme=dark]_&]:text-white", "text-[#0b0b0b] [:root[data-theme=dark]_&]:text-white", "text-white"];
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px]">
        <b className="font-bold text-gray-900">{row.label}</b>
        <span className="text-[11.5px] tabular-nums text-gray-500">
          {total === 0 ? "아직 답이 없음" : <>{mid && <>절반이 넘는 지점 <b className="font-bold text-gray-900">{mid}</b> · </>}40%까지 갈아탐 {cum[2]}% · 끝까지 아는 브랜드 {stay}% · {row.n}명</>}
        </span>
      </div>
      {total > 0 && (
        <div className="flex h-6 gap-[2px]" role="img" aria-label={`${row.label} 전환점. ${steps.map((st, i) => `${st} ${row.counts[i]}명`).join(", ")}`}>
          {row.counts.map((c, i) => {
            const p = (c / total) * 100;
            if (!c) return null;
            return (
              <span key={i} title={`${steps[i]}${i < steps.length - 1 ? "에서 갈아탐" : ""} · ${c}명(${Math.round(p)}%)`}
                className={`flex h-full min-w-[3px] items-center justify-center text-[11px] font-bold tabular-nums first:rounded-l-[4px] last:rounded-r-[4px] ${ink[i]}`} style={{ width: `${p}%`, background: LADDER_VARS[i] }}>
                {p >= 11 ? `${Math.round(p)}%` : ""}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 고르기 문항 한 칸 — 많이 고른 순. 여러 개 고르기는 답한 사람 기준, 하나 고르기는 고른 횟수 기준 */
function QuestionCard({ q, title, sub }: { q: SurveyQuestion; title: string; sub: string }) {
  const total = q.multi ? q.people : q.n;
  const list = [...q.opts].sort((a, b) => b.n - a.n);
  const base = q.multi ? `${q.people}명 · 여러 개 고르기` : q.asked > 1 ? `${q.people}명 · ${q.asked}번 물음` : `${q.people}명`;
  return (
    <Card title={title} base={base} note={sub}>
      {total === 0 ? <p className="text-[12.5px] text-gray-500">아직 답이 없음</p> : (
        <div className="space-y-1.5">{list.map((o, i) => <Bar key={o.label} label={o.label} n={o.n} total={total} top={i === 0 && o.n > 0} />)}</div>
      )}
    </Card>
  );
}

function Rank({ r }: { r: NonNullable<Stats["ranks"]>[number] }) {
  const max = Math.max(1, ...r.opts.map((o) => o.score));
  return (
    <Card title={r.title} base={`${r.n}명`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-[12.5px]">
          <thead>
            <tr className="text-[11px] font-semibold text-gray-400">
              <th scope="col" className="w-5 pb-1.5 text-left font-semibold" aria-label="순서" />
              <th scope="col" className="pb-1.5 text-left font-semibold">항목</th>
              <th scope="col" className="w-[30%] pb-1.5 text-left font-semibold">점수</th>
              <th scope="col" className="pb-1.5 text-right font-semibold">평균 순위</th>
              <th scope="col" className="pb-1.5 text-right font-semibold">1위</th>
              <th scope="col" className="pb-1.5 text-right font-semibold">고른 비율</th>
            </tr>
          </thead>
          <tbody>
            {r.opts.map((o, i) => (
              <tr key={o.label} className="border-t border-black/[0.05]">
                <td className="py-1.5 tabular-nums text-gray-400">{i + 1}</td>
                <td className={`max-w-[160px] truncate py-1.5 pr-2 ${i === 0 ? "font-bold text-gray-900" : "text-gray-700"}`} title={o.label}>{o.label}</td>
                <td className="py-1.5 pr-2">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-2.5 flex-1 rounded-r-[4px]" style={{ background: "var(--sv-track)" }}><i className="block h-full rounded-r-[4px]" style={{ width: `${(o.score / max) * 100}%`, minWidth: o.score ? 2 : 0, background: "var(--sv-a)" }} /></span>
                    <b className="w-7 text-right font-bold tabular-nums text-gray-900">{o.score}</b>
                  </span>
                </td>
                <td className="py-1.5 text-right tabular-nums text-gray-700">{o.avg === null ? "-" : o.avg.toFixed(1)}</td>
                <td className="py-1.5 text-right tabular-nums text-gray-700">{o.top1}명</td>
                <td className="py-1.5 text-right tabular-nums text-gray-700">{pctText(o.picked, r.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** 축 하나 — 다섯 칸 기둥(0 · 25 · 50 · 75 · 100% 근처)과 평균 */
function Axis({ a }: { a: NonNullable<Stats["axes"]>[number] }) {
  const max = Math.max(1, ...a.bins);
  const marks = ["0%", "25%", "50%", "75%", "100%"];
  return (
    <Card title={a.label} base={`${a.n}명`}>
      <p className="text-[12.5px] text-gray-600">평균 <b className="text-[18px] font-extrabold tracking-[-0.01em] text-gray-900">{a.avg === null ? "-" : `${Math.round(a.avg * 100)}%`}</b></p>
      <div className="mt-2 flex h-[72px] items-end gap-[3px] border-b border-black/[0.1]" role="img" aria-label={`${a.label} 분포. ${a.bins.map((n, i) => `${marks[i]} 근처 ${n}명`).join(", ")}`}>
        {a.bins.map((n, i) => (
          <div key={i} className="relative flex h-full flex-1 items-end justify-center" title={`${marks[i]} 근처 · ${n}명(${pctText(n, a.n)})`}>
            {n > 0 && <span className="absolute text-[10.5px] font-bold tabular-nums text-gray-700" style={{ bottom: `calc(${(n / max) * 82}% + 2px)` }}>{n}</span>}
            <i className="block w-full max-w-[26px] rounded-t-[4px]" style={{ height: `${(n / max) * 82}%`, minHeight: n ? 2 : 0, background: "var(--sv-a)" }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[11px] text-gray-500"><span className="min-w-0 truncate" title={a.lo}>{a.lo}</span><span className="min-w-0 truncate text-right" title={a.hi}>{a.hi}</span></div>
    </Card>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="설문 통계를 읽는 중" className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[92px] animate-pulse rounded-[14px] bg-gray-100 motion-reduce:animate-none" />)}</div>
      <div className="grid gap-3 lg:grid-cols-2">{Array.from({ length: 2 }, (_, i) => <div key={i} className="h-[240px] animate-pulse rounded-[14px] bg-gray-100 motion-reduce:animate-none" />)}</div>
    </div>
  );
}
