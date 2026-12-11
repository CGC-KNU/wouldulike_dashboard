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
export const PINNED_SCHOOLS: { name: string; code: string; region: string }[] = [
  { name: "경북대", code: "0000005", region: "daegu" },
  { name: "계명대", code: "0000068", region: "daegu" },
  { name: "영남대", code: "0000151", region: "gyeongbuk" },
];

/** 이름 → 학교 코드(옛 스냅샷은 학교 키가 이름이라 출처 요약을 코드로 찾을 때) */
const PIN_CODE: Record<string, string> = Object.fromEntries(PINNED_SCHOOLS.map((s) => [s.name, s.code]));

/** 새 칸이 없을 때 학교 이름 → 시도. 이름에 시도가 들어 있어도 소재지가 다른 학교(대구대 → 경북 경산)를 여기서 바로잡는다 */
export const SCHOOL_REGION_FALLBACK: Record<string, string> = {
  ...Object.fromEntries(PINNED_SCHOOLS.map((s) => [s.name, s.region])),
  대구대: "gyeongbuk",
  대구가톨릭대: "gyeongbuk",
  대구한의대: "gyeongbuk",
};

const LEVELS: HubLevel[] = ["nation", "region", "campus", "dept"];

/** 층 — scope_level(새 칸) → 옛 lv */
export function levelOf(i: HubItem): HubLevel {
  const v = i.scope_level;
  if (v === "national") return "nation";
  if (v && (LEVELS as string[]).includes(v)) return v as HubLevel;
  return i.lv;
}

/** 아는 학교 이름(경북대 · 대구대 …)이 글에 있으면 그 학교 소재지 */
function schoolRegionInText(t: string): string | null {
  let best: [number, string] | null = null;
  for (const [nm, code] of Object.entries(SCHOOL_REGION_FALLBACK)) {
    const at = t.indexOf(nm);
    // 「대구대」 안의 「대구」처럼 더 긴 이름이 같은 자리에 있으면 긴 쪽
    if (at >= 0 && (!best || at < best[0] || (at === best[0] && nm.length > 3))) best = [at, code];
  }
  return best?.[1] ?? null;
}

/**
 * 시도 이름(한글 일부) → 코드. 「대구 서구」 「동성로」 같은 자유 글에서 짐작할 때.
 *   1) 아는 학교 이름이 있으면 그 소재지(「경북대 북문」 → 대구)
 *   2) 「OO대」 「OO대학교」는 지운다 — 학교 이름 속 시도(경북대의 경북)는 소재지가 아니다
 *   3) 동성로 → 대구. 중앙로는 전국에 있으니 「대구」가 같이 있을 때만(그러면 4에서 잡힌다)
 *   4) 남은 글에서 가장 먼저 나온 시도(「대구·경북」 → 대구)
 */
export function sidoFromText(t: string | null | undefined): string | null {
  if (!t) return null;
  const known = schoolRegionInText(t);
  if (known) return known;
  const rest = t.replace(/[가-힣]+(대학교|대학|대)(?![가-힣])/g, " ");
  if (/동성로/.test(rest)) return "daegu";
  let best: [number, string] | null = null;
  for (const s of SIDO) {
    for (const nm of [s.name, s.short]) {
      const at = rest.indexOf(nm);
      if (at >= 0 && (!best || at < best[0])) best = [at, s.code];
    }
  }
  return best?.[1] ?? null;
}

/** 학교 키 — 캠퍼스 · 학과 층만. 전국 층 항목에도 school 칸이 붙어 오는 일이 있어(학생회 계정이 올린 브랜드 혜택) 층으로 거른다 */
export function schoolKey(i: HubItem): string | null {
  const lv = levelOf(i);
  if (lv !== "campus" && lv !== "dept") return null;
  // 새 스냅샷(school_code 칸이 있음)은 그 칸만 믿는다 — 옛 school 칸엔 정부24 항목 기본값 「경북대」가 남아 있다
  if (i.school_code !== undefined) return i.school_code || null;
  return i.school ? i.school.trim() || null : null;
}

/** 시도 코드. 전국 · 온라인이면 null. 지역층인데 못 정하면 null(화면은 「지역 미상」) */
export function regionOf(i: HubItem): string | null {
  if (i.region !== undefined) return i.region && SIDO_BY_CODE[i.region] ? i.region : null;
  const lv = levelOf(i);
  if (lv === "nation") return null;
  const sc = i.school?.trim();
  if ((lv === "campus" || lv === "dept") && sc) {
    const r = SCHOOL_REGION_FALLBACK[sc] ?? sidoFromText(sc);
    if (r) return r;
  }
  return sidoFromText(i.where) ?? sidoFromText(i.scope);
}

