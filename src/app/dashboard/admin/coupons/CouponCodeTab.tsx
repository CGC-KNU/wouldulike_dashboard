"use client";

/**
 * Aether › 쿠폰 코드 발급 (1209).
 *
 * 앱 「코드 입력」에 넣는 쿠폰 코드를 만든다. 지금까지는 코드마다 개발 명령(open_knufinal_code 등)을 짜서
 * 콘솔에서 돌렸다. 방식은 KNUSCSEPT · KNUFINAL 과 같은 골라 받기: 코드를 넣으면 한정쿠폰 매장 중 N곳을 고른다.
 *
 *   1. 쿠폰 코드   — 영문·숫자 4~20자, 대소문자 무관. 이미 있는 코드 · 친구초대 코드와 겹치면 막는다.
 *   2. 종류 · 개수 — 지갑 분류 · 쿠폰 이름 · 대상 매장 · 사용 기간 / 한 사람이 받는 수 · 선착순 인원
 *   3. 2차 비밀번호 — 발급 · 닫기 때 한 번 더 묻는다. 푸시알림 보내기와 같은 Aether 2차 비밀번호이고
 *      확인은 백엔드가 한다(이 저장소는 공개). 화면에서 바꾸지 않는다 — 서버 환경변수다.
 *   2-1. 전용 혜택 (1221) — 매장마다 「이 코드에서만」 쓰는 혜택. 한정쿠폰이 없는 제휴 매장을 넣거나, 한정쿠폰이 있는
 *      매장을 이번 코드에서만 다른 내용으로 준다. 매장 한정쿠폰은 바뀌지 않고 다른 이벤트에도 안 섞인다(백엔드가 이 코드
 *      쿠폰 종류에만 적는다).
 *   2-2. 캠페인에서 불러오기 (1222) — 세틀라이트 Campaign 보드의 캠페인을 고르면 쿠폰 이름 = 캠페인명,
 *      참여 매장의 쿠폰 혜택 · 사용 조건 = 전용 혜택, 입력 기간 = 캠페인 기간, 지갑 분류 = 특별쿠폰으로 채운다(@/lib/coupons/campaignPrefill).
 *      보드는 읽기만 한다.
 *   4. 링크·QR (1216) — 목록의 코드마다 링크와 QR 이미지를 만든다(@/lib/coupons/codeLink).
 *      누르거나 찍으면 앱이 그 코드로 바로 받는다. 받는 규칙은 코드 그대로라 2차 비밀번호는 묻지 않는다.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { CODE_LINK_SOURCES, canLinkCode, couponCodeLink, couponCodeQrFileName, type CodeLinkSource } from "@/lib/coupons/codeLink";
import { campaignPrefill, campaignWindow, pickableCampaigns, type PrefillStore } from "@/lib/coupons/campaignPrefill";
import { live, periodLabel, readWorkspace, type Workspace } from "../campaign/campaignApi";
import { Button, Card, Chip, Empty, Field, Input, Notice, PageHeader, Segmented, Select, Skeleton, Table, Td, Th } from "../_shared/ui";

type Wallet = "student_council" | "special";
type CodeState = "open" | "scheduled" | "closed";

interface IssueCodeRow {
  code: string;
  state: CodeState;
  wallet: Wallet;
  title: string;
  select_count: number;
  /** 전부 지급 — 고르기 없이 코드 입력·링크·QR 순간 대상 매장 쿠폰을 다 준다(1222) */
  issue_all?: boolean;
  max_entries: number | null;
  valid_days: number | null;
  start_at: string | null;
  end_at: string | null;
  entries: number;
  issued: number;
  redeemed: number;
  created_by: string;
  /** 대상 — 묶음 이름(N곳) · 한정쿠폰 매장 전체 · 직접 고른 N곳. 개발 명령으로 만든 코드는 빈칸 */
  target: string;
  via_aether: boolean;
}

interface PoolStore {
  restaurant_id: number;
  name: string;
  campus: string;
  in_app: boolean;
  benefit: string;
  benefit_subtitle?: string;
}

/** 한정쿠폰이 없는 제휴 매장 — 전용 혜택을 적어야 넣을 수 있다 */
interface OtherStore {
  restaurant_id: number;
  name: string;
  campus: string;
  in_app: boolean;
}

/** 이 코드에서만 쓰는 매장 혜택 */
interface CustomBenefit {
  restaurant_id: number;
  title: string;
  subtitle: string;
}

interface StoreGroup {
  id: string;
  name: string;
  restaurant_ids: number[];
  updated_by: string;
  updated_at: string;
}

interface ListResponse {
  codes: IssueCodeRow[];
  pool: PoolStore[];
  /** 백엔드가 아직 안 올라갔으면 없다 */
  others?: OtherStore[];
  groups: StoreGroup[];
  wallets: { key: Wallet; label: string }[];
  limits: { select_max: number; valid_days_max: number; title_max: number; benefit_title_max?: number; benefit_subtitle_max?: number };
}

const WALLET_LABEL: Record<Wallet, string> = { student_council: "학생회", special: "특별쿠폰" };
const STATE_CHIP: Record<CodeState, { label: string; tone: "green" | "blue" | "gray" }> = {
  open: { label: "입력 가능", tone: "green" },
  scheduled: { label: "시작 전", tone: "blue" },
  closed: { label: "닫힘", tone: "gray" },
};

function localInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function defaultWindow(): { start: string; end: string } {
  const start = new Date();
  start.setSeconds(0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  end.setHours(23, 59, 0, 0);
  return { start: localInput(start), end: localInput(end) };
}

/** 앱에 나오는 서버 문구와 같은 꼴: 「12월 20일 오전 10:00」(백엔드 _issue_window_when). */
function fmtWhenKo(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtWhen(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

/* ─── 2차 비밀번호 창 ─── */
function PasswordDialog({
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label={title}>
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

/* ─── 링크·QR 창 ───
   코드 하나로 링크와 QR 을 만든다. 둘은 주소 끝의 src 만 다르고 받는 쿠폰은 같다(누른 수만 GA4 에서 갈린다). */
function CodeLinkDialog({ code, opensAt, onClose }: { code: string; opensAt: string | null; onClose: () => void }) {
  const [src, setSrc] = useState<CodeLinkSource>("code_link");
  const link = couponCodeLink(code, src);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    setQr("");
    QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 4, width: 1024 })
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(""));
    return () => { alive = false; };
  }, [link]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("링크를 복사하세요", link);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label={`${code} 링크·QR`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-[16px] font-bold text-gray-900"><span className="font-mono">{code}</span> 링크·QR</h2>
        <p className="mt-1 text-[13px] text-gray-600 leading-relaxed">
          링크를 누르거나 QR 을 찍으면 앱이 이 코드로 <b>바로</b> 쿠폰을 줘요(로그인 안 됐으면 로그인 뒤). 골라 받는 코드는 매장 고르기로 이어져요. 앱이 없으면 코드를 보여 주고 스토어로 보내요.
        </p>

        <div className="mt-4">
          <Segmented<CodeLinkSource>
            label="링크 또는 QR"
            value={src}
            onChange={(k) => { setSrc(k); setCopied(false); }}
            options={CODE_LINK_SOURCES.map((s) => ({ key: s.key, label: s.label }))}
          />
          <p className="mt-1.5 text-[12px] text-gray-500">{CODE_LINK_SOURCES.find((s) => s.key === src)?.hint}</p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[176px_1fr] items-start">
          <div className="aspect-square w-44 rounded-xl border border-black/[0.08] bg-white p-2 flex items-center justify-center">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`${code} QR`} className="w-full h-full object-contain" />
            ) : (
              <span className="text-[12px] text-gray-400">QR 만드는 중…</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-gray-700">링크</p>
            <p className="mt-1 rounded-lg bg-black/[0.035] px-3 py-2 font-mono text-[12px] text-gray-800 break-all">{link}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="primary" onClick={() => void copy()}>{copied ? "복사됨" : "링크 복사"}</Button>
              <a
                href={qr || undefined}
                download={couponCodeQrFileName(code, src)}
                aria-disabled={!qr}
                className="inline-flex h-8 items-center rounded-lg bg-black/[0.05] px-3 text-[12.5px] font-semibold text-gray-800 hover:bg-black/[0.08]"
              >
                QR PNG 받기
              </a>
            </div>
          </div>
        </div>

        {opensAt && (
          <div className="mt-4">
            <Notice tone="blue" title={`예약 — ${fmtWhen(opensAt)}에 열려요`}>
              링크·QR 은 지금 걸어 둬도 돼요. 그 전에 누르면 앱에 「{fmtWhenKo(opensAt)}부터 받을 수 있어요」가 나오고, 시간이 되면 같은 링크로 바로 받아요.
            </Notice>
          </div>
        )}

        <div className="mt-4">
          <Notice tone="amber" title="걸기 전에">
            <ul className="list-disc pl-4 space-y-1">
              <li>바로 받기는 <b>다음 앱 출시부터</b>예요. 그 전 버전은 앱 첫 화면만 열리니, 링크·QR 옆에 코드 <b className="font-mono">{code}</b> 를 글자로도 적어 주세요.</li>
              <li>링크·QR 을 가진 사람은 누구나 바로 받아요. 수를 막으려면 코드를 만들 때 선착순 인원을 정해 주세요.</li>
              <li>매장 테이블 QR(방문 적립)과 섞이지 않게 모양·문구를 다르게 해 주세요.</li>
              <li>올리기 전에 아이폰·안드로이드에서 한 번씩 눌러(스토리는 인스타 앱 안에서) 쿠폰이 바로 들어오는지 봐 주세요. 이미 받은 계정이면 「이미 받은 쿠폰」이라고 나와요.</li>
            </ul>
          </Notice>
        </div>

        <div className="mt-4 flex justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>닫기</Button>
        </div>
      </div>
    </div>
  );
}

/* ─── 매장 묶음 ───
   자주 쓰는 대상 매장(예: 경북대 포스터 매장)을 이름 붙여 저장해 두고 불러온다. 불러오면 고른 매장이 그 묶음으로
   바뀌고, 그 뒤에 매장을 더하거나 빼면 「바뀜」이 붙어 덮어쓸지 새 묶음으로 저장할지 고른다.
   쿠폰을 내보내는 일이 아니라 2차 비밀번호는 묻지 않는다. */
