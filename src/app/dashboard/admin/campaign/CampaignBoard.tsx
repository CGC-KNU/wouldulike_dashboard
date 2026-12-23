"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconExternalLink, IconPlus, IconRefresh } from "@tabler/icons-react";
import { Button, Empty, Notice, Segmented, Select, Spinner, focusRing, surface } from "../_shared/ui";
import {
  BoardError, live, matchSat, readWorkspace, saveWorkspace, stageOf, todayKst, periodLabel,
  type BoardCampaign, type SatStore, type Stage, type Workspace,
} from "./campaignApi";
import { CampaignForm, CampaignDetail, StagePill } from "./CampaignPanels";
import StoreDb from "./StoreDb";
import { canIssueCouponCodes } from "@/lib/coupons/access";

/**
 * Campaign — 아윤(Marketing Lead) 「연간 캠페인 보드」를 세틀라이트 화면으로(1213 민열님).
 * 캠페인 일정 · 콘셉트 · 참여 매장 · 혜택의 정본은 아윤의 공유 DB 하나. 이 화면과 원본 사이트가 같은 데이터를 같은 규칙으로 읽고 쓴다
 * (campaignApi.ts). 원본은 「원본 보드」 링크로 언제든 연다.
 *
 *   보드: 연간(12달 격자) · 월별(한 달 카드 목록). 카드 → 오른쪽 상세(단계 · 기획 · 참여 매장 · 매장별 혜택).
 *   매장 DB: 캠퍼스 · 업종 · 세틀라이트 상태로 거르기. 각 매장에 세틀라이트 계약 · 플랜 · 파트너 모드 뱃지.
 *   변경은 백엔드가 10분마다 #sat-campaign 에 알린다(원본 사이트에서 고친 것도).
 */
export const CAMPAIGN_BOARD_URL = "https://ayun-jeong.github.io/wouldulike-campaign/";

type View = "year" | "month" | "stores";
type SatState = { stores: SatStore[]; available: boolean } | null;

