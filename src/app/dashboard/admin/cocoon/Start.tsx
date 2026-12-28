"use client";

import { useMemo, useState } from "react";
import { IconBuildingStore, IconConfetti, IconExternalLink, IconSpeakerphone, IconTicket, IconToolsKitchen2 } from "@tabler/icons-react";
import { Button, Chip, Empty, FilterPills, Input, Notice, Select, Spinner, agoLabel, focusRing, surface } from "../_shared/ui";
import { campusOf, contractEnded, periodLabel, stageOf, todayKst, type BoardCampaign, type SatStore } from "../campaign/campaignApi";
import { StagePill } from "../campaign/CampaignPanels";
import type { HubFeed } from "../hub/hubApi";
import { isPopup } from "../hub/pull";
import { CARD_MAX, TYPE_LABEL, webUrl, type Deck, type DeckType } from "@/lib/cocoon/deck";
import { hubBig, hubBrand, hubCheck, hubPeriod, hubPicks, hubWho, tidy, type HubArea, type HubCut, type Usual } from "@/lib/cocoon/auto";
import type { safeBoard } from "@/lib/cocoon/campaign";

/** 첫 화면 — 종류를 고르고 내용을 고르면 표지부터 마지막 장까지 초안이 나온다(1228 아윤) */

type Sat = { stores: SatStore[]; available: boolean } | null;
const KINDS: { key: DeckType; icon: React.ReactNode; from: string }[] = [
  { key: "camp", icon: <IconTicket />, from: "캠페인 보드에서" },
  { key: "pop", icon: <IconConfetti />, from: "허브 혜택에서" },
  { key: "month", icon: <IconToolsKitchen2 />, from: "매장 여러 곳에서" },
  { key: "shop", icon: <IconBuildingStore />, from: "매장 한 곳에서" },
  { key: "notice", icon: <IconSpeakerphone />, from: "직접 적기" },
];
/** 표지와 마지막 장을 빼고 넣을 수 있는 수 */
const PICK_MAX = CARD_MAX - 2;
const PAGE = 60;

export interface StartProps {
  ws: ReturnType<typeof safeBoard> | null; err: string; waiting: boolean; checked: boolean; busy: boolean; saved: Deck | null; sat: Sat; usual: Usual[] | null;
  hub: HubFeed | "err" | null; onHub: () => void;
  onCampaign: (c: BoardCampaign) => void; onPop: (ids: number[]) => void; onMonth: (rids: number[], month: number) => void; onShop: (rid: number) => void;
  onBlank: (t: DeckType) => void; onResume: () => void; onReload: () => void;
}

