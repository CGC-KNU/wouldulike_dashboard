import { IconFolder, IconMoodSmile, IconStar } from "@tabler/icons-react";

/**
 * 앱 목록의 정본 (1218 민열님) — 왼쪽 레일(AppRail)과 폰 아래 바(AppBar)가 **같은 목록 · 같은 순서 · 같은 아이콘**을 쓴다.
 * 전에는 레일 · 도크 · 런처가 목록을 따로 들고 있어서, 레일에서 뺀 Orbit 이 도크에는 남고 Hub 는 빠져 있었다.
 * 앱을 넣고 빼는 건 여기 한 곳에서만 한다. Orbit · Atlas 는 목록에서 뺐다(주소로는 열린다).
 */

/** 홈 바로 아래 — 흰 바탕 남색 선 아이콘(1209 · 1213 · 1214). 팀 로드맵(1228)이 맨 앞 */
export const TOP_APPS = ["roadmap", "hub", "campaign", "hubble", "cocoon"];
/** 일 순서 — 영업 · 마케팅이 위, 개발이 아래. Polaris 방향 지도(1122) · Drive 는 맨 아래(1123) */
export const WORK_APPS = ["astro", "papillon", "probe", "aether", "castor", "polaris", "playroom", "drive"];

export interface AppItem { key: string; name: string; subtitle?: string }

const NAME: Record<string, string> = { drive: "Drive", playroom: "세티" };
const HAS_ICON = new Set([...TOP_APPS, "papillon", "astro", "aether", "probe", "castor"]);

/** 권한으로 걸러진 제품들을 앱 목록 순서로. 목록에 없는 것(Orbit · Atlas)은 빠진다. */
export function orderApps(items: AppItem[], order: string[]): AppItem[] {
  return order.flatMap((k) => items.filter((i) => i.key === k).map((i) => ({ ...i, name: NAME[k] ?? i.name })));
}

/** 앱 아이콘 — 그림 파일이 있으면 그것, 없으면 기호. surface 는 놓이는 바탕(남색 레일 / 밝은 바) */
export function AppIcon({ k, size = 32, surface = "rail" }: { k: string; size?: number; surface?: "rail" | "light" }) {
  const radius = Math.round(size * 0.28);
  if (HAS_ICON.has(k)) {
    const outline = surface === "light" && TOP_APPS.includes(k) ? "ring-1 ring-black/[0.08]" : "";
    return <img src={`/satellite/${k}_app.svg`} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: radius }} className={`block ${outline}`} aria-hidden="true" />;
  }
  const Icon = k === "playroom" ? IconMoodSmile : k === "polaris" ? IconStar : IconFolder;
  return (
    <span style={{ width: size, height: size, borderRadius: radius }} className={`grid place-items-center text-white ${surface === "rail" ? "bg-white/10" : "bg-[#050072]"}`} aria-hidden="true">
      <Icon size={Math.round(size * 0.55)} stroke={1.9} />
    </span>
  );
}