export default function CampaignBoard({ username }: { username?: string | null } = {}) {
  const [ws, setWs] = useState<Workspace | null>(null);
  const [err, setErr] = useState("");
  const [sat, setSat] = useState<SatState>(null);
  const [view, setView] = useState<View>("year");
  const today = todayKst();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ month: number; edit?: BoardCampaign } | null>(null);
  const [toast, setToast] = useState("");
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      setWs(live(await readWorkspace()));
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    fetch("/api/campaign/stores", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { stores: [], available: false }))
      .then((d: SatState) => setSat(d))
      .catch(() => setSat({ stores: [], available: false }));
  }, []);
  // 원본처럼 15초마다 새 판이 있으면 받는다 — 무언가 열려 있거나 저장 중이면 건너뛴다
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden || busy.current || openId || form) return;
      try {
        const next = live(await readWorkspace());
        setWs((cur) => (!cur || next.revision > cur.revision ? next : cur));
      } catch { /* 다음 바퀴 */ }
    }, 15_000);
    return () => clearInterval(t);
  }, [openId, form]);

  const say = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((cur) => (cur === m ? "" : cur)), 4500);
  }, []);

  /** 저장 한 번 — 성공하면 새 판으로 바꾸고 true. 실패는 말로 올린다(throw 하지 않음) */
  const save = useCallback(async (mutate: (w: Workspace) => void, done?: string): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      setWs(await saveWorkspace(mutate));
      if (done) say(done);
      return true;
    } catch (e) {
      say(e instanceof BoardError || (e instanceof Error && e.message) ? (e as Error).message : "저장하지 못했습니다.");
      return false;
    } finally {
      busy.current = false;
    }
  }, [say]);

  /** 보드 매장 id → 세틀라이트 매장 */
  const satOf = useMemo(() => {
    const m = new Map<string, SatStore | null>();
    if (ws && sat?.available) for (const s of ws.stores) m.set(s.id, matchSat(s, sat.stores));
    return m;
  }, [ws, sat]);

  const years = useMemo(() => {
    const y = Number(today.slice(0, 4));
    const set = new Set([y - 1, y, y + 1, year, ...(ws?.campaigns ?? []).map((c) => Number(c.start.slice(0, 4))).filter(Boolean)]);
    return [...set].sort((a, b) => a - b);
  }, [ws, year, today]);

  const inYear = useMemo(
    () => (ws?.campaigns ?? []).filter((c) => Number(c.start.slice(0, 4)) === year).sort((a, b) => a.start.localeCompare(b.start)),
    [ws, year],
  );
  const opened = openId ? ws?.campaigns.find((c) => c.id === openId) ?? null : null;
  const liveStores = (ws?.stores ?? []).filter((s) => !s.deleted);
  const linkedCount = new Set(inYear.flatMap((c) => c.links.map((l) => l.storeId))).size;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 md:px-6 pt-5 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold text-gray-900 tracking-[-0.025em]">연간 캠페인 보드</h1>
          <p className="text-[12.5px] text-gray-500 mt-1">
            일정 · 콘셉트 · 참여 매장 · 혜택은 여기 한 곳 · 담당 아윤 · 바뀌면 #sat-campaign 알림
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<View>
            label="보기"
            value={view}
            onChange={setView}
            options={[{ key: "year", label: "연간" }, { key: "month", label: "월별" }, { key: "stores", label: "매장 DB" }]}
          />
          <Button size="md" variant="ghost" icon={<IconRefresh />} onClick={() => void load()} aria-label="새로고침" />
          <a href={CAMPAIGN_BOARD_URL} target="_blank" rel="noopener noreferrer"
            className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[12.5px] font-semibold text-navy hover:bg-navy/[0.06] ${focusRing}`}>
            원본 보드 새 창에서 열기<IconExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      {err && !ws && (
        <div className={surface}>
          <Empty title="공유 보드를 불러오지 못했습니다" detail={`${err} 원본 보드는 새 창에서 열 수 있습니다.`} action={<Button onClick={() => void load()}>다시 불러오기</Button>} />
        </div>
      )}
      {!ws && !err && (
        <div className="flex items-center gap-2 py-16 justify-center text-[13px] text-gray-500"><Spinner size={18} />공유 보드 읽는 중</div>
      )}

      {ws && view !== "stores" && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Select aria-label="연도" value={year} onChange={(e) => setYear(Number(e.target.value))} className="!w-[104px]">
              {years.map((y) => <option key={y} value={y}>{y}년</option>)}
            </Select>
            {view === "month" && (
              <Select aria-label="달" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="!w-[88px]">
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}월</option>)}
              </Select>
            )}
            <span className="text-[12.5px] text-gray-500 ml-1">
              캠페인 <b className="text-gray-900 tabular-nums">{inYear.length}</b>개 · 연결 매장 <b className="text-gray-900 tabular-nums">{linkedCount}</b>곳
            </span>
            <div className="ml-auto">
              <Button variant="primary" icon={<IconPlus />} onClick={() => setForm({ month: view === "month" ? month : Number(today.slice(5, 7)) })}>캠페인 추가</Button>
            </div>
          </div>
          {view === "year" ? (
            <YearGrid year={year} campaigns={inYear} today={today} onOpen={setOpenId} onAdd={(m) => setForm({ month: m })} />
          ) : (
            <MonthList campaigns={inYear.filter((c) => Number(c.start.slice(5, 7)) === month)} month={month} today={today}
              storeName={(id) => ws.stores.find((s) => s.id === id)?.name ?? "(삭제된 매장)"} onOpen={setOpenId} onAdd={() => setForm({ month })} />
          )}
        </>
      )}

      {ws && view === "stores" && <StoreDb ws={ws} sat={sat} satOf={satOf} save={save} />}

      {form && ws && (
        <CampaignForm
          year={year}
          month={form.month}
          edit={form.edit}
          onClose={() => setForm(null)}
          save={save}
          onSaved={(id, startYear) => { setForm(null); setYear(startYear); if (!form.edit) setOpenId(id); }}
        />
      )}
      {opened && ws && !form && (
        <CampaignDetail
          c={opened}
          ws={ws}
          sat={sat}
          satOf={satOf}
          liveStores={liveStores}
          onClose={() => setOpenId(null)}
          onEdit={() => setForm({ month: Number(opened.start.slice(5, 7)), edit: opened })}
          save={save}
          canIssue={canIssueCouponCodes(username)}
        />
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] rounded-[12px] bg-gray-900 px-4 py-2.5 text-[13px] font-medium text-white shadow-lg animate-[slideover-in_200ms_ease-out] motion-reduce:animate-none">
          {toast}
        </div>
      )}
      {err && ws && <div className="mt-4"><Notice tone="amber" title="최신 판을 못 읽었습니다">{err}</Notice></div>}
    </div>
  );
}

/* ─────────────── 연간 격자 ─────────────── */

function YearGrid({ year, campaigns, today, onOpen, onAdd }: {
  year: number; campaigns: BoardCampaign[]; today: string; onOpen: (id: string) => void; onAdd: (m: number) => void;
}) {
  const thisMonth = Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : 0;
  return (
    <div className="space-y-5">
      {["상반기", "하반기"].map((half, h) => (
        <section key={half}>
          <h2 className="text-[12px] font-semibold text-gray-500 mb-2">{half}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {Array.from({ length: 6 }, (_, i) => {
              const m = h * 6 + i + 1;
              const list = campaigns.filter((c) => Number(c.start.slice(5, 7)) === m);
              return (
                <div key={m} className={`${surface} !rounded-[14px] p-2.5 flex flex-col gap-2 min-h-[132px] ${m === thisMonth ? "ring-1 ring-navy/25" : ""}`}>
                  <div className="flex items-center justify-between px-0.5">
                    <h3 className={`text-[13px] font-bold ${m === thisMonth ? "text-navy" : "text-gray-800"}`}>{m}월</h3>
                    {list.length > 0 && <span className="text-[11px] text-gray-400 tabular-nums">{list.length}</span>}
                  </div>
                  {list.map((c) => <CampaignCard key={c.id} c={c} today={today} onOpen={onOpen} />)}
                  <button type="button" onClick={() => onAdd(m)} aria-label={`${m}월 캠페인 추가`}
                    className={`mt-auto h-8 rounded-[9px] border border-dashed border-gray-300 text-[12px] font-semibold text-gray-500 hover:border-navy/40 hover:text-navy hover:bg-navy/[0.03] transition-colors ${focusRing}`}>
                    + 추가
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function CampaignCard({ c, today, onOpen }: { c: BoardCampaign; today: string; onOpen: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(c.id)}
      className={`text-left rounded-[11px] border border-black/[0.06] bg-white px-2.5 py-2 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-16px_rgba(5,0,114,0.45)] active:scale-[0.99] motion-reduce:hover:translate-y-0 ${focusRing}`}>
      <StagePill stage={stageOf(c, today)} />
      <p className="mt-1.5 text-[13px] font-bold text-gray-900 leading-snug line-clamp-2">{c.name || "이름 없는 캠페인"}</p>
      <p className="text-[11.5px] text-gray-500 mt-0.5 tabular-nums">{periodLabel(c)}</p>
      <p className="text-[11.5px] text-gray-500">{c.links.length ? `매장 ${c.links.length}곳` : "매장 모집 대기"}</p>
    </button>
  );
}

/* ─────────────── 월별 목록 ─────────────── */

function MonthList({ campaigns, month, today, storeName, onOpen, onAdd }: {
  campaigns: BoardCampaign[]; month: number; today: string; storeName: (id: string) => string; onOpen: (id: string) => void; onAdd: () => void;
}) {
  if (!campaigns.length) {
    return (
      <div className={surface}>
        <Empty title={`${month}월에 시작하는 캠페인이 없습니다`} detail="캠페인을 추가하면 원본 보드에도 같이 보입니다." action={<Button onClick={onAdd} icon={<IconPlus />}>{month}월 캠페인 추가</Button>} />
      </div>
    );
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {campaigns.map((c) => {
        const st: Stage = stageOf(c, today);
        return (
          <button key={c.id} type="button" onClick={() => onOpen(c.id)}
            className={`${surface} text-left p-4 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-16px_rgba(5,0,114,0.35)] motion-reduce:hover:translate-y-0 ${focusRing}`}>
            <div className="flex items-center gap-2">
              <StagePill stage={st} />
              <span className="text-[12px] text-gray-500 tabular-nums">{periodLabel(c)}</span>
            </div>
            <p className="mt-2 text-[16px] font-bold text-gray-900">{c.name || "이름 없는 캠페인"}</p>
            {c.concept && <p className="mt-1 text-[13px] text-gray-600 line-clamp-2">{c.concept}</p>}
            <p className="mt-2 text-[12px] text-gray-500">
              {c.links.length ? `매장 ${c.links.length}곳 · ${c.links.slice(0, 3).map((l) => storeName(l.storeId)).join(", ")}${c.links.length > 3 ? " 외" : ""}` : "매장 모집 대기"}
            </p>
          </button>
        );
      })}
    </div>
  );
}