/** 학교 안 단위 키 — unit_code(새 칸)가 있으면 그것, 없으면 조직 이름(단과대 · 학과 · 학생회) */
export function unitOf(i: HubItem): string | null {
  const lv = levelOf(i);
  if (lv !== "campus" && lv !== "dept") return null;
  if (i.unit_code) return i.unit_code;
  return unitName(i);
}
/** 단위 이름(화면용) */
function unitName(i: HubItem): string | null {
  const org = (i.org ?? "").replace(/\s*제휴$/, "").trim();
  if (org) return org;
  const w = i.where?.split(" · ")[1]?.trim();
  return w || null;
}

/** 지금 고른 경로 — 비어 있으면 전국(전체) */
export interface Path { region: string | null; school: string | null; unit: string | null }
export const ROOT: Path = { region: null, school: null, unit: null };

/** 시도 → 권역. 백엔드 astro/hub.py ZONE_OF 와 같은 표(hub_api_regions.md §2 geo.zones) — 앱 API 와 같은 규칙으로 거르기 위해 */
export const ZONE_OF: Record<string, string> = {
  seoul: "capital", incheon: "capital", gyeonggi: "capital",
  daejeon: "chungcheong", sejong: "chungcheong", chungbuk: "chungcheong", chungnam: "chungcheong",
  gwangju: "honam", jeonbuk: "honam", jeonnam: "honam", daegu: "daegyeong", gyeongbuk: "daegyeong",
  busan: "dongnam", ulsan: "dongnam", gyeongnam: "dongnam", gangwon: "gangwon", jeju: "jeju",
};

/**
 * 「내 시도」 권역까지 포함해서 이 항목이 보이는가 — 백엔드 `_in_area` 와 같은 규칙.
 * 전국(region · zone 없음)은 보인다. 시도가 있으면 같은 시도 또는 같은 권역(대구 ↔ 경북). 수도권 · 비수도권만 말하는 항목은 내 시도가 그쪽일 때만.
 * 학교 · 학과 층은 항목 시도(없으면 학교 소재지)로 본다. 다른 학교 항목이 섞이는 건 호출하는 쪽이 school 로 거른다.
 */
export function inArea(i: HubItem, region: string): boolean {
  const zone = ZONE_OF[region];
  const lv = levelOf(i);
  const r = regionOf(i);
  if (lv === "campus" || lv === "dept") return !r || r === region || ZONE_OF[r] === zone;
  const z = i.zone ?? null;
  if (!r && !z) return true;
  if (r) return r === region || ZONE_OF[r] === zone;
  if (z === "capital") return zone === "capital";
  if (z === "noncapital") return zone !== "capital";
  return z === zone;
}

/**
 * 경로 안 항목.
 *  - 시도만 고름(대구): 그 시도 + 같은 권역(대구경북: 경산 · 상주캠퍼스 등 경북 항목) + 전국 대상 — 앱 API 와 같은 규칙
 *  - 학교를 고름: 그 학교 캠퍼스 · 학과 항목(학생회는 학교 일치만, 상권 · 공공 글은 학교 시도 · 권역이면) + 전국 프랜차이즈 · 브랜드 · 공공 + 그 캠퍼스 근방(소재 시도 · 권역)의 지역 항목. 다른 학교 항목은 뺀다
 *  - 단위까지 고름: 그 단위만(드릴다운)
 */
export function inPath(i: HubItem, p: Path): boolean {
  const lv = levelOf(i);
  if (p.unit) return schoolKey(i) === p.school && unitOf(i) === p.unit;
  if (p.school) {
    if (schoolKey(i) === p.school) return true;
    if (lv === "nation") return true;
    if (!p.region) return false;
    // 학교 이름이 붙은 상권 · 공공 글(영대 앞 가게: 층 campus · 출처 학생회 아님)은 학교가 아니라 지역으로 — 백엔드 _in_area 와 같게
    if ((lv === "campus" || lv === "dept") && i.layer !== "campus") return inArea(i, p.region);
    return lv === "region" && inArea(i, p.region);
  }
  if (p.region) return inArea(i, p.region);
  return true;
}

