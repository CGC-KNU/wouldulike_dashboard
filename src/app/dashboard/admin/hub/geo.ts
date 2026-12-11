/**
 * 허브 전국판(1211) — 항목이 어느 시도 · 학교 · 학과에 속하는지 정한다.
 *
 * 칸 계약: ~/dev/hubwt/national/docs/hub_api_regions.md (region · scope_level · school_code · unit_code · geo)
 * 새 칸이 아직 없는 스냅샷이면 hub_view.level 이 붙인 lv · where · school 로 짐작한다 — 그래서 지금 데이터로도 돈다.
 */
import type { HubGeo, HubItem, HubLevel } from "./hubApi";

export interface Sido { code: string; name: string; short: string }

/** 시도 17곳 — 지도 대신 격자로 그릴 때의 순서(대략 북→남, 서→동) */
export const SIDO: Sido[] = [
  { code: "seoul", name: "서울특별시", short: "서울" },
  { code: "incheon", name: "인천광역시", short: "인천" },
  { code: "gyeonggi", name: "경기도", short: "경기" },
  { code: "gangwon", name: "강원특별자치도", short: "강원" },
  { code: "chungbuk", name: "충청북도", short: "충북" },
  { code: "chungnam", name: "충청남도", short: "충남" },
  { code: "sejong", name: "세종특별자치시", short: "세종" },
  { code: "daejeon", name: "대전광역시", short: "대전" },
  { code: "gyeongbuk", name: "경상북도", short: "경북" },
  { code: "daegu", name: "대구광역시", short: "대구" },
  { code: "jeonbuk", name: "전북특별자치도", short: "전북" },
  { code: "gwangju", name: "광주광역시", short: "광주" },
  { code: "jeonnam", name: "전라남도", short: "전남" },
  { code: "ulsan", name: "울산광역시", short: "울산" },
  { code: "gyeongnam", name: "경상남도", short: "경남" },
  { code: "busan", name: "부산광역시", short: "부산" },
  { code: "jeju", name: "제주특별자치도", short: "제주" },
];
export const SIDO_BY_CODE: Record<string, Sido> = Object.fromEntries(SIDO.map((s) => [s.code, s]));
export const sidoName = (code: string | null | undefined) => (code ? SIDO_BY_CODE[code]?.short ?? code : "전국");

/** 빠른 선택 — 대구 3대학(지금 바로 쓰는 곳). 데이터에 school_code 가 오면 이름으로 짝짓는다 */
export const PINNED_SCHOOLS: { name: string; region: string }[] = [
  { name: "경북대", region: "daegu" },
  { name: "계명대", region: "daegu" },
  { name: "영남대", region: "gyeongbuk" },
];

/** 새 칸이 없을 때 학교 이름 → 시도. 빠른 선택 학교만 알면 된다(나머지는 region 칸이 온다) */
const SCHOOL_REGION_FALLBACK: Record<string, string> = Object.fromEntries(PINNED_SCHOOLS.map((s) => [s.name, s.region]));

const LEVELS: HubLevel[] = ["nation", "region", "campus", "dept"];

/** 층 — scope_level(새 칸) → 옛 lv */
export function levelOf(i: HubItem): HubLevel {
  const v = i.scope_level;
  if (v === "national") return "nation";
  if (v && (LEVELS as string[]).includes(v)) return v as HubLevel;
  return i.lv;
}

/** 시도 이름(한글 일부) → 코드. 「대구 서구」 「동성로」 같은 자유 글에서 짐작할 때 */
function sidoFromText(t: string | null | undefined): string | null {
  if (!t) return null;
  if (/동성로|중앙로/.test(t)) return "daegu";
  for (const s of SIDO) if (t.includes(s.short) || t.includes(s.name)) return s.code;
  return null;
}

/** 학교 키 — 캠퍼스 · 학과 층만. 전국 층 항목에도 school 칸이 붙어 오는 일이 있어(학생회 계정이 올린 브랜드 혜택) 층으로 거른다 */
export function schoolKey(i: HubItem): string | null {
  const lv = levelOf(i);
  if (lv !== "campus" && lv !== "dept") return null;
  // 새 스냅샷(school_code 칸이 있음)은 그 칸만 믿는다 — 옛 school 칸엔 정부24 항목 기본값 「경북대」가 남아 있다
  if (i.school_code !== undefined) return i.school_code || null;
  return i.school ? i.school.trim() || null : null;
}

/** 시도 코드. 전국 · 온라인이면 null */
export function regionOf(i: HubItem): string | null {
  if (i.region !== undefined) return i.region && SIDO_BY_CODE[i.region] ? i.region : null;
  const lv = levelOf(i);
  if (lv === "nation") return null;
  if (i.school && SCHOOL_REGION_FALLBACK[i.school.trim()]) return SCHOOL_REGION_FALLBACK[i.school.trim()];
  return sidoFromText(i.where) ?? sidoFromText(i.scope);
}

