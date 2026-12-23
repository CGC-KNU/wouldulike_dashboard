"use client";

/**
 * Houston › 쿠폰 코드 목록 › 「혜택 수정」 (1223).
 *
 * 이미 나간 코드의 매장별 혜택(내용 · 비고)을 고친다. 매장을 넣고 빼지는 않는다.
 * 고치면 앞으로 받는 쿠폰과 쿠폰함에 있는 안 쓴 쿠폰이 같이 바뀌고, 쓴 쿠폰은 그대로 남는다(백엔드
 * coupons/issue_code_admin.update_code_benefits). 쿠폰함 쿠폰이 바뀌는 일이라 2차 비밀번호를 받는다.
 */

import { useEffect, useMemo, useState } from "react";
import PasswordDialog from "./PasswordDialog";
import { Button, Input, Notice, Skeleton } from "../_shared/ui";

interface StoreBenefit {
  restaurant_id: number;
  name: string;
  campus: string;
  title: string;
  subtitle: string;
  unused: number;
  used: number;
}

const clean = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try { return (await res.json()) as Record<string, unknown>; } catch { return {}; }
}

export default function CodeBenefitsDialog({
  code,
  titleMax,
  subtitleMax,
  onClose,
  onSaved,
}: {
  code: string;
  titleMax: number;
  subtitleMax: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [stores, setStores] = useState<StoreBenefit[] | null>(null);
  const [draft, setDraft] = useState<Record<number, { title: string; subtitle: string }>>({});
  const [loadErr, setLoadErr] = useState("");
  const [formErr, setFormErr] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch(`/api/dashboard/admin/issue-codes/${encodeURIComponent(code)}/benefits`, { cache: "no-store" }).catch(() => null);
      const j = res ? await readJson(res) : {};
      if (!alive) return;
      if (!res?.ok) { setLoadErr(String(j.detail ?? "불러오지 못했어요.")); return; }
      const rows = (j.stores as StoreBenefit[]) ?? [];
      setStores(rows);
      setDraft(Object.fromEntries(rows.map((s) => [s.restaurant_id, { title: s.title, subtitle: s.subtitle }])));
    })();
    return () => { alive = false; };
  }, [code]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !confirming) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, confirming]);

  const changed = useMemo(
    () =>
      (stores ?? []).filter((s) => {
        const d = draft[s.restaurant_id];
        return d && (clean(d.title) !== s.title || clean(d.subtitle) !== s.subtitle);
      }),
    [stores, draft],
  );
  const unusedTouched = changed.reduce((n, s) => n + s.unused, 0);

  const validate = (): string => {
    if (!changed.length) return "바뀐 혜택이 없어요.";
    for (const s of changed) {
      const d = draft[s.restaurant_id];
      if (!clean(d.title)) return `혜택 내용을 적어 주세요(${s.name}).`;
      if (clean(d.title).length > titleMax) return `혜택 내용은 ${titleMax}자 이내로 써 주세요(${s.name}).`;
      if (clean(d.subtitle).length > subtitleMax) return `비고는 ${subtitleMax}자 이내로 써 주세요(${s.name}).`;
    }
    return "";
  };

  const save = async (password: string): Promise<string | null> => {
    const body = {
      benefits: changed.map((s) => ({ restaurant_id: s.restaurant_id, title: clean(draft[s.restaurant_id].title), subtitle: clean(draft[s.restaurant_id].subtitle) })),
      password,
    };
    const res = await fetch(`/api/dashboard/admin/issue-codes/${encodeURIComponent(code)}/benefits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = res ? await readJson(res) : {};
    if (!res?.ok) {
      const reason = String(j.detail ?? "고치지 못했어요.");
      if (!["wrong_password", "password_required", "locked", "password_not_set"].includes(String(j.code))) {
        setConfirming(false);
        setFormErr(reason);
        return null;
      }
      return reason;
    }
    setConfirming(false);
    onSaved(`${code} 혜택을 ${Number(j.stores ?? 0)}곳 고쳤어요. 쿠폰함의 안 쓴 쿠폰 ${Number(j.coupons ?? 0)}장도 바뀌었고, 쓴 쿠폰은 그대로예요.`);
    return null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label={`${code} 혜택 수정`}
      onClick={(e) => { if (e.target === e.currentTarget && !confirming) onClose(); }}>
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-[16px] font-bold text-gray-900"><span className="font-mono">{code}</span> 혜택 수정</h2>
        <p className="mt-1 text-[13px] text-gray-600 leading-relaxed">
          고친 내용은 <b>앞으로 받는 쿠폰</b>과 <b>쿠폰함에 있는 안 쓴 쿠폰</b>에 같이 들어가요. 이미 쓴 쿠폰은 그대로 남아요.
          매장 한정쿠폰 · 다른 이벤트에는 영향이 없어요.
        </p>

        <div className="mt-4">
          {loadErr ? (
            <Notice tone="red" title="불러오지 못했어요">{loadErr}</Notice>
          ) : !stores ? (
            <Skeleton rows={4} cols={3} />
          ) : (
            <ul className="grid gap-3">
              {stores.map((s) => {
                const d = draft[s.restaurant_id] ?? { title: "", subtitle: "" };
                const isChanged = changed.some((c) => c.restaurant_id === s.restaurant_id);
                return (
                  <li key={s.restaurant_id} className={`rounded-xl border p-3 ${isChanged ? "border-indigo-300 bg-indigo-50/40" : "border-black/[0.08]"}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[13.5px] font-semibold text-gray-900">
                        {s.name} <span className="text-[11.5px] font-normal text-gray-500">{s.campus || "대학가 미정"}</span>
                      </p>
                      <p className="text-[11.5px] text-gray-500 tabular-nums">쿠폰함 안 쓴 {s.unused}장 · 쓴 {s.used}장</p>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr]">
                      <Input aria-label={`${s.name} 혜택 내용`} placeholder="혜택 내용" maxLength={titleMax} value={d.title}
                        onChange={(e) => setDraft((x) => ({ ...x, [s.restaurant_id]: { ...d, title: e.target.value } }))} />
                      <Input aria-label={`${s.name} 비고`} placeholder="비고(사용 조건, 선택)" maxLength={subtitleMax} value={d.subtitle}
                        onChange={(e) => setDraft((x) => ({ ...x, [s.restaurant_id]: { ...d, subtitle: e.target.value } }))} />
                    </div>
                    {isChanged && (
                      <p className="mt-1.5 text-[11.5px] text-gray-500">원래: {s.title}{s.subtitle ? ` · ${s.subtitle}` : ""}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {formErr && <div className="mt-3"><Notice tone="red" title="확인해 주세요">{formErr}</Notice></div>}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
          <p className="text-[12.5px] text-gray-600">
            {changed.length ? <>바뀐 매장 <b className="text-gray-900">{changed.length}곳</b> · 쿠폰함 안 쓴 쿠폰 <b className="text-gray-900">{unusedTouched}장</b>도 바뀌어요</> : "바꿀 칸을 고쳐 주세요."}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>닫기</Button>
            <Button type="button" variant="primary" disabled={!stores || !changed.length}
              onClick={() => { const e = validate(); setFormErr(e); if (!e) setConfirming(true); }}>저장하기</Button>
          </div>
        </div>
      </div>

      {confirming && (
        <PasswordDialog
          title={`${code} 혜택 수정`}
          confirmLabel="고치기"
          summary={
            <>
              {changed.map((s) => s.name).join(", ")} — {changed.length}곳 혜택을 바꿔요.
              <br />
              쿠폰함의 안 쓴 쿠폰 {unusedTouched}장도 새 내용으로 바뀌어요. 쓴 쿠폰은 그대로예요.
            </>
          }
          onCancel={() => setConfirming(false)}
          onConfirm={save}
        />
      )}
    </div>
  );
}
