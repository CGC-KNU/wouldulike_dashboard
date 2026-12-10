"use client";

import { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@tabler/icons-react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Button, Card, FilterPills, Notice, PageHeader, Table, Td, Th } from "../_shared/ui";
import { AsOf, BAR_INK, BAR_NOW, BAR_PAST, Fold, FlowCard, md } from "./kit";
import { ERROR_KINDS, KIND_LABEL, SHAPE_LABEL, type AppErrors as Payload, type ErrorDay, type ErrorKind } from "@/lib/bigquery/appErrorsShape";

/**
 * Probe · 앱 에러 — 앱이 사용자에게 보인 에러를 화면 · 갈래별로 (1210 민찬 「app_error 수집」 → 「프로브에 추가」).
 *
 * 숫자는 GA4 `app_error`(lib/bigquery/appErrors.ts). 확정이 없는 날(오늘)은 당일분이라 잠정이다.
 * 앱이 에러를 남기기 시작한 건 에러 화면 통일(프론트 #26 · #27)이 들어간 배포부터라, 그 전 날은 0 이다.
 */

type RangeKey = "today" | "d7" | "d30";

const todayKst = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const rangeOf = (k: RangeKey) => {
  const t = todayKst();
  return { start: k === "today" ? t : addDays(t, k === "d7" ? -6 : -29), end: t };
};
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(n / d < 0.1 ? 1 : 0)}%` : "—");

/** 앱 화면 id → 이름. 모르는 id 는 그대로 보인다 */
const SCREEN_NAME: Record<string, string> = {
  "app.start": "앱 시작",
  "auth.login": "로그인",
  session: "로그인 풀림 창",
  "store.list": "식당 목록",
  "store.detail": "식당 상세",
  "store.nearby": "주변 맛집",
  "featured.detail": "기획전",
  "wallet.coupon": "쿠폰함",
  "wallet.stamp": "스탬프함",
  my: "마이",
  invite: "친구 초대",
  survey: "설문",
  match: "취향 매칭",
  "food.recommend": "음식 추천",
};
const screenName = (id: string) => SCREEN_NAME[id] ?? id;

function DayBars({ days, pick, label, unit }: { days: ErrorDay[]; pick: (d: ErrorDay) => number; label: string; unit: string }) {
  const rows = days.map((d) => ({ label: md(d.date), n: pick(d), provisional: d.provisional }));
  return (
    <div className="h-32 mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6b7280" }} interval={rows.length > 16 ? 6 : 0} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "rgba(99,102,241,0.08)" }}
            formatter={(n: number, _k, item) => [`${n}${unit}${item?.payload?.provisional ? " (잠정)" : ""}`, label]} labelFormatter={(l) => String(l)} />
          <Bar dataKey="n" radius={[3, 3, 0, 0]}>
            {rows.map((r) => <Cell key={r.label} fill={r.provisional ? BAR_NOW : BAR_PAST} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function AppErrors() {
  const [range, setRange] = useState<RangeKey>("d7");
  const [data, setData] = useState<(Payload & { as_of?: string }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (k: RangeKey) => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(`/api/probe/app-errors?${new URLSearchParams(rangeOf(k))}`, { cache: "no-store" });
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new Error(body?.detail ?? `읽기 실패 (${r.status})`);
      setData(body);
    } catch (e) {
      setData(null);
      setErr(e instanceof Error ? e.message : "읽기 실패");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(range); }, [load, range]);

  const span = data ? (data.start === data.end ? md(data.start) : `${md(data.start)}~${md(data.end)}`) : "";
  const kindRows = ([...ERROR_KINDS, "other"] as ErrorKind[]).filter((k) => (data?.kinds[k].errors ?? 0) > 0);
  const kindCols: ErrorKind[] = data && data.kinds.other.errors > 0 ? [...ERROR_KINDS, "other"] : [...ERROR_KINDS];
  const none = data && data.errors === 0;

  return (
    <>
      <PageHeader
        title="앱 에러"
        description="앱이 사용자에게 에러를 보인 횟수를 화면 · 원인별로 봅니다(GA4 app_error). 오늘은 잠정이고, 테스트 기기는 빠져 있습니다."
        actions={<><AsOf at={data?.as_of} /><Button icon={<IconRefresh />} onClick={() => void load(range)} disabled={loading}>다시 읽기</Button></>}
      />

      <div className="mb-4">
        <FilterPills soft label="기간" value={range} onChange={setRange}
          options={[{ key: "today", label: "오늘" }, { key: "d7", label: "최근 7일" }, { key: "d30", label: "최근 30일" }]} />
      </div>

      {err && <div className="mb-4"><Notice tone="red" title="앱 에러를 읽지 못했습니다">{err} — 0 이 아니라 모름입니다. 다시 읽어 주세요.</Notice></div>}

      {none && (
        <div className="mb-4">
          <Notice tone="blue" title={`${span} 에는 앱이 보인 에러가 없습니다`}>
            에러 기록은 에러 화면 통일(프론트 #26 · #27)이 들어간 앱 배포부터 남습니다. 그 버전이 아직 안 깔린 기기의 에러는 여기 안 잡힙니다.
          </Notice>
        </div>
      )}
      {data && data.missing.length > 0 && (
        <div className="mb-4">
          <Notice tone="amber" title="GA4 테이블이 없는 날이 있습니다">
            {data.missing.map(md).join(" · ")} — 그날은 0 이 아니라 모름입니다.
          </Notice>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 items-start mb-4">
        <FlowCard title={`에러를 본 기기 · ${span || "기간"}`} value={data?.err_devices} unit="대" loading={loading}
          sub={data ? (none ? `앱을 쓴 기기 ${data.active.toLocaleString()}대` : `앱을 쓴 기기 ${data.active.toLocaleString()}대 중 ${pct(data.err_devices, data.active)}`) : null}>
          {loading ? <div className="h-32 mt-3 rounded-lg bg-black/[0.03] animate-pulse" /> : data && <DayBars days={data.days} pick={(d) => d.err_devices} label="에러를 본 기기" unit="대" />}
        </FlowCard>
        <FlowCard title={`에러가 보인 횟수 · ${span || "기간"}`} value={data?.errors} unit="번" loading={loading}
          sub={data && !none ? `기기 한 대에 ${(data.errors / Math.max(1, data.err_devices)).toFixed(1)}번` : data ? " " : null}>
          {loading ? <div className="h-32 mt-3 rounded-lg bg-black/[0.03] animate-pulse" /> : data && <DayBars days={data.days} pick={(d) => d.errors} label="에러" unit="번" />}
        </FlowCard>
      </div>

      {data && !none && (
        <Card className="mb-4" title="원인별" description={`${span} · 화면에는 원인 대신 한국어 문구만 나가고, 원인은 여기서만 봅니다`}>
          <ul className="space-y-2">
            {kindRows.map((k) => {
              const v = data.kinds[k];
              return (
                <li key={k}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="text-gray-700">{KIND_LABEL[k]}</span>
                    <span className="tabular-nums font-semibold text-gray-900">
                      {v.errors.toLocaleString()}번
                      {k !== "other" && <span className="ml-1.5 font-normal text-gray-500">{v.devices.toLocaleString()}대</span>}
                    </span>
                  </div>
                  <div className="h-2 mt-1 rounded-full bg-black/[0.05] overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${(v.errors / Math.max(1, data.errors)) * 100}%`, background: BAR_INK }} />
                  </div>
                </li>
              );
            })}
          </ul>
          {data.statuses.length > 0 && (
            <p className="text-[12px] text-gray-500 mt-3">
              HTTP 상태 · {data.statuses.slice(0, 8).map((s) => `${s.status} ${s.errors.toLocaleString()}번`).join(" · ")}
            </p>
          )}
        </Card>
      )}

      {data && !none && (
        <Card className="mb-4" title="화면별" description={`${span} · 많은 순`}>
          <Table minWidth="36rem">
            <thead>
              <tr>
                <Th>화면</Th><Th align="right">합계</Th>
                {kindCols.map((k) => <Th key={k} align="right">{KIND_LABEL[k]}</Th>)}
                <Th>모양</Th>
              </tr>
            </thead>
            <tbody>
              {data.screens.map((s) => (
                <tr key={s.screen}>
                  <Td>{screenName(s.screen)}</Td>
                  <Td align="right" numeric>{s.errors.toLocaleString()}</Td>
                  {kindCols.map((k) => <Td key={k} align="right" numeric>{s.kinds[k] ? s.kinds[k]!.toLocaleString() : "·"}</Td>)}
                  <Td>{Object.entries(s.shapes).sort((a, b) => b[1] - a[1]).map(([sh, n]) => `${SHAPE_LABEL[sh] ?? sh} ${n}`).join(" · ")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <Fold label="숫자 읽는 법">
        <ul className="text-[12px] text-gray-600 leading-relaxed list-disc pl-4 space-y-1">
          <li>앱은 에러 문구가 화면에 나갈 때마다 GA4 <code>app_error</code> 를 한 번 남깁니다. 같은 사람이 「다시 시도」를 눌러 또 실패하면 또 셉니다 — 그래서 「기기」가 더 믿을 만한 숫자입니다.</li>
          <li>인터넷 끊김 · 서버 문제는 앱이 먼저 30초까지 다시 해 본 뒤에도 안 될 때만 보입니다(읽기 요청만). 서버가 잠들었다 깨는 503 도 30초 안에 깨면 여기 안 잡힙니다.</li>
          <li>「서버 안내(4xx)」는 서버가 이유를 준 실패(이미 받은 쿠폰 · PIN 틀림 등)라 대부분 정상 흐름입니다. 「로그인 풀림」은 긴 토큰까지 만료돼 창을 띄운 횟수입니다.</li>
          <li>모양: 화면 = 보여 줄 게 없어 화면 전체가 에러 · 칸 = 한 칸만 실패 · 한 줄 = 버튼을 눌렀다 실패 · 창 = 로그인 풀림.</li>
          <li>오늘(짙은 막대)은 GA4 당일분이라 수 분~1시간 늦게 붙는 잠정 값입니다. 「앱을 쓴 기기」는 그 기간 앱 이벤트가 하나라도 있는 기기이고, 에러를 남기는 버전이 다 퍼지기 전에는 비율이 낮게 나옵니다.</li>
          <li>테스트 계정(58)이 한 번이라도 쓴 기기는 그 기간 통째로 뺐습니다. 기기 단위라 재설치하면 다른 기기로 셉니다.</li>
        </ul>
      </Fold>
    </>
  );
}
