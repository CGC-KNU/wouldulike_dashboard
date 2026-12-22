"use client";

/**
 * Houston 2차 비밀번호 창 — 쿠폰 코드 발급 · 닫기, 캠페인 쿠폰 코드 예약(1223)이 같이 쓴다.
 * 확인은 백엔드가 한다(이 저장소는 공개). 캠페인 상세 슬라이드 패널 위에도 뜨게 z-[80].
 */

import { useState } from "react";
import { Button, Field, Input } from "../_shared/ui";

/* ─── 2차 비밀번호 창 ─── */
export default function PasswordDialog({
  title,
  summary,
  confirmLabel,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  summary: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  /** 실패하면 사람이 읽을 이유를 돌려준다 */
  onConfirm: (password: string) => Promise<string | null>;
}) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!pw) { setErr("2차 비밀번호를 입력해 주세요."); return; }
    setBusy(true);
    setErr("");
    const fail = await onConfirm(pw);
    setBusy(false);
    if (fail) { setErr(fail); setPw(""); }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-[16px] font-bold text-gray-900">{title}</h2>
        <div className="mt-2 text-[13px] text-gray-600 leading-relaxed">{summary}</div>
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Field label="Houston 2차 비밀번호" error={err || undefined}>
            <Input type="password" autoFocus autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>취소</Button>
            <Button type="submit" variant={danger ? "danger" : "primary"} disabled={busy}>{busy ? "확인 중…" : confirmLabel}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