export default function Start(p: StartProps) {
  const { saved, checked, busy } = p;
  const [kind, setKind] = useState<DeckType>("camp");
  // 하던 작업이 있으면 새로 시작하기 전에 한 번 묻는다 — 자동 저장 자리는 하나뿐이다
  const [ask, setAsk] = useState<{ go: () => void; name: string } | null>(null);
  const begin = (name: string, go: () => void) => {
    if (!saved) return go();
    setAsk({ go: () => { setAsk(null); go(); }, name });
    window.scrollTo({ top: 0 });
  };
  const blank = <Button size="sm" variant="ghost" disabled={!checked || busy} onClick={() => begin(`${TYPE_LABEL[kind]} 빈 틀`, () => p.onBlank(kind))}>빈 틀로 시작</Button>;

  return (
    <div className="space-y-5">
      {ask ? (
        <Notice tone="amber" title={`「${ask.name}」로 새로 시작하면 하던 작업이 사라집니다`}>
          <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="primary" onClick={ask.go}>새로 시작</Button><Button size="sm" onClick={p.onResume}>하던 작업 이어서 하기</Button><Button size="sm" variant="ghost" onClick={() => setAsk(null)}>취소</Button></div>
        </Notice>
      ) : saved && (
        <div className={`${surface} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <p className="text-[13px] text-gray-700">하던 작업: <b className="text-gray-900">{saved.from || TYPE_LABEL[saved.type]}</b>, 카드 {saved.cards.length}장</p>
          <Button size="sm" onClick={p.onResume}>이어서 하기</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5" role="group" aria-label="카드뉴스 종류">
        {KINDS.map((k) => (
          <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => { setKind(k.key); if (k.key === "pop" && !p.hub) p.onHub(); }}
            className={`${surface} flex items-center gap-3 px-4 py-3.5 text-left transition-shadow ${kind === k.key ? "ring-2 ring-navy" : "hover:bg-navy/[0.03]"} ${focusRing}`}>
            <span className={`[&>svg]:h-5 [&>svg]:w-5 ${kind === k.key ? "text-navy" : "text-gray-500"}`} aria-hidden="true">{k.icon}</span>
            <span className="min-w-0"><span className="block text-[14px] font-semibold text-gray-900">{TYPE_LABEL[k.key]}</span><span className="block text-[12px] text-gray-500">{k.from}</span></span>
          </button>
        ))}
      </div>
      {kind === "camp" && <Campaigns {...p} begin={begin} blank={blank} />}
      {kind === "pop" && <HubPick {...p} begin={begin} blank={blank} />}
      {kind === "month" && <StorePick key="month" {...p} begin={begin} blank={blank} many />}
      {kind === "shop" && <StorePick key="shop" {...p} begin={begin} blank={blank} />}
      {kind === "notice" && (
        <div className={surface}><Empty title="공지는 제목과 내용을 직접 적습니다" detail="표지, 공지 내용 두 장, 마무리 한 장이 있는 틀로 시작합니다." action={<Button variant="primary" disabled={!checked} onClick={() => begin("공지", () => p.onBlank("notice"))}>공지 틀로 시작</Button>} /></div>
      )}
    </div>
  );
}

type Sub = StartProps & { begin: (name: string, go: () => void) => void; blank: React.ReactNode };
const Loading = ({ what }: { what: string }) => <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-gray-500"><Spinner size={18} />{what} 읽는 중</div>;
const Head = ({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) => (
  <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-[14px] font-semibold text-gray-900">{title}</h2>{children}</div>
);
/** 고른 뒤 누르는 줄 — 목록이 길어도 늘 보이게 아래에 붙인다. 오른쪽은 Satty 가 떠 있는 자리라 비운다 */
const Bar = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <div className="sticky bottom-20 z-20 mt-3 flex items-center justify-between gap-3 rounded-[14px] border border-black/[0.08] bg-white py-2.5 pl-4 pr-[68px] shadow-lg md:bottom-4">
    <p className="min-w-0 truncate text-[13px] text-gray-700" aria-live="polite">{text}</p>
    <div className="flex shrink-0 items-center gap-2">{children}</div>
  </div>
);
const row = (on: boolean) => `flex cursor-pointer items-start gap-3 px-4 py-3 ${on ? "bg-navy/[0.05]" : "hover:bg-navy/[0.03]"} has-[:disabled]:cursor-default has-[:disabled]:opacity-50`;
const box = "mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#050072]";

/* ─────────────── 캠페인 ─────────────── */

function Campaigns({ ws, err, waiting, begin, blank, onCampaign, onReload }: Sub) {
  const today = todayKst();
  const list = (ws?.campaigns ?? []).filter((c) => stageOf(c, today) !== "종료").sort((a, b) => a.start.localeCompare(b.start));
  const past = (ws?.campaigns ?? []).filter((c) => stageOf(c, today) === "종료").sort((a, b) => b.start.localeCompare(a.start)).slice(0, 6);
  const item = (c: BoardCampaign) => (
    <button key={c.id} type="button" disabled={waiting} onClick={() => begin(c.name, () => onCampaign(c))}
      className={`${surface} p-4 text-left transition-[transform,box-shadow] duration-200 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_14px_30px_-16px_rgba(5,0,114,0.35)] disabled:opacity-60 motion-reduce:hover:translate-y-0 ${focusRing}`}>
      <span className="flex items-center gap-2"><StagePill stage={stageOf(c, today)} /><span className="text-[12px] tabular-nums text-gray-500">{periodLabel(c)}</span></span>
      <span className="mt-2 block text-[16px] font-bold text-gray-900">{c.name || "이름 없는 캠페인"}</span>
      <span className="mt-1 block text-[12px] text-gray-500">{c.links.length ? `매장 ${c.links.length}곳` : "참여 매장 없음"}</span>
    </button>
  );
  const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
  return (
    <section>
      <Head title={<>캠페인 고르기{ws && waiting && <span className="flex items-center gap-1.5 text-[12px] font-normal text-gray-500"><Spinner size={14} />매장과 쿠폰 코드 읽는 중</span>}</>}>{blank}</Head>
      {err && !ws ? <div className={surface}><Empty title="캠페인을 불러오지 못했습니다" detail={err} action={<Button onClick={onReload}>다시 불러오기</Button>} /></div>
        : !ws ? <Loading what="캠페인" />
        : list.length ? <div className={grid}>{list.map(item)}</div>
        : <div className={surface}><Empty title="준비 중이거나 진행 중인 캠페인이 없습니다" detail="Campaign 에서 캠페인을 추가하면 여기에 보입니다." /></div>}
      {past.length > 0 && <><h3 className="mb-2 mt-5 text-[12px] font-semibold text-gray-500">끝난 캠페인</h3><div className={grid}>{past.map(item)}</div></>}
    </section>
  );
}

/* ─────────────── 팝업과 세일 (허브) ─────────────── */

function HubPick({ hub, onHub, checked, busy, begin, blank, onPop }: Sub) {
  const [cut, setCut] = useState<HubCut>("all");
  const [area, setArea] = useState<HubArea>("all");
  const [q, setQ] = useState("");
  const [more, setMore] = useState(PAGE);
  const [picked, setPicked] = useState<number[]>([]);
  const today = todayKst();
  const feed = hub && hub !== "err" ? hub : null;
  const list = useMemo(() => (feed ? hubPicks(feed.items, today, cut, area, q) : []), [feed, today, cut, area, q]);
  const toggle = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <section>
      <Head title={<>혜택 고르기{feed && <span className="text-[12px] font-normal text-gray-500">허브 갱신 {agoLabel(feed.synced_at)}</span>}</>}>{blank}</Head>
      {hub === "err" ? <div className={surface}><Empty title="허브를 불러오지 못했습니다" action={<Button onClick={onHub}>다시 불러오기</Button>} /></div>
        : !feed ? <Loading what="허브 혜택" /> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="w-full sm:w-64"><Input type="search" aria-label="혜택 찾기" placeholder="브랜드, 장소, 내용" value={q} onChange={(e) => { setQ(e.target.value); setMore(PAGE); }} /></div>
            <FilterPills<HubCut> soft label="종류" value={cut} onChange={(v) => { setCut(v); setMore(PAGE); }} options={[{ key: "all", label: "전체" }, { key: "popup", label: "팝업" }, { key: "sale", label: "할인과 혜택" }]} />
            <FilterPills<HubArea> soft label="지역" value={area} onChange={(v) => { setArea(v); setMore(PAGE); }} options={[{ key: "all", label: "모든 지역" }, { key: "near", label: "대구 경북" }, { key: "nation", label: "전국" }]} />
          </div>
          <p className="mb-2 text-[12px] text-gray-500">{list.length}건. 검수를 통과하고 기간이 남은 것만 보입니다.</p>
          {list.length ? (
            <ul className={`${surface} divide-y divide-black/[0.06] overflow-hidden`}>
              {list.slice(0, more).map((i) => {
                const on = picked.includes(i.id), url = webUrl(i.source_url) || webUrl(i.link_best), big = hubBig(i), who = hubWho(i);
                return (
                  <li key={i.id} className={`flex items-start ${on ? "bg-navy/[0.05]" : ""}`}>
                    <label className={`${row(false)} min-w-0 flex-1`}>
                      <input type="checkbox" className={box} checked={on} disabled={!on && picked.length >= PICK_MAX} onChange={() => toggle(i.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-gray-900">{tidy(i.title)}{big && <span className="ml-2 text-navy">{big}</span>}</span>
                        <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-relaxed text-gray-600">{tidy(i.benefit)}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-gray-500">
                          <Chip tone={isPopup(i) ? "blue" : "gray"}>{isPopup(i) ? "팝업" : "혜택"}</Chip>
                          <Chip tone={i.review_state === "approved" ? "green" : "gray"}>{hubCheck(i)}</Chip>
                          <span className="font-medium text-gray-700">{hubPeriod(i)}</span>
                          <span>{hubBrand(i) || i.account}</span>
                          {i.place && !hubBrand(i).includes(tidy(i.place)) && <span>{tidy(i.place)}</span>}
                          {who && <span>대상 {who}</span>}
                          {(i.used?.length ?? 0) > 0 && <Chip tone="amber">이미 사용함</Chip>}
                        </span>
                      </span>
                    </label>
                    {url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${tidy(i.title)} 원문 새 창`} className={`m-2 flex h-9 shrink-0 items-center gap-1 rounded-[9px] px-2 text-[12px] font-medium text-gray-600 hover:bg-black/[0.05] ${focusRing}`}>원문<IconExternalLink size={14} aria-hidden="true" /></a>}
                  </li>
                );
              })}
            </ul>
          ) : <div className={surface}><Empty title="조건에 맞는 혜택이 없습니다" detail="검색어나 지역을 바꿔 보세요." /></div>}
          {list.length > more && <div className="mt-3 text-center"><Button size="sm" onClick={() => setMore(more + PAGE)}>{Math.min(PAGE, list.length - more)}건 더 보기</Button></div>}
          <Bar text={picked.length ? `${picked.length}건 고름. 고른 순서대로 들어갑니다` : "카드에 넣을 혜택을 골라 주세요"}>
            {picked.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked([])}>모두 빼기</Button>}
            <Button variant="primary" disabled={!checked || busy || !picked.length} onClick={() => begin("팝업과 세일", () => onPop(picked))}>초안 만들기</Button>
          </Bar>
        </>
      )}
    </section>
  );
}