/** 「학생 시점」 — 시도 · 학교 경로는 이미 위층(전국 · 권역 · 근방)을 포함한다. 시도 짐작이 어긋난 학교 항목만 한 번 더 건진다 */
export function inStudentView(i: HubItem, p: Path): boolean {
  if (inPath(i, p)) return true;
  const lv = levelOf(i);
  if (lv === "nation") return true;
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

/** 목록 한 줄 = 캠페인 묶음 하나. 칸 건수도 묶음 수로 세서 눌렀을 때 줄 수와 맞춘다 */
const rowKey = (i: HubItem) => i.group_key || `#${i.id}`;
const addTo = (m: Map<string, Set<string>>, k: string, v: string) => { const s = m.get(k); if (s) s.add(v); else m.set(k, new Set([v])); };

/** 시도 · 학교별 건수. geo(학교 목록 · 출처 수)가 오면 0건짜리도 이름과 출처 상태가 붙는다 — O(항목 + geo 학교) */
export function coverage(items: HubItem[], geo: HubGeo | null | undefined): Coverage {
  const reg = new Map<string, Set<string>>();
  const schRows = new Map<string, Set<string>>();
  const sch = new Map<string, SchoolStat>();
  const nat = new Set<string>();
  const srcR = geo?.sources?.region, srcS = geo?.sources?.school;
  for (const i of items) {
    const r = regionOf(i), rk = rowKey(i);
    if (r) addTo(reg, r, rk);
    else if (levelOf(i) === "nation") nat.add(rk);
    const k = schoolKey(i);
    if (k) {
      addTo(schRows, k, rk);
      const cur = sch.get(k);
      if (!cur) sch.set(k, { key: k, name: i.school || k, region: r, n: 0, sources: srcS?.[k] ?? srcS?.[PIN_CODE[k] ?? ""] ?? null, pinned: false, aliases: [] });
      else if (!cur.region && r) cur.region = r;
    }
  }
  for (const [k, s] of schRows) sch.get(k)!.n = s.size;
  /** 이름 · 별칭 → 학교 칸. 옛 스냅샷(school 이름 키)과 geo(코드 키)를 이름으로 짝짓는다 */
  const byName = new Map<string, SchoolStat>();
  for (const s of sch.values()) byName.set(s.name, s);
  for (const g of geo?.schools ?? []) {
    const nm = g.short || g.name;
    const names = [g.name, nm, ...(g.aliases ?? [])];
    const cur = sch.get(g.code) ?? names.map((x) => byName.get(x)).find(Boolean);
    const src = srcS?.[g.code] ?? (g.has_sources ? 1 : g.has_sources === false ? 0 : null);
    if (cur) {
      cur.name = nm; cur.region = cur.region ?? g.region ?? null; cur.aliases = names;
      if (cur.sources == null) cur.sources = src;
      names.forEach((x) => byName.set(x, cur));
    } else {
      const s: SchoolStat = { key: g.code, name: nm, region: g.region ?? null, n: 0, sources: src, pinned: false, aliases: names };
      sch.set(g.code, s);
      names.forEach((x) => { if (!byName.has(x)) byName.set(x, s); });
    }
  }
  // 빠른 선택 학교는 0건이어도 늘 보인다 — 출처가 없는 게 곧 할 일이다
  for (const p of PINNED_SCHOOLS) {
    const hit = sch.get(p.code) ?? byName.get(p.name);
    if (hit) { hit.pinned = true; if (hit.sources == null) hit.sources = srcS?.[p.code] ?? null; }
    else sch.set(p.code, { key: p.code, name: p.name, region: p.region, n: 0, sources: srcS?.[p.code] ?? null, pinned: true, aliases: [p.name] });
  }
  return {
    national: nat.size,
    nationalSources: geo?.sources?.national ?? null,
    regions: SIDO.map((s) => ({ code: s.code, n: reg.get(s.code)?.size ?? 0, sources: srcR?.[s.code] ?? null })),
    schools: [...sch.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko")),
  };
}

/** 학교 안 단위별 건수(묶음 수). 키는 unit_code 또는 이름, 이름은 geo.units → 항목 조직 이름 */
export function units(items: HubItem[], school: string, geo?: HubGeo | null): { key: string; name: string; n: number }[] {
  const names = new Map<string, string>((geo?.units ?? []).map((u) => [u.code, u.name]));
  const m = new Map<string, { name: string; rows: Set<string> }>();
  for (const i of items) {
    if (schoolKey(i) !== school) continue;
    const k = unitOf(i);
    if (!k) continue;
    const cur = m.get(k) ?? { name: names.get(k) ?? unitName(i) ?? k, rows: new Set<string>() };
    cur.rows.add(rowKey(i));
    m.set(k, cur);
  }
  return [...m.entries()].map(([key, v]) => ({ key, name: v.name, n: v.rows.size })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko"));
}

/** 권역 이름 — 시도 없이 권역만 있는 지역층 칩에 */
export const ZONE_LABEL: Record<string, string> = {
  capital: "수도권", noncapital: "비수도권", chungcheong: "충청", honam: "호남", daegyeong: "대구경북", dongnam: "부울경", gangwon: "강원", jeju: "제주",
};

export const LEVEL_LABEL: Record<HubLevel, string> = { nation: "전국 공통", region: "지역", campus: "캠퍼스", dept: "학과 · 학생회" };
