"use client";

/**
 * 캠페인 상세 › 쿠폰 코드 (1223).
 *
 * 캠페인에 매장 · 혜택 · 기간을 적었으면 여기서 코드만 정해 예약한다. 캠페인 시작일 00:00 에 열리고 종료일 23:59 에 닫힌다
 * (이미 시작한 캠페인은 지금 연다). 받는 규칙은 Houston › 쿠폰 코드 발급에서 캠페인을 불러왔을 때와 같다 —
 * 특별쿠폰 · 쿠폰 이름 = 캠페인명 · 캠페인 매장 전부 지급(@/lib/coupons/campaignIssuePlan).
 *
 * 보드(아윤 공유 DB)에는 아무것도 적지 않는다. 이 캠페인 코드는 쿠폰 이름(= 캠페인명)으로 찾는다 — 예약 뒤 캠페인명을 바꾸면
 * 여기서 안 보인다(코드는 그대로 열린다). 링크·QR · 닫기는 Houston 쿠폰 코드 목록에서 한다.
 * 발급 권한은 정한 5명만(@/lib/coupons/access) — 그 밖의 사람에게는 이 칸을 안 그린다.
 */

import { useCallback, useEffect, useState } from "react";
import { campaignCodes, campaignIssuePlan, type PrefillStore } from "@/lib/coupons/campaignPrefill";
import { Button, Chip, Field, Input, Notice, PanelSection, Spinner } from "../_shared/ui";
import PasswordDialog from "../coupons/PasswordDialog";
import type { BoardCampaign, Workspace } from "./campaignApi";

type CodeState = "open" | "scheduled" | "closed";
interface CodeRow { code: string; state: CodeState; wallet: string; title: string; start_at: string | null; end_at: string | null; entries: number; issued: number; redeemed: number }
interface ListResponse {
  codes: CodeRow[];
  pool: { restaurant_id: number; name: string; campus: string; benefit: string; benefit_subtitle?: string }[];
  others?: { restaurant_id: number; name: string; campus: string }[];
  limits: { title_max: number; valid_days_max: number; benefit_title_max?: number; benefit_subtitle_max?: number };
}

const STATE: Record<CodeState, { label: string; tone: "green" | "blue" | "gray" }> = {
  open: { label: "입력 가능", tone: "green" },
  scheduled: { label: "시작 전", tone: "blue" },
  closed: { label: "닫힘", tone: "gray" },
};

function nowLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** "2026-12-24T00:00" → "12/24 00:00" */
const mdhm = (v: string) => `${Number(v.slice(5, 7))}/${Number(v.slice(8, 10))} ${v.slice(11, 16)}`;
const mdhmIso = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function CampaignCoupon({ c, ws, flush }: { c: BoardCampaign; ws: Workspace; flush: () => Promise<boolean> }) {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [code, setCode] = useState("");
  const [check, setCheck] = useState<{ code: string; available: boolean; reason: string } | null>(null);
  const [validDays, setValidDays] = useState("14");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    setLoadErr("");
    const res = await fetch("/api/dashboard/admin/issue-codes", { cache: "no-store" }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setLoadErr(String((j as { detail?: string }).detail ?? "쿠폰 코드 정보를 불러오지 못했어요.")); return; }
    setData(j as ListResponse);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setCode(""); setCheck(null); setErr(""); setDone(""); }, [c.id]);

  const norm = code.trim().toUpperCase();
  useEffect(() => {
    if (!norm) { setCheck(null); return; }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/dashboard/admin/issue-codes/check?code=${encodeURIComponent(norm)}`).catch(() => null);
      if (res?.ok) setCheck((await res.json()) as { code: string; available: boolean; reason: string });
    }, 400);
    return () => clearTimeout(t);
  }, [norm]);

  if (loadErr) {
    return (
      <PanelSection title="쿠폰 코드">
        <div className="flex items-center gap-2 text-[12.5px] text-red-600">{loadErr}<Button size="sm" variant="ghost" onClick={() => void load()}>다시</Button></div>
      </PanelSection>
    );
  }
  if (!data) {
    return <PanelSection title="쿠폰 코드"><div className="flex items-center gap-2 text-[12.5px] text-gray-500"><Spinner size={14} /> 불러오는 중</div></PanelSection>;
  }

  const stores: PrefillStore[] = [
    ...(data.others ?? []).map((s) => ({ restaurant_id: s.restaurant_id, name: s.name, campus: s.campus, usual: null })),
    ...data.pool.map((s) => ({ restaurant_id: s.restaurant_id, name: s.name, campus: s.campus, usual: { benefit: s.benefit, benefit_subtitle: s.benefit_subtitle } })),
  ];
  const plan = campaignIssuePlan(c, ws.stores, stores, data.limits, { now: nowLocal(), validDays: Number(validDays) || 0 });
  const mine = campaignCodes(data.codes, c, data.limits.title_max);
  const live = mine.filter((x) => x.state !== "closed");
  const p = plan.prefill;
  const codeBad = check && check.code === norm && !check.available ? check.reason : "";

  const start = async () => {
    setErr("");
    setDone("");
    // 입력 중인 혜택부터 저장해야 그 내용으로 예약된다
    if (!(await flush())) return;
    if (!/^[A-Z0-9]{4,20}$/.test(norm)) { setErr("쿠폰 코드는 영문·숫자 4~20자로 써 주세요."); return; }
    if (codeBad) { setErr(codeBad); return; }
    if (plan.problem) { setErr(plan.problem); return; }
    setConfirming(true);
  };

  const create = async (password: string): Promise<string | null> => {
    if (!plan.body) { setConfirming(false); setErr(plan.problem || "예약할 수 없어요."); return null; }
    const res = await fetch("/api/dashboard/admin/issue-codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...plan.body, code: norm, password }),
    }).catch(() => null);
    const j = (res ? await res.json().catch(() => ({})) : {}) as { detail?: string; code?: string };
    if (!res?.ok) {
      const reason = String(j.detail ?? "예약하지 못했어요.");
      if (!["wrong_password", "password_required", "locked", "password_not_set"].includes(String(j.code))) {
        setConfirming(false);
        setErr(reason);
        return null;
      }
      return reason;
    }
    setConfirming(false);
    setDone(plan.window?.fromNow ? `${norm} 코드를 열었어요.` : `${norm} 코드를 예약했어요. ${plan.window ? mdhm(plan.window.start) : ""}에 열려요.`);
    setCode("");
    setCheck(null);
    void load();
    return null;
  };

  const when = plan.window ? `${plan.window.fromNow ? "지금 바로" : `${mdhm(plan.window.start)} (캠페인 시작)`} ~ ${mdhm(plan.window.end)}` : "—";
  const warn = [
    p.titleCut ? `캠페인명이 길어 쿠폰 이름을 ${data.limits.title_max}자로 잘라요.` : "",
    p.missing.length ? `앱 제휴 매장에서 못 찾아 빠짐: ${p.missing.join(", ")}` : "",
    p.noBenefit.length ? `쿠폰 혜택이 비어 빠짐: ${p.noBenefit.join(", ")}` : "",
  ].filter(Boolean);

  return (
    <PanelSection title="쿠폰 코드">
      {mine.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {mine.map((x) => (
            <li key={x.code} className="flex flex-wrap items-center gap-2 rounded-[10px] bg-black/[0.025] px-3 py-2 text-[12.5px]">
              <strong className="text-[13.5px] text-gray-900">{x.code}</strong>
              <Chip tone={STATE[x.state].tone}>{STATE[x.state].label}</Chip>
              <span className="text-gray-600">{mdhmIso(x.start_at)} ~ {mdhmIso(x.end_at)}</span>
              <span className="ml-auto text-gray-600">받은 사람 {x.entries} · 쿠폰 {x.issued} · 사용 {x.redeemed}</span>
            </li>
          ))}
          <li className="text-[11.5px] text-gray-500">링크·QR · 닫기는 Houston › 쿠폰 코드 발급 목록에서 해요.</li>
        </ul>
      )}

      {done && <div className="mb-3"><Notice tone="blue" title="쿠폰 코드">{done}</Notice></div>}

      {live.length === 0 && (
        <div className="space-y-3">
          <div className="rounded-[12px] border border-black/[0.06] bg-white p-3 text-[12.5px] leading-relaxed text-gray-700">
            <p>특별쿠폰 「<strong className="text-gray-900">{p.title || "캠페인명"}</strong>」 · 매장 <strong className="text-gray-900">{plan.storeCount}곳</strong> 전부 지급
              {p.custom.length > 0 && p.picked.length > 0 ? ` (적은 혜택 ${p.custom.length} · 평소 한정쿠폰 ${p.picked.length})` : p.picked.length > 0 ? " (평소 한정쿠폰)" : ""}</p>
            <p>입력 {when}</p>
            {warn.map((t) => <p key={t} className="text-amber-800">{t}</p>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="쿠폰 코드" error={codeBad || undefined} hint={!codeBad && check?.code === norm && check.available ? "쓸 수 있는 코드예요." : "영문·숫자 4~20자"}>
              <Input value={code} maxLength={20} placeholder="예: KNUWINTER" autoCapitalize="characters"
                onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase())} />
            </Field>
            <Field label="사용 기간" hint="받은 날부터">
              <div className="flex items-center gap-2">
                <div className="w-20"><Input type="number" min={1} max={data.limits.valid_days_max} value={validDays} onChange={(e) => setValidDays(e.target.value)} /></div>
                <span className="text-[13px] text-gray-600">일</span>
              </div>
            </Field>
          </div>
          {err && <p role="alert" className="text-[12.5px] text-red-600">{err}</p>}
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-[11.5px] text-gray-500">예약 뒤 여기서 혜택을 고쳐도 코드에는 안 들어가요.</span>
            <Button variant="primary" size="sm" disabled={!norm || Boolean(plan.problem)} onClick={() => void start()}>
              {plan.window?.fromNow ? "지금 열기" : "발급 예약"}
            </Button>
          </div>
          {plan.problem && <p className="text-[12px] text-gray-500">{plan.problem}</p>}
        </div>
      )}

      {confirming && (
        <PasswordDialog
          title={`${norm} ${plan.window?.fromNow ? "열기" : "예약"}`}
          summary={<>특별쿠폰 「{p.title}」 · 매장 {plan.storeCount}곳 전부 지급 · 받은 날부터 {validDays}일<br />입력 {when}</>}
          confirmLabel={plan.window?.fromNow ? "열기" : "예약"}
          onCancel={() => setConfirming(false)}
          onConfirm={create}
        />
      )}
    </PanelSection>
  );
}