function StoreGroups({
  groups,
  active,
  dirty,
  picked,
  onLoad,
  onSaved,
  onDeleted,
}: {
  groups: StoreGroup[];
  active: StoreGroup | null;
  dirty: boolean;
  picked: Set<number>;
  onLoad: (g: StoreGroup) => void;
  onSaved: (g: StoreGroup) => void;
  onDeleted: () => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [armDelete, setArmDelete] = useState(false);

  useEffect(() => { setArmDelete(false); }, [active?.id]);

  const save = async (target: StoreGroup | null, groupName: string) => {
    setBusy(true);
    setMsg(null);
    const res = await fetch(target ? `/api/dashboard/admin/issue-codes/groups/${target.id}` : "/api/dashboard/admin/issue-codes/groups", {
      method: target ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: groupName, restaurant_ids: [...picked] }),
    }).catch(() => null);
    const j = res ? await readJson(res) : {};
    setBusy(false);
    if (!res?.ok) { setMsg({ ok: false, text: String(j.detail ?? "저장하지 못했어요.") }); return; }
    const g = j as unknown as StoreGroup;
    setNaming(false);
    setName("");
    setMsg({ ok: true, text: `「${g.name}」 묶음에 ${g.restaurant_ids.length}곳을 저장했어요.` });
    onSaved(g);
  };

  const remove = async () => {
    if (!active) return;
    setBusy(true);
    const res = await fetch(`/api/dashboard/admin/issue-codes/groups/${active.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { const j = res ? await readJson(res) : {}; setMsg({ ok: false, text: String(j.detail ?? "지우지 못했어요.") }); return; }
    setMsg({ ok: true, text: `「${active.name}」 묶음을 지웠어요.` });
    onDeleted();
  };

  return (
    <div className="mb-3 rounded-lg bg-black/[0.025] p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] font-semibold text-gray-700">저장한 묶음</span>
        {groups.length === 0 && <span className="text-[12px] text-gray-500">아직 없어요. 매장을 고른 뒤 아래에서 저장해 두면 다음부터 한 번에 불러와요.</span>}
        {groups.map((g) => {
          const on = active?.id === g.id;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              title={`${g.updated_by || "?"} · ${g.updated_at.slice(0, 10)} 저장`}
              onClick={() => onLoad(g)}
              className={`h-7 rounded-full px-3 text-[12px] font-medium transition-colors ${on ? "bg-navy text-white" : "bg-white text-gray-700 border border-black/[0.08] hover:border-navy/40"}`}
            >
              {g.name} · {g.restaurant_ids.length}곳{on && dirty ? " (바뀜)" : ""}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {naming ? (
          /* 이 줄은 쿠폰 만들기 <form> 안에 있다 — <form> 을 또 넣으면 저장이 바깥 폼을 제출해 페이지가 넘어간다(1209 실측).
             그래서 버튼은 type="button", Enter 는 직접 받는다. */
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <Input
                autoFocus
                maxLength={30}
                placeholder="묶음 이름 (예: 경북대 포스터 매장)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (name.trim()) void save(null, name); }
                  if (e.key === "Escape") { setNaming(false); setName(""); }
                }}
              />
            </div>
            <Button type="button" size="sm" variant="primary" disabled={busy || !name.trim()} onClick={() => void save(null, name)}>{busy ? "저장 중…" : `${picked.size}곳 저장`}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setNaming(false); setName(""); }}>취소</Button>
          </div>
        ) : (
          <>
            {active && dirty && (
              <Button type="button" size="sm" variant="primary" disabled={busy || picked.size === 0} onClick={() => void save(active, active.name)}>
                「{active.name}」에 덮어쓰기
              </Button>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={busy || picked.size === 0} onClick={() => { setNaming(true); setMsg(null); }}>
              고른 {picked.size}곳을 새 묶음으로 저장
            </Button>
            {active && (armDelete ? (
              <span className="flex items-center gap-1.5 text-[12px] text-red-700">
                「{active.name}」을 지울까요?
                <Button type="button" size="sm" variant="danger" disabled={busy} onClick={() => void remove()}>지우기</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setArmDelete(false)}>취소</Button>
              </span>
            ) : (
              <Button type="button" size="sm" variant="ghost" onClick={() => setArmDelete(true)}>묶음 지우기</Button>
            ))}
          </>
        )}
        {msg && <span className={`text-[12px] ${msg.ok ? "text-green-700" : "text-red-600"}`} role="status">{msg.text}</span>}
      </div>
    </div>
  );
}

/* ─── 대상 매장 고르기 ─── */
function StorePicker({ pool, picked, onChange, top, custom }: {
  pool: PoolStore[]; picked: Set<number>; onChange: (next: Set<number>) => void; top?: React.ReactNode;
  /** 전용 혜택을 적은 매장 — 고르지 않아도 대상에 들어간다 */
  custom: Map<number, CustomBenefit>;
}) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const m = new Map<string, PoolStore[]>();
    for (const s of pool) {
      if (q && !s.name.includes(q)) continue;
      const k = s.campus || "대학가 미정";
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()];
  }, [pool, q]);

  const toggle = (rid: number) => {
    const next = new Set(picked);
    if (next.has(rid)) next.delete(rid); else next.add(rid);
    onChange(next);
  };
  const setGroup = (stores: PoolStore[], on: boolean) => {
    const next = new Set(picked);
    stores.forEach((s) => (on ? next.add(s.restaurant_id) : next.delete(s.restaurant_id)));
    onChange(next);
  };

  return (
    <div className="rounded-xl border border-black/[0.08] p-3">
      {top}
      <div className="flex items-center gap-2">
        <Input placeholder="매장 이름 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="shrink-0 text-[12px] text-gray-500">{picked.size}곳 고름</span>
      </div>
      <div className="mt-3 max-h-72 overflow-y-auto space-y-3">
        {groups.map(([campus, stores]) => {
          const allOn = stores.every((s) => picked.has(s.restaurant_id));
          return (
            <div key={campus}>
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold text-gray-700">{campus} · {stores.length}곳</p>
                <button type="button" className="text-[12px] text-navy hover:underline" onClick={() => setGroup(stores, !allOn)}>
                  {allOn ? "모두 빼기" : "모두 고르기"}
                </button>
              </div>
              <ul className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-1">
                {stores.map((s) => (
                  <li key={s.restaurant_id}>
                    <label className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-black/[0.03] cursor-pointer">
                      <input type="checkbox" className="mt-0.5" checked={picked.has(s.restaurant_id) || custom.has(s.restaurant_id)}
                        disabled={custom.has(s.restaurant_id)} onChange={() => toggle(s.restaurant_id)} />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-gray-900 truncate">
                          {s.name}
                          {!s.in_app && <span className="ml-1 text-[11px] text-amber-700">(앱에 안 보임)</span>}
                        </span>
                        {custom.has(s.restaurant_id) ? (
                          <span className="block text-[11.5px] text-navy truncate">이번 코드: {custom.get(s.restaurant_id)?.title || "(내용 적는 중)"}</span>
                        ) : (
                          <span className="block text-[11.5px] text-gray-500 truncate">{s.benefit}</span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {groups.length === 0 && <p className="text-[12px] text-gray-500">맞는 매장이 없어요.</p>}
      </div>
    </div>
  );
}

/* ─── 이번 코드 전용 혜택 ───
   매장 이름으로 찾아 넣고 혜택 · 비고를 적는다. 한정쿠폰이 있는 매장은 평소 내용을 채워 두고 고치게 한다.
   여기 넣은 매장은 대상 매장 고르기와 상관없이 늘 대상이다. */
function CustomBenefits({
  pool,
  others,
  rows,
  onChange,
  titleMax,
  subtitleMax,
}: {
  pool: PoolStore[];
  others: OtherStore[];
  rows: CustomBenefit[];
  onChange: (next: CustomBenefit[]) => void;
  titleMax: number;
  subtitleMax: number;
}) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => {
    const m = new Map<number, { name: string; campus: string; in_app: boolean; usual: PoolStore | null }>();
    for (const s of others) m.set(s.restaurant_id, { name: s.name, campus: s.campus, in_app: s.in_app, usual: null });
    for (const s of pool) m.set(s.restaurant_id, { name: s.name, campus: s.campus, in_app: s.in_app, usual: s });
    return m;
  }, [pool, others]);
  const added = useMemo(() => new Set(rows.map((r) => r.restaurant_id)), [rows]);
  const matches = useMemo(() => {
    const t = q.trim();
    if (!t) return [];
    return [...byId.entries()]
      .filter(([rid, s]) => !added.has(rid) && s.name.includes(t))
      .sort((a, b) => Number(!!a[1].usual) - Number(!!b[1].usual) || a[1].name.localeCompare(b[1].name, "ko"))
      .slice(0, 8);
  }, [q, byId, added]);

  const add = (rid: number) => {
    const usual = byId.get(rid)?.usual;
    onChange([...rows, { restaurant_id: rid, title: usual?.benefit ?? "", subtitle: usual?.benefit_subtitle ?? "" }]);
    setQ("");
  };
  const patchRow = (rid: number, p: Partial<CustomBenefit>) => onChange(rows.map((r) => (r.restaurant_id === rid ? { ...r, ...p } : r)));

  return (
    <div className="rounded-xl border border-black/[0.08] p-3">
      <p className="text-[13px] font-semibold text-gray-900">이번 코드 전용 혜택 <span className="font-normal text-gray-500">· 선택</span></p>
      <p className="mt-0.5 text-[12px] text-gray-600 leading-relaxed">
        한정쿠폰이 없는 매장을 넣거나, 한정쿠폰이 있는 매장을 이번 코드에서만 다른 내용으로 줄 때 써요.
        매장의 한정쿠폰은 바뀌지 않고, 다른 이벤트 · 매장 상세에도 안 나와요. 여기 넣은 매장은 늘 대상에 들어가요.
      </p>

      {rows.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => {
            const s = byId.get(r.restaurant_id);
            return (
              <li key={r.restaurant_id} className="rounded-lg bg-black/[0.025] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-[13px] font-semibold text-gray-900">
                    {s?.name ?? `매장 ${r.restaurant_id}`}
                    <span className="ml-1.5 text-[11.5px] font-normal text-gray-500">{s?.campus || "대학가 미정"}</span>
                    {s && !s.in_app && <span className="ml-1 text-[11px] font-normal text-amber-700">(앱에 안 보임)</span>}
                  </p>
                  <button type="button" className="shrink-0 text-[12px] text-gray-500 hover:text-red-600"
                    onClick={() => onChange(rows.filter((x) => x.restaurant_id !== r.restaurant_id))}>빼기</button>
                </div>
                <p className="mt-0.5 text-[11.5px] text-gray-500">
                  {s?.usual ? `평소 한정쿠폰: ${s.usual.benefit}${s.usual.benefit_subtitle ? ` · ${s.usual.benefit_subtitle}` : ""}` : "한정쿠폰 없음 — 이번 코드에서만 받을 수 있어요"}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr]">
                  <Input aria-label="혜택" placeholder="혜택 (예: 사이드 메뉴 무료)" maxLength={titleMax} value={r.title}
                    onChange={(e) => patchRow(r.restaurant_id, { title: e.target.value })} />
                  <Input aria-label="비고" placeholder="비고 (예: 포장 제외) · 비워도 돼요" maxLength={subtitleMax} value={r.subtitle}
                    onChange={(e) => patchRow(r.restaurant_id, { subtitle: e.target.value })} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3">
        <Input placeholder="매장 이름으로 찾아 넣기" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // 이 칸도 쿠폰 만들기 <form> 안이라 Enter 가 발급으로 넘어가지 않게 막는다
            if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (matches[0]) add(matches[0][0]); }
          }} />
        {q.trim() && (
          <ul className="mt-1 rounded-lg border border-black/[0.08] bg-white">
            {matches.length === 0 && <li className="px-3 py-2 text-[12px] text-gray-500">맞는 제휴 매장이 없어요(이미 넣은 매장은 빠져요).</li>}
            {matches.map(([rid, s]) => (
              <li key={rid}>
                <button type="button" onClick={() => add(rid)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-black/[0.03]">
                  <span className="min-w-0 truncate text-[13px] text-gray-900">{s.name} <span className="text-[11.5px] text-gray-500">{s.campus || "대학가 미정"}</span></span>
                  <span className={`shrink-0 text-[11.5px] ${s.usual ? "text-gray-500" : "text-navy"}`}>{s.usual ? "한정쿠폰 있음 · 내용 바꾸기" : "한정쿠폰 없음 · 넣기"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ─── 캠페인에서 불러오기 ───
   세틀라이트 Campaign 보드(아윤 공유 DB)를 읽어 끝나지 않은 캠페인을 고르게 한다. 못 읽으면 이 칸만 안내하고 나머지는 그대로 쓴다. */
function CampaignLoader({ value, onPick }: { value: string; onPick: (id: string, ws: Workspace) => void }) {
  const [ws, setWs] = useState<Workspace | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    try { setWs(live(await readWorkspace())); } catch { setErr("캠페인 보드를 불러오지 못했어요."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const list = ws ? pickableCampaigns(ws.campaigns) : [];

  return (
    <Field label="캠페인에서 불러오기" hint="세틀라이트 Campaign 에 적은 캠페인명을 쿠폰 이름으로, 매장별 쿠폰 혜택 · 사용 조건을 아래 전용 혜택으로, 캠페인 기간을 입력 기간으로 채우고, 지갑 분류는 특별쿠폰으로 바꿔요. 채운 뒤 고쳐도 돼요.">
      {err ? (
        <div className="flex items-center gap-2 text-[12.5px] text-red-600">{err}<Button size="sm" variant="ghost" onClick={() => void load()}>다시</Button></div>
      ) : (
        <Select aria-label="캠페인에서 불러오기" value={value} disabled={!ws} onChange={(e) => { if (ws && e.target.value) onPick(e.target.value, ws); }}>
          <option value="">{!ws ? "불러오는 중…" : list.length ? "캠페인 고르기 (선택)" : "불러올 캠페인이 없어요"}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name || "이름 없는 캠페인"} · {periodLabel(c)} · 매장 {c.links.length}곳</option>)}
        </Select>
      )}
    </Field>
  );
}

/* ─── 화면 ─── */
export default function CouponCodeTab() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loadErr, setLoadErr] = useState("");

  const win = useMemo(defaultWindow, []);
  const [code, setCode] = useState("");
  const [codeCheck, setCodeCheck] = useState<{ code: string; available: boolean; reason: string } | null>(null);
  const [wallet, setWallet] = useState<Wallet>("student_council");
  const [title, setTitle] = useState("[학생회 전용 쿠폰 ✨]");
  const [scope, setScope] = useState<"all" | "pick">("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [custom, setCustom] = useState<CustomBenefit[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupNote, setGroupNote] = useState("");
  const [validDays, setValidDays] = useState("14");
  const [selectCount, setSelectCount] = useState("3");
  const [mode, setMode] = useState<"pick" | "all">("pick");
  const issueAll = mode === "all";
  const [maxEntries, setMaxEntries] = useState("");
  const [startAt, setStartAt] = useState(win.start);
  const [endAt, setEndAt] = useState(win.end);
  const [formErr, setFormErr] = useState("");
  const [done, setDone] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState<IssueCodeRow | null>(null);
  const [linking, setLinking] = useState<IssueCodeRow | null>(null);
  const [campaignId, setCampaignId] = useState("");
  const [campaignNote, setCampaignNote] = useState<{ head: string; lines: string[] } | null>(null);

  const load = useCallback(async () => {
    setLoadErr("");
    const res = await fetch("/api/dashboard/admin/issue-codes", { cache: "no-store" }).catch(() => null);
    const j = res ? await readJson(res) : {};
    if (!res?.ok) { setLoadErr(String(j.detail ?? "불러오지 못했어요.")); return; }
    setData(j as unknown as ListResponse);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // 코드를 다 쓰고 잠깐 멈추면 쓸 수 있는지 본다
  const normCode = code.trim().toUpperCase();
  useEffect(() => {
    if (!normCode) { setCodeCheck(null); return; }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/dashboard/admin/issue-codes/check?code=${encodeURIComponent(normCode)}`).catch(() => null);
      if (!res?.ok) return;
      const j = (await readJson(res)) as { code: string; available: boolean; reason: string };
      setCodeCheck(j);
    }, 400);
    return () => clearTimeout(t);
  }, [normCode]);

  const pool = data?.pool ?? [];
  const groups = data?.groups ?? [];
  const poolIds = useMemo(() => new Set(pool.map((s) => s.restaurant_id)), [pool]);
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;
  const groupIdsInPool = (g: StoreGroup) => g.restaurant_ids.filter((rid) => poolIds.has(rid));
  const groupDirty = (() => {
    if (!activeGroup) return false;
    const ids = groupIdsInPool(activeGroup);
    // 한정쿠폰이 없어져 빠진 매장은 「바뀜」으로 치지 않는다 — 그건 아래 노란 안내가 따로 말한다
    return ids.length !== picked.size || ids.some((rid) => !picked.has(rid));
  })();
  const loadGroup = (g: StoreGroup) => {
    const ids = groupIdsInPool(g);
    setPicked(new Set(ids));
    setActiveGroupId(g.id);
    const dropped = g.restaurant_ids.length - ids.length;
    setGroupNote(dropped > 0 ? `「${g.name}」 중 ${dropped}곳은 지금 한정쿠폰이 없어 빠졌어요.` : "");
  };
  const others = data?.others ?? [];
  const customMap = useMemo(() => new Map(custom.map((c) => [c.restaurant_id, c])), [custom]);
  const customExtra = custom.filter((c) => !poolIds.has(c.restaurant_id)).length;
  const storeCount =
    scope === "all" ? pool.length + customExtra : new Set([...picked, ...custom.map((c) => c.restaurant_id)]).size;
  // 전부 지급이면 받는 수 = 대상 매장 수
  const n = issueAll ? storeCount : Number(selectCount) || 0;
  const titleMax = data?.limits.benefit_title_max ?? 60;
  const subtitleMax = data?.limits.benefit_subtitle_max ?? 100;
  const storeName = (rid: number) =>
    pool.find((s) => s.restaurant_id === rid)?.name ?? others.find((s) => s.restaurant_id === rid)?.name ?? `매장 ${rid}`;

  const fromCampaign = (id: string, ws: Workspace) => {
    const c = ws.campaigns.find((x) => x.id === id);
    if (!c) return;
    const stores: PrefillStore[] = [
      ...others.map((s) => ({ restaurant_id: s.restaurant_id, name: s.name, campus: s.campus, usual: null })),
      ...pool.map((s) => ({ restaurant_id: s.restaurant_id, name: s.name, campus: s.campus, usual: { benefit: s.benefit, benefit_subtitle: s.benefit_subtitle } })),
    ];
    const p = campaignPrefill(c, ws.stores, stores, data?.limits.title_max ?? 50);
    setCampaignId(id);
    // 캠페인 쿠폰은 학생회 쿠폰이 아니다 — 쿠폰함 「특별쿠폰」 묶음으로
    setWallet("special");
    setTitle(p.title);
    const now = new Date();
    now.setSeconds(0, 0);
    const w = campaignWindow(c, localInput(now));
    if (w) { setStartAt(w.start); setEndAt(w.end); }
    setCustom(p.custom);
    // 캠페인 매장만 대상 — 혜택 칸이 빈 매장은 평소 한정쿠폰으로 넣는다
    setScope("pick");
    // 캠페인 쿠폰은 캠페인 매장 전부를 준다 — 고르기 없이(1222)
    setMode("all");
    setPicked(new Set(p.picked));
    setActiveGroupId(null);
    setGroupNote("");
    const lines: string[] = [];
    if (p.titleCut) lines.push(`캠페인명이 길어 쿠폰 이름을 ${data?.limits.title_max ?? 50}자로 잘랐어요.`);
    if (p.missing.length) lines.push(`앱 제휴 매장에서 못 찾음 ${p.missing.length}곳: ${p.missing.join(", ")} — 아래 「매장 이름으로 찾아 넣기」로 직접 넣어 주세요.`);
    if (p.noBenefit.length) lines.push(`보드에 쿠폰 혜택이 비었고 평소 한정쿠폰도 없음 ${p.noBenefit.length}곳: ${p.noBenefit.join(", ")} — 넣으려면 아래에서 혜택을 적어 주세요.`);
    setCampaignNote({
      head: `「${c.name}」(${periodLabel(c)})에서 전용 혜택 ${p.custom.length}곳${p.picked.length ? ` · 평소 한정쿠폰 ${p.picked.length}곳` : ""}을 채우고 지갑 분류를 특별쿠폰, 받는 방식을 전부 지급으로 바꿨어요. ` +
        (w ? `입력 기간은 ${w.fromNow ? "지금" : `${w.start.slice(5, 10).replace("-", "/")} 00:00`}부터 ${w.end.slice(5, 10).replace("-", "/")} 23:59까지예요.` : "입력 기간은 캠페인 날짜를 못 읽어 그대로 뒀어요."),
      lines,
    });
  };

  const validate = (): string => {
    if (!/^[A-Z0-9]{4,20}$/.test(normCode)) return "쿠폰 코드는 영문·숫자 4~20자로 써 주세요.";
    if (codeCheck && codeCheck.code === normCode && !codeCheck.available) return codeCheck.reason;
    if (!title.trim()) return "쿠폰 이름을 입력해 주세요.";
    if (!issueAll && (n < 1 || n > (data?.limits.select_max ?? 10))) return `한 사람이 받는 쿠폰 수는 1~${data?.limits.select_max ?? 10} 사이로 정해 주세요.`;
    const blank = custom.find((c) => !c.title.trim());
    if (blank) return `전용 혜택 내용을 적어 주세요(${storeName(blank.restaurant_id)}).`;
    if (custom.some((c) => c.title.trim().length > titleMax)) return `전용 혜택 내용은 ${titleMax}자 이내로 써 주세요.`;
    if (custom.some((c) => c.subtitle.trim().length > subtitleMax)) return `비고는 ${subtitleMax}자 이내로 써 주세요.`;
    if (storeCount < 1) return "대상 매장을 하나 이상 골라 주세요.";
    if (storeCount < n) return `대상 매장(${storeCount}곳)이 한 사람이 받는 수(${n})보다 적어요.`;
    if (!startAt || !endAt || endAt <= startAt) return "입력 마감은 시작보다 늦어야 해요.";
    return "";
  };

  const openConfirm = () => {
    setDone("");
    const e = validate();
    setFormErr(e);
    if (!e) setConfirming(true);
  };

  const create = async (password: string): Promise<string | null> => {
    const body = {
      code: normCode,
      wallet,
      title: title.trim(),
      select_count: n,
      issue_all: issueAll,
      valid_days: Number(validDays) || 14,
      max_entries: maxEntries ? Number(maxEntries) : null,
      start_at: startAt,
      end_at: endAt,
      restaurant_ids: scope === "pick" ? [...picked] : [],
      group_id: scope === "pick" && activeGroup && !groupDirty ? activeGroup.id : null,
      // 직접 고르기에서 한정쿠폰 매장을 하나도 안 고르면 전용 혜택 매장만 대상이다(빈 목록은 「전체」라서 따로 알린다)
      custom_only: scope === "pick" && picked.size === 0 && custom.length > 0,
      custom_benefits: custom.map((c) => ({ restaurant_id: c.restaurant_id, title: c.title.trim(), subtitle: c.subtitle.trim() })),
      password,
    };
    const res = await fetch("/api/dashboard/admin/issue-codes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = res ? await readJson(res) : {};
    if (!res?.ok) {
      const reason = String(j.detail ?? "발급하지 못했어요.");
      // 비밀번호 문제가 아니면 창을 닫고 폼에 이유를 보인다
      if (!["wrong_password", "password_required", "locked", "password_not_set"].includes(String(j.code))) {
        setConfirming(false);
        setFormErr(reason);
        return null;
      }
      return reason;
    }
    setConfirming(false);
    const scheduled = new Date(startAt).getTime() > Date.now();
    setDone(
      `${normCode} 코드를 ${scheduled ? `${startAt.replace("T", " ")}에 열리게 예약했어요` : "열었어요"}. ` +
        `앱 「코드 입력」에 넣거나 링크·QR 로 들어오면 ${issueAll ? `매장 ${n}곳 쿠폰을 한 번에 받아요` : `매장 ${n}곳을 골라 받아요`}. 링크·QR 은 아래 목록의 「링크·QR」에서 만들어요.`,
    );
    setCode("");
    setCodeCheck(null);
    setMaxEntries("");
    setCustom([]);
    setCampaignId("");
    setCampaignNote(null);
    void load();
    return null;
  };

  const close = async (password: string): Promise<string | null> => {
    if (!closing) return null;
    const res = await fetch(`/api/dashboard/admin/issue-codes/${encodeURIComponent(closing.code)}/close`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    const j = res ? await readJson(res) : {};
    if (!res?.ok) return String(j.detail ?? "닫지 못했어요.");
    setClosing(null);
    void load();
    return null;
  };

  const codeHint =
    codeCheck && codeCheck.code === normCode
      ? codeCheck.available ? "쓸 수 있는 코드예요." : codeCheck.reason
      : "영문·숫자 4~20자. 사용자는 대소문자 상관없이 입력해요.";

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="쿠폰 코드 발급"
        description="앱 「코드 입력」에 넣는 쿠폰 코드를 만듭니다. 코드를 넣은 사람은 대상 매장 중 정한 수만큼 골라 받거나, 고르기 없이 전부 한 번에 받아요(대학가 상관없이). 이번 코드에서만 쓰는 매장 혜택도 적어 넣을 수 있어요."
      />

      {loadErr && <div className="mb-4"><Notice tone="red" title="목록을 불러오지 못했어요">{loadErr}</Notice></div>}

      <Card title="새 쿠폰 코드" description="발급할 때 Houston 2차 비밀번호(푸시알림 보내기와 같은 것)를 한 번 더 물어요.">
        {!data ? (
          <Skeleton rows={4} cols={2} />
        ) : (
          <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); openConfirm(); }}>
            {/* 1. 코드 */}
            <section className="grid gap-3 sm:grid-cols-2">
              <Field label="① 쿠폰 코드" required hint={codeCheck && !codeCheck.available && codeCheck.code === normCode ? undefined : codeHint}
                error={codeCheck && codeCheck.code === normCode && !codeCheck.available ? codeCheck.reason : undefined}>
                <Input value={code} maxLength={20} placeholder="예: KNUWINTER" autoCapitalize="characters"
                  onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase())} />
              </Field>
            </section>

            {/* 2. 종류 */}
            <section className="grid gap-3">
              <p className="text-[13px] font-semibold text-gray-900">② 쿠폰 종류</p>
              <CampaignLoader value={campaignId} onPick={fromCampaign} />
              {campaignNote && (
                <Notice tone={campaignNote.lines.length ? "amber" : "blue"} title="캠페인에서 불러왔어요">
                  <p>{campaignNote.head}</p>
                  {campaignNote.lines.map((t) => <p key={t} className="mt-1">{t}</p>)}
                </Notice>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="지갑 분류" hint="쿠폰함에서 어느 묶음에 들어갈지">
                  <Segmented<Wallet>
                    label="지갑 분류"
                    value={wallet}
                    onChange={(w) => {
                      setWallet(w);
                      if (title === "[학생회 전용 쿠폰 ✨]" && w === "special") setTitle("[특별 쿠폰 ✨]");
                      if (title === "[특별 쿠폰 ✨]" && w === "student_council") setTitle("[학생회 전용 쿠폰 ✨]");
                    }}
                    options={(data.wallets ?? []).map((w) => ({ key: w.key, label: w.label }))}
                  />
                </Field>
                <Field label="쿠폰 이름" required hint="쿠폰함에 보이는 이름">
                  <Input value={title} maxLength={data.limits.title_max} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Field label="사용 기간" hint="받은 날부터 며칠 쓸 수 있는지(골라 받는 기한도 같아요)">
                  <div className="flex items-center gap-2">
                    <div className="w-24 shrink-0"><Input type="number" min={1} max={data.limits.valid_days_max} value={validDays} onChange={(e) => setValidDays(e.target.value)} /></div>
                    <span className="text-[13px] text-gray-600">일</span>
                  </div>
                </Field>
                <Field label="대상 매장" hint="한정쿠폰이 등록된 매장만 고를 수 있어요. 다른 매장은 아래 「이번 코드 전용 혜택」으로 넣어요. 대학가와 상관없이 코드를 넣은 사람 모두에게 대상 매장이 다 보여요.">
                  <Segmented<"all" | "pick">
                    label="대상 매장"
                    value={scope}
                    onChange={setScope}
                    options={[{ key: "all", label: `한정쿠폰 매장 전체 (${pool.length}곳)` }, { key: "pick", label: "묶음 · 직접 고르기" }]}
                  />
                </Field>
              </div>
              {scope === "pick" && (
                <StorePicker
                  pool={pool}
                  picked={picked}
                  onChange={setPicked}
                  custom={customMap}
                  top={
                    <>
                      <StoreGroups
                        groups={groups}
                        active={activeGroup}
                        dirty={groupDirty}
                        picked={picked}
                        onLoad={loadGroup}
                        onSaved={(g) => { setActiveGroupId(g.id); setGroupNote(""); void load(); }}
                        onDeleted={() => { setActiveGroupId(null); setGroupNote(""); void load(); }}
                      />
                      {groupNote && <p className="mb-2 text-[12px] text-amber-800">{groupNote}</p>}
                    </>
                  }
                />
              )}
              <CustomBenefits pool={pool} others={others} rows={custom} onChange={setCustom} titleMax={titleMax} subtitleMax={subtitleMax} />
            </section>

            {/* 3. 개수 · 기간 */}
            <section className="grid gap-3">
              <p className="text-[13px] font-semibold text-gray-900">③ 받는 방식 · 입력 기간</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="받는 방식"
                  required
                  hint={issueAll ? "코드를 넣거나 링크·QR 로 들어오면 고르기 없이 대상 매장 쿠폰을 매장당 1장씩 모두 받아요." : "코드를 넣은 사람이 대상 매장 중 정한 수만큼 골라 받아요(매장당 1장)."}
                >
                  <div className="grid gap-2">
                    <Segmented<"pick" | "all">
                      label="받는 방식"
                      value={mode}
                      onChange={setMode}
                      options={[{ key: "pick", label: "매장 골라 받기" }, { key: "all", label: `전부 지급 (${storeCount}곳)` }]}
                    />
                    {!issueAll && (
                      <div className="flex items-center gap-2">
                        <div className="w-24 shrink-0"><Input type="number" min={1} max={data.limits.select_max} value={selectCount} onChange={(e) => setSelectCount(e.target.value)} aria-label="한 사람이 고르는 매장 수" /></div>
                        <span className="text-[13px] text-gray-600">곳 고르기</span>
                      </div>
                    )}
                    {!issueAll && storeCount > 0 && n >= storeCount && (
                      <p className="text-[12px] text-amber-800">대상 매장 {storeCount}곳을 다 고르게 돼요 — 「전부 지급」이 더 간단해요.</p>
                    )}
                  </div>
                </Field>
                <Field label="선착순 인원" hint="비우면 제한 없음. 동시에 몰리면 몇 명 넘칠 수 있어요.">
                  <div className="flex items-center gap-2">
                    <div className="w-32 shrink-0"><Input type="number" min={1} placeholder="제한 없음" value={maxEntries} onChange={(e) => setMaxEntries(e.target.value)} /></div>
                    <span className="text-[13px] text-gray-600">명</span>
                  </div>
                </Field>
                <Field label="입력 시작" required hint="지금보다 뒤로 두면 그 시각에 열려요(예약). 링크·QR 은 미리 걸어 둬도 돼요.">
                  <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
                </Field>
                <Field label="입력 마감" required>
                  <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
                </Field>
              </div>
            </section>

            {formErr && <Notice tone="red" title="확인해 주세요">{formErr}</Notice>}
            {done && <Notice tone="blue" title="발급 완료">{done}</Notice>}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
              <p className="text-[12.5px] text-gray-600">
                <strong className="text-gray-900">{normCode || "코드"}</strong> 를 넣으면 {WALLET_LABEL[wallet]} 「{title || "쿠폰"}」을
                매장 {storeCount}곳{custom.length ? `(전용 혜택 ${custom.length}곳 포함)` : ""}{" "}
                {issueAll ? <strong className="text-gray-900">전부 한 번에</strong> : <>중 <strong className="text-gray-900">{n || "?"}곳</strong> 골라</>} 받아요 · 받은 날부터 {validDays || "?"}일
                {maxEntries ? ` · 선착순 ${maxEntries}명` : ""}
              </p>
              <Button type="submit" variant="primary">발급하기</Button>
            </div>
          </form>
        )}
      </Card>

      <div className="mt-5">
        <Card title="쿠폰 코드 목록" description="쿠폰 코드 최근 50개. 받은 쿠폰 수에는 만료되어 지워진 쿠폰이 빠져요." flush>
          {!data ? (
            <div className="p-4"><Skeleton rows={4} cols={6} /></div>
          ) : data.codes.length === 0 ? (
            <Empty title="아직 만든 코드가 없어요" />
          ) : (
            <Table minWidth="52rem">
              <thead>
                <tr>
                  <Th>코드</Th>
                  <Th>상태</Th>
                  <Th>종류</Th>
                  <Th>개수</Th>
                  <Th>입력 기간</Th>
                  <Th>입력 · 받음 · 사용</Th>
                  <Th>만든 사람</Th>
                  <Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {data.codes.map((c) => (
                  <tr key={c.code} className="border-t border-black/[0.05]">
                    <Td><span className="font-mono font-semibold">{c.code}</span></Td>
                    <Td><Chip tone={STATE_CHIP[c.state].tone} dot={c.state === "open"}>{STATE_CHIP[c.state].label}</Chip></Td>
                    <Td>
                      <span className="block text-[13px]">{c.title}</span>
                      <span className="block text-[11.5px] text-gray-500">{WALLET_LABEL[c.wallet]}{c.valid_days ? ` · ${c.valid_days}일` : ""}</span>
                      {c.target && <span className="block text-[11.5px] text-gray-500">대상 · {c.target}</span>}
                    </Td>
                    <Td>
                      {c.issue_all ? `전부 지급 ${c.select_count}곳` : `${c.select_count}곳 고르기`}
                      {c.max_entries ? <span className="block text-[11.5px] text-gray-500">선착순 {c.max_entries}명</span> : null}
                    </Td>
                    <Td><span className="text-[12.5px] whitespace-nowrap">{fmtWhen(c.start_at)} ~ {fmtWhen(c.end_at)}</span></Td>
                    <Td><span className="tabular-nums">{c.entries}명 · {c.issued}장 · {c.redeemed}장</span></Td>
                    <Td><span className="text-[12.5px] text-gray-600">{c.via_aether ? c.created_by || "—" : "개발 명령"}</span></Td>
                    <Td>
                      {c.state !== "closed" && (
                        <div className="flex gap-1.5 whitespace-nowrap">
                          {canLinkCode(c.code) && (
                            <Button size="sm" variant="secondary" onClick={() => setLinking(c)}>링크·QR</Button>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => setClosing(c)}>닫기</Button>
                        </div>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {confirming && (
        <PasswordDialog
          title={`${normCode} 발급`}
          confirmLabel="발급하기"
          summary={
            <>
              {WALLET_LABEL[wallet]} 「{title.trim()}」 · 매장 {storeCount}곳{custom.length ? `(전용 혜택 ${custom.length}곳 포함)` : ""} {issueAll ? "전부 지급" : `중 ${n}곳 골라 받기`} · 받은 날부터 {validDays}일
              {maxEntries ? ` · 선착순 ${maxEntries}명` : ""}
              <br />
              입력 {startAt.replace("T", " ")} ~ {endAt.replace("T", " ")}
            </>
          }
          onCancel={() => setConfirming(false)}
          onConfirm={create}
        />
      )}
      {linking && (
        <CodeLinkDialog
          code={linking.code}
          opensAt={linking.state === "scheduled" ? linking.start_at : null}
          onClose={() => setLinking(null)}
        />
      )}
      {closing && (
        <PasswordDialog
          title={`${closing.code} 닫기`}
          confirmLabel="지금 닫기"
          danger
          summary="지금부터 이 코드를 넣을 수 없어요. 이미 받은 쿠폰과 고르는 중인 선택권은 그대로 남아요."
          onCancel={() => setClosing(null)}
          onConfirm={close}
        />
      )}
    </div>
  );
}