/** 학교 안 단위(단과대 · 학과 · 학생회). 캠퍼스 층에서도 조직이 있으면 단위로 본다 */
export function unitOf(i: HubItem): string | null {
  const lv = levelOf(i);
  if (lv !== "campus" && lv !== "dept") return null;
  const org = (i.org ?? "").replace(/\s*제휴$/, "").trim();
  if (org) return org;
  const w = i.where?.split(" · ")[1]?.trim();
  return w || null;
}

/** 지금 고른 경로 — 비어 있으면 전국(전체) */
export interface Path { region: string | null; school: string | null; unit: string | null }
export const ROOT: Path = { region: null, school: null, unit: null };

export function inPath(i: HubItem, p: Path): boolean {
  if (p.region && regionOf(i) !== p.region) return false;
  if (p.school && schoolKey(i) !== p.school) return false;
  if (p.unit && unitOf(i) !== p.unit) return false;
  return true;
}

/** 「학생 시점」 — 그 학교 학생이 앱에서 보게 될 위층까지 더한다(전국 공통 + 그 시도 + 그 학교 캠퍼스 층) */
export function inStudentView(i: HubItem, p: Path): boolean {
  if (inPath(i, p)) return true;
  const lv = levelOf(i);
  if (lv === "nation") return true;
  if (lv === "region" && p.region && regionOf(i) === p.region) return true;
  if (lv === "campus" && p.school && schoolKey(i) === p.school) return true;
  return false;
}

export interface SchoolStat { key: string; name: string; region: string | null; n: number; sources: number | null; pinned: boolean; aliases: string[] }
export interface Coverage {
  national: number;
  nationalSources: number | null;
  regions: { code: string; n: number; sources: number | null }[];
  schools: SchoolStat[];
}

/** 시도 · 학교 · 단위별 건수. geo(학교 목록 · 출처 수)가 오면 0건짜리도 이름과 출처 상태가 붙는다 */
export function coverage(items: HubItem[], geo: HubGeo | null | undefined): Coverage {
  const reg = new Map<string, number>();
  const sch = new Map<string, SchoolStat>();
  let national = 0;
  const srcR = geo?.sources?.region, srcS = geo?.sources?.school;
  for (const i of items) {
    const r = regionOf(i);
    if (r) reg.set(r, (reg.get(r) ?? 0) + 1);
    else if (levelOf(i) === "nation") national += 1;
    const k = schoolKey(i);
    if (k) {
      const cur = sch.get(k) ?? { key: k, name: i.school || k, region: r, n: 0, sources: srcS?.[k] ?? null, pinned: false, aliases: [] };
      cur.n += 1;
      if (!cur.region && r) cur.region = r;
      sch.set(k, cur);
    }
  }
  // geo 학교 목록 — 데이터에 없는 학교도 0건으로 들어와 검색 · 「더 보기」에 잡힌다. 옛 스냅샷(school 이름 키)과는 이름으로 짝짓는다
  for (const g of geo?.schools ?? []) {
    const nm = g.short || g.name;
    const names = [g.name, nm, ...(g.aliases ?? [])];
    const byName = [...sch.values()].find((x) => x.key !== g.code && names.includes(x.key));
    const cur = sch.get(g.code) ?? byName;
    if (cur) {
      cur.name = nm; cur.region = cur.region ?? g.region ?? null; cur.aliases = names;
      if (cur.sources == null) cur.sources = srcS?.[g.code] ?? (g.has_sources ? 1 : null);
    } else sch.set(g.code, { key: g.code, name: nm, region: g.region ?? null, n: 0, sources: srcS?.[g.code] ?? (g.has_sources ? 1 : g.has_sources === false ? 0 : null), pinned: false, aliases: names });
  }
  // 빠른 선택 학교는 0건이어도 늘 보인다 — 출처가 없는 게 곧 할 일이다
  for (const p of PINNED_SCHOOLS) {
    const hit = [...sch.values()].find((x) => x.name === p.name || x.aliases.includes(p.name));
    if (hit) hit.pinned = true;
    else sch.set(p.name, { key: p.name, name: p.name, region: p.region, n: 0, sources: srcS?.[p.name] ?? null, pinned: true, aliases: [] });
  }
  return {
    national,
    nationalSources: geo?.sources?.national ?? null,
    regions: SIDO.map((s) => ({ code: s.code, n: reg.get(s.code) ?? 0, sources: srcR?.[s.code] ?? null })),
    schools: [...sch.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko")),
  };
}

/** 학교 안 단위별 건수 */
export function units(items: HubItem[], school: string): { name: string; n: number }[] {
  const m = new Map<string, number>();
  for (const i of items) if (schoolKey(i) === school) { const u = unitOf(i); if (u) m.set(u, (m.get(u) ?? 0) + 1); }
  return [...m.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko"));
}

export const LEVEL_LABEL: Record<HubLevel, string> = { nation: "전국 공통", region: "지역", campus: "캠퍼스", dept: "학과 · 학생회" };