/* ─────────────── 매장 고르기 (이달의 쿠폰은 여러 곳, 매장 소개는 한 곳) ─────────────── */

/** 25일부터는 다음 달 것을 만든다고 본다 */
const defaultMonth = (today: string) => { const m = Number(today.slice(5, 7)); return Number(today.slice(8, 10)) >= 25 ? (m % 12) + 1 : m; };

function StorePick({ sat, usual, waiting, checked, busy, begin, blank, onMonth, onShop, many }: Sub & { many?: boolean }) {
  const today = todayKst();
  const [q, setQ] = useState("");
  const [campus, setCampus] = useState("all");
  const [month, setMonth] = useState(() => defaultMonth(today));
  const [picked, setPicked] = useState<number[]>([]);
  const area = (s: SatStore) => (s.campus ? campusOf({ area: s.campus }) : "캠퍼스 미정");
  const all = useMemo(() => (sat?.stores ?? []).filter((s) => !contractEnded(s, today)).sort((a, b) => a.name.localeCompare(b.name, "ko")), [sat, today]);
  const campuses = [...new Set(all.map(area))].sort((a, b) => a.localeCompare(b, "ko"));
  const coupon = new Map((usual ?? []).map((u) => [u.restaurant_id, u]));
  const has = (s: SatStore) => (many && coupon.get(s.restaurant_id)?.benefit ? 1 : 0);
  const w = q.trim().replace(/\s/g, "").toLowerCase();
  const list = all.filter((s) => (campus === "all" || area(s) === campus) && s.name.replace(/\s/g, "").toLowerCase().includes(w)).sort((a, b) => has(b) - has(a));
  const toggle = (id: number) => setPicked((l) => (!many ? [id] : l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const only = sat?.stores.find((s) => s.restaurant_id === picked[0])?.name;
  return (
    <section>
      <Head title="매장 고르기">
        <div className="flex items-center gap-2">
          {many && <Select aria-label="몇 월 쿠폰" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}월</option>)}</Select>}
          {blank}
        </div>
      </Head>
      {!sat || waiting ? <Loading what="매장" />
        : !sat.available ? <div className={surface}><Empty title="세틀라이트 매장 목록을 읽지 못했습니다" detail="잠시 뒤 다시 열거나, 빈 틀로 시작해 직접 적어 주세요." /></div> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="w-full sm:w-64"><Input type="search" aria-label="매장 찾기" placeholder="매장 이름" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {campuses.length > 1 && <FilterPills soft label="캠퍼스" value={campus} onChange={setCampus} options={[{ key: "all", label: "전체" }, ...campuses.map((c) => ({ key: c, label: c }))]} />}
          </div>
          {many && !usual && <div className="mb-3"><Notice tone="amber" title="쿠폰 내용을 읽지 못했습니다">매장 이름과 주소는 채워지고, 쿠폰 혜택은 직접 적어야 합니다.</Notice></div>}
          {list.length ? (
            <ul className={`${surface} grid overflow-hidden sm:grid-cols-2 lg:grid-cols-3`}>
              {list.map((s) => {
                const on = picked.includes(s.restaurant_id), u = coupon.get(s.restaurant_id);
                return (
                  <li key={s.restaurant_id} className="border-b border-black/[0.06]">
                    <label className={`${row(on)} h-full`}>
                      <input type={many ? "checkbox" : "radio"} name="cocoon-store" className={box} checked={on} disabled={many && !on && picked.length >= PICK_MAX} onChange={() => toggle(s.restaurant_id)} />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-semibold text-gray-900">{s.name}</span>
                        <span className="block text-[12px] text-gray-500">{area(s)}</span>
                        {many && usual && <span className={`mt-0.5 block text-[12.5px] ${u?.benefit ? "text-navy" : "text-gray-500"}`}>{u?.benefit ? tidy([u.benefit, u.benefit_subtitle].filter(Boolean).join(", ")) : "등록된 한정쿠폰 없음"}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : <div className={surface}><Empty title="찾는 매장이 없습니다" detail="이름이나 캠퍼스를 바꿔 보세요." /></div>}
          <Bar text={!picked.length ? (many ? "쿠폰을 소개할 매장을 골라 주세요" : "소개할 매장을 골라 주세요") : many ? `${month}월, 매장 ${picked.length}곳` : only ?? ""}>
            {many && picked.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked([])}>모두 빼기</Button>}
            <Button variant="primary" icon={busy ? <Spinner size={14} /> : undefined} disabled={!checked || busy || !picked.length} onClick={() => begin(many ? `${month}월 이달의 쿠폰` : only ?? "매장 소개", () => (many ? onMonth(picked, month) : onShop(picked[0])))}>초안 만들기</Button>
          </Bar>
        </>
      )}
    </section>
  );
}
