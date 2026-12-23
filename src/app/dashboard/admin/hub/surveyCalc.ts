/**
 * 허브 「설문 통계」(1215) — 지인용 혜택 설문 집계의 꼴과, 화면이 쓰는 셈.
 *
 * 집계는 설문 Worker(`GET /stats`)가 만든다. 여기에는 응답자 줄이 오지 않는다 — 수 · 비율 · 평균과 문항 글뿐.
 * 칸이 `null` 이면 「1~2명이라 가린 칸」이다(Worker 의 소표본 보호, min = 3). 0 과 다르다.
 */

export type SurveyServer = "prod" | "qa";
/** 수 — null 은 1~2명이라 가린 칸 */
export type Cell = number | null;
export interface Opt { label: string; n: number }
/** merged — 1~2명인 칸 여럿을 이름째 가리고 하나로 묶은 칸(「기타(3명 미만 n개 묶음)」). 묶은 합도 min 미만이면 n 은 null */
export interface MaskedOpt { label: string; n: Cell; merged?: number }

export interface SurveyStats {
  ok: true;
  server: SurveyServer;
  /** 집계한 시각(ISO) */
  at: string;
  version: string;
  /** 가림 기준 — 이 수 미만인 칸은 null */
  min: number;
  qcount: number;
  kpi: {
    started: number; basic: number; done: number;
    /** 완료 ÷ 시작(0~1). 시작이 없으면 null */
    rate: number | null;
    /** 완료까지 걸린 시간 중앙값(분) · 그 기준 인원 */
    med_min: number | null; med_n: number;
    share_taps: number; share_people: number; in_starts: number;
    /** 자유 글을 적은 사람 수 — 원문은 오지 않는다 */
    wish: number;
    /** 같은 기기 재응답(이 기기에서 완료한 뒤 다시 답한 응답) — 위 수와 분포에 그대로 들어 있고 몇 명인지만 따로. 옛 Worker 는 안 준다 */
    repeat?: number;
  };
  days: { d: string; started: number; done: number }[];
  drop: { i: number; sec: string; label: string; optional: boolean; n: number }[];
  basic: { n: number; born: MaskedOpt[]; grade: MaskedOpt[]; college: MaskedOpt[]; self: MaskedOpt[] };
  share: { taps: { label: string; c: number; p: number }[]; inflow: { label: string; c: number; p: number }[] };
  /** 유입 채널 — 시작한 사람을 들어온 길(주소의 r 표시)로 나눈 것. 표시가 없으면 「직접」. 옛 Worker 는 안 준다 */
  channels?: { n: number; rows: { label: string; n: number; done: number }[] };
  /** 완료한 사람이 min 명 이상 — 아래 칸들은 이때만 온다 */
  enough: boolean;
  types?: {
    n: number;
    real: Opt[];
    nick: { label: string; type: string; desc: string; n: number }[];
    cross: { rows: string[]; cols: string[]; cells: Cell[][]; same: number };
  };
  axes?: { label: string; lo: string; hi: string; bins: number[]; avg: number | null; n: number }[];
  duels?: { title: string; sides: [string, string]; rows: { label: string; sub: string; n: number; a: number; b: number }[] }[];
  ladder?: { steps: string[]; rows: { label: string; n: number; counts: number[] }[] };
  ab?: SurveyQuestion[];
  ranks?: { title: string; n: number; opts: { label: string; picked: number; top1: number; avg: number | null; score: number }[] }[];
  questions?: SurveyQuestion[];
}
export interface SurveyQuestion {
  sec: string; label: string; title: string; multi: boolean;
  /** 같은 것을 몇 번 물었나(2 면 두 문항 합산) */
  asked: number;
  /** 하나 고르기: 고른 횟수 합 · 여러 개 고르기: 답한 사람 수 */
  n: number; people: number; opts: Opt[];
}

/** 백분율(정수). 분모가 0 이면 null */
export function pct(n: number, total: number): number | null {
  return total > 0 ? Math.round((n / total) * 100) : null;
}
export const pctText = (n: number, total: number): string => { const p = pct(n, total); return p === null ? "-" : `${p}%`; };

/** 가린 칸은 「3명 미만」, 아니면 「12명」 */
export function cellText(n: Cell, min = 3): string {
  return n === null ? `${min}명 미만` : `${n}명`;
}

/** 큰 것부터 — 가린 칸(1~2명)은 보이는 칸 뒤, 0 앞 */
export function byCount<T extends { n: Cell; merged?: number }>(list: T[]): T[] {
  const w = (n: Cell) => (n === null ? 0.5 : n);
  // 묶은 칸(기타)은 수가 커도 이름 있는 칸 뒤에
  return [...list].sort((a, b) => Number(!!a.merged) - Number(!!b.merged) || w(b.n) - w(a.n));
}

/** 걸린 시간 — 6.5 → 「6분 30초」 */
export function minutesText(m: number | null): string {
  if (m === null) return "-";
  const sec = Math.round(m * 60);
  return sec % 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec / 60}분`;
}

export interface DropPoint { i: number; label: string; sec: string; lost: number; before: number }
/**
 * 어디서 그만두는지 — 바로 앞 문항보다 답한 사람이 줄어든 곳을 많이 줄어든 순으로.
 * 첫 문항은 「시작한 사람」과 견준다. 안 적어도 되는 문항(자유 글)은 이탈로 세지 않는다.
 */
export function dropPoints(drop: SurveyStats["drop"], started: number, top = 3): DropPoint[] {
  const out: DropPoint[] = [];
  let before = started;
  for (const s of drop) {
    if (s.optional) continue;
    if (before - s.n > 0) out.push({ i: s.i, label: s.label, sec: s.sec, lost: before - s.n, before });
    before = s.n;
  }
  return out.sort((a, b) => b.lost - a.lost || a.i - b.i).slice(0, top);
}

/** 전환점 — 낯선 브랜드 할인이 그 단계 「이하」일 때 이미 갈아탄 사람 비율(누적, 0~100). 마지막 칸(끝까지 아는 브랜드)은 뺀다 */
export function ladderCumulative(counts: number[]): number[] {
  const total = counts.reduce((s, x) => s + x, 0);
  let acc = 0;
  return counts.slice(0, -1).map((c) => { acc += c; return total ? Math.round((acc / total) * 100) : 0; });
}

/** 전환점 중앙 — 절반이 갈아타는 단계의 이름. 답이 없으면 null */
export function ladderMedian(steps: string[], counts: number[]): string | null {
  const total = counts.reduce((s, x) => s + x, 0);
  if (!total) return null;
  let acc = 0;
  for (let i = 0; i < counts.length; i++) { acc += counts[i]; if (acc * 2 >= total) return steps[i]; }
  return steps[steps.length - 1];
}

/** 갱신 시각 — 「12.15 22:40」(한국 시각) */
export function atText(iso: string): string {
  const t = new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString();
  return `${Number(t.slice(5, 7))}.${t.slice(8, 10)} ${t.slice(11, 16)}`;
}
export const dayText = (d: string): string => `${Number(d.slice(5, 7))}.${d.slice(8, 10)}`;
