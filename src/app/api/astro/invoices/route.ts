import { NextRequest, NextResponse } from "next/server";
import { actorName, requireTool } from "@/lib/draft/guard";
import { readDraft, writeDraft } from "@/lib/draft/store";
import { seedInvoices, seedIssuer, seedStoreOps } from "@/lib/draft/seed";
import { fetchBackendJson } from "@/lib/draft/toolProxy";
import { isPreview, previewRestaurants } from "@/lib/draft/previewStores";
import { chargeableMonths, emptyStoreOps, invoiceCovers, invoiceMonths, isPaidTier, isVacationMonth, openMonths, periodRangeLabel, planBilling, resumeMonth, resumePeriod, type BackendRestaurant, type IssuerSettings, type StoreOps, type TaxInvoice } from "@/lib/draft/types";
import { kstToday } from "@/lib/draft/appRange";
import { notifyPartnerOps } from "@/lib/slack";
import { payNote } from "@/lib/draft/doneLog";
import { recordDone } from "@/lib/draft/doneRecord";
import { readFailed, remoteGet, remoteSend } from "@/lib/draft/remote";

/**
 * 세금계산서 목록 · 월납 일괄 생성.
 *
 * 세발에서 가져온 것: 품의 → 승인 → 발행 세 단계, 단계마다 슬랙(📄/🧾/✅).
 * 우리가 더한 것: **월납 청구 자동 생성** — 유료 매장 × 월 이용료를 매월 한 번에 품의로 세운다.
 * 매장이 "N개월분씩"(billing_months)으로 정해져 있으면 청구 시작 월부터 N달 간격의 달에만 만들고, 금액은 월 이용료 × N, 계산서는 첫 달(period)부터 N달을 덮는다.
 * 방학(1·2월, 7·8월)은 구독료 0원이라 만들지 않는다. 방학에 여러 달 묶음을 고르면 학기 선납이라 개강 달(3월·9월)부터 끊는다.
 * 세발 분석(0830)이 말한 "만드는 이유의 80%"가 이것이다.
 */

const KEY = "astro_invoices";

export async function GET(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  const period = req.nextUrl.searchParams.get("period");
  const r = await remoteGet<{ invoices: TaxInvoice[] }>("/api/astro/invoices/", period ? `period=${period}` : undefined);
  if (r.handled) {
    if (!r.ok) return NextResponse.json(r.data ?? { detail: "청구를 읽지 못했습니다." }, { status: r.status });
    return NextResponse.json({ invoices: r.data?.invoices ?? [], draft: false });
  }
  let list = readDraft<TaxInvoice[]>(KEY, seedInvoices);
  if (period) list = list.filter((i) => invoiceCovers(i, period));
  return NextResponse.json({ invoices: list, draft: true });
}

/**
 * POST { period: "2026-09", requested_by, months? } → 그 달 계산서가 없는 유료 매장마다 품의(PENDING) 생성.
 * months(1~12)를 주면 이번 생성에 한해 모든 매장을 그 개월 수로 묶어 period 부터 끊는다(매장 설정·끊는 달 규칙을 무시).
 * 안 주면 매장별 billing_months 를 따른다.
 */
export async function POST(req: NextRequest) {
  const deny = await requireTool("restaurants");
  if (deny) return deny;
  /** 여러 매장을 한 번에 처리하는 중이면 매장별 알림을 끈다 — 끝에 bulk-notice 가 글 하나로 알린다 (1226) */
  const quiet = req.nextUrl.searchParams.get("quiet") === "1";
  const { period, requested_by, restaurant_id, paid_on, months: monthsIn } = (await req.json().catch(() => ({}))) as { period?: string; requested_by?: string; restaurant_id?: number; paid_on?: string; months?: number };
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return NextResponse.json({ detail: "period 는 YYYY-MM 이어야 합니다." }, { status: 400 });
  const forced = monthsIn === undefined || monthsIn === null ? null : Number(monthsIn);
  if (forced !== null && (!Number.isInteger(forced) || forced < 1 || forced > 12)) return NextResponse.json({ detail: "months 는 1~12 사이 정수여야 합니다." }, { status: 400 });
  // restaurant_id 를 주면 그 매장 한 곳만 만든다 — 입금 현황 표에서 한 줄만 되살릴 때 (민열님 0914).
  const only = typeof restaurant_id === "number" ? restaurant_id : null;
  // paid_on 을 같이 주면 **만들고 곧바로 입금까지 찍는다.**
  // 돈은 이미 들어와 있는데 청구서를 먼저 만들라고 시키는 건 순서가 뒤바뀐 요구다 (민열님 0914).
  if (paid_on !== undefined) {
    if (only === null) return NextResponse.json({ detail: "입금을 찍으려면 매장을 지정해야 합니다." }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paid_on)) return NextResponse.json({ detail: "입금일은 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
    // 서버 시계는 UTC 라 한국 오전 9시 전에는 오늘 날짜가 "미래"로 거절됐다 — 한국 날짜로 견준다 (1224)
    if (paid_on > kstToday()) return NextResponse.json({ detail: "입금일은 오늘 이후가 될 수 없습니다." }, { status: 400 });
  }

  const b = await fetchBackendJson<{ restaurants?: BackendRestaurant[] }>("/api/dashboard/restaurants/");
  const stores = b?.restaurants ?? (isPreview() ? previewRestaurants() : []);
  // 운영 값(월 이용료·납부 방식·청구 시작 월)도 원본에서 읽는다 — 초안에서 읽으면
  // DB 에 적어 둔 금액을 못 보고 "월 이용료 없음"으로 건너뛴다.
  const opsRemote = await remoteGet<{ ops: StoreOps[] }>("/api/astro/stores/ops/");
  const opsSrc = opsRemote.handled && opsRemote.ok ? (opsRemote.data?.ops ?? []) : readDraft<StoreOps[]>("astro_store_ops", seedStoreOps);
  const ops = new Map(opsSrc.map((o) => [o.id, { ...emptyStoreOps(o.id), ...o }]));
  const issuerRemote = await remoteGet<{ issuer: IssuerSettings }>("/api/astro/issuer/");
  const issuer = issuerRemote.handled && issuerRemote.ok && issuerRemote.data?.issuer?.item_template
    ? issuerRemote.data.issuer
    : readDraft<IssuerSettings>("astro_issuer", seedIssuer);
  const remoteList = await remoteGet<{ invoices: TaxInvoice[] }>("/api/astro/invoices/");
  if (!isPreview() && [opsRemote, issuerRemote, remoteList].some(readFailed)) return NextResponse.json({ detail: "지금 서버를 읽지 못해 아무것도 바꾸지 않았습니다. 잠시 뒤 다시 해 주세요." }, { status: 503 });
  const onBackend = remoteList.handled && remoteList.ok;
  const existing = onBackend ? (remoteList.data?.invoices ?? []) : readDraft<TaxInvoice[]>(KEY, seedInvoices);
  const live = existing.filter((i) => i.status !== "CANCELED" && i.status !== "REJECTED");

  const actor = await actorName();

  // 이미 그 달 청구가 있는 매장에 입금만 찍으러 온 경우 — 새로 만들지 않고 그 건을 쓴다.
  if (paid_on !== undefined && only !== null) {
    const target = forced !== null && forced > 1 ? resumePeriod(period) : period; // 방학에 받은 학기 선납은 개강 달 것이다
    const found = existing.find((i) => i.restaurant_id === only && invoiceCovers(i, target) && !["CANCELED", "REJECTED"].includes(i.status));
    // 여러 달 선납 입금을 한 달짜리 기존 건에 찍으면 나머지 달이 사라진다 — 기간이 같을 때만 그 건을 쓴다
    if (found && forced !== null && forced > 1 && (found.period !== target || invoiceMonths(found) !== chargeableMonths(target, forced))) {
      return NextResponse.json({ detail: `${periodRangeLabel(found.period, invoiceMonths(found))} 청구가 이미 있어 선납과 기간이 다릅니다. 세금계산서 탭에서 그 건을 먼저 정리하세요.` }, { status: 409 });
    }
    if (found) {
      if (found.paid_at) return NextResponse.json({ detail: "이미 입금 확인된 건입니다." }, { status: 409 });
      if (onBackend) {
        const r = await remoteSend<{ invoice: TaxInvoice }>("PATCH", `/api/astro/invoices/${found.id}/`, { action: "mark-paid", paid_at: paid_on });
        if (!r.ok) return NextResponse.json(r.data ?? { detail: "입금을 찍지 못했습니다." }, { status: r.status });
        await recordDone(only, [payNote()], actor ?? requested_by ?? "unknown");
        if (!quiet) await notifyPartnerOps(`:moneybag: *입금 확인* — ${found.name} · ${found.total.toLocaleString()}원 · ${paid_on} · ${actor ?? requested_by ?? ""}`);
        return NextResponse.json({ ok: true, created: 0, paid: 1, invoice_id: found.id, skipped: [], draft: false });
      }
      const at = `${paid_on}T00:00:00.000Z`;
      const list = readDraft<TaxInvoice[]>(KEY, seedInvoices).map((i) => (i.id === found.id ? { ...i, paid_at: at } : i));
      writeDraft(KEY, list);
      await syncPaid(only, at, actor ?? requested_by ?? "unknown");
      await recordDone(only, [payNote()], actor ?? requested_by ?? "unknown");
      if (!quiet) await notifyPartnerOps(`:moneybag: *입금 확인* — ${found.name} · ${found.total.toLocaleString()}원 · ${paid_on} · ${actor ?? requested_by ?? ""}`);
      return NextResponse.json({ ok: true, created: 0, paid: 1, invoice_id: found.id, skipped: [], draft: true });
    }
  }

  const now = new Date().toISOString();
  const [y, m] = (forced !== null && forced > 1 ? resumePeriod(period) : period).split("-");
  const label = `${y}년 ${Number(m)}월`;
  const created: TaxInvoice[] = [];
  const skipped: string[] = [];

  // 방학 구독료 0원 — 매장마다 되풀이하지 않고 한 번만 말한다
  if (isVacationMonth(period) && (forced === null || forced === 1)) skipped.push(`${label}은 방학 구독료 0원 · ${resumeMonth(period)}월 재개`);

  for (const s of stores) {
    if (only !== null && s.restaurant_id !== only) continue;
    if (s.is_affiliate === false || !isPaidTier(s.tier)) continue;
    const o = ops.get(s.restaurant_id);
    const plan = planBilling(o, period, forced);
    if ("skip" in plan && plan.skip === "vacation") continue;
    const fee = o?.monthly_fee ?? null;
    if (!fee || fee <= 0) { skipped.push(`${s.name} (월 이용료 없음)`); continue; }
    if (o?.pay_cycle === "LUMP") { skipped.push(`${s.name} (일시납)`); continue; }
    // 청구 시작 월 전이면 만들지 않는다 — 월 중간 합류 매장은 이번 달/다음 달을 고르게 했다
    const start = o?.billing_start_period ?? (o?.contract_started_on ? o.contract_started_on.slice(0, 7) : null);
    if (start && ("skip" in plan ? period : plan.period) < start) { skipped.push(`${s.name} (${Number(start.slice(5))}월부터)`); continue; }
    // 여러 달치 매장은 끊는 달이 아니면 만들지 않는다 (앞 계산서가 이 달을 이미 덮고 있거나, 아직 차례가 아님)
    if ("skip" in plan) continue;
    // 이미 덮인 달은 다시 만들지 않는다. 뒤쪽 달만 겹치면 그 앞까지만 끊는다(통째로 건너뛰면 첫 달이 빠진다).
    const from = plan.period;
    const n = openMonths(live.filter((i) => i.restaurant_id === s.restaurant_id), from, plan.months, forced !== null);
    if (n === 0) continue;
    // 월 이용료는 VAT 포함(시트 열 이름). 공급가 = 합계 / 1.1, 세액 = 나머지.
    const total = fee * n;
    const supply = Math.round(total / 1.1);
    const tax = total - supply;
    created.push({
      // 반려·취소 뒤 재청구는 같은 id 를 두 번 만들면 안 된다 — 뒤에 -2, -3 을 붙인다.
      id: (() => { const base = `inv-${from}-${s.restaurant_id}`; let id = base; for (let k = 2; existing.some((i) => i.id === id); k++) id = `${base}-${k}`; return id; })(),
      restaurant_id: s.restaurant_id,
      name: s.name,
      title: issuer.item_template.replace("{period}", periodRangeLabel(from, n)),
      period: from,
      months: n,
      supply, tax, total,
      tax_type: "TAXABLE",
      receipt_type: "CLAIM",
      write_date: now.slice(0, 10),
      counterparty: { biz_no: o?.biz_no ?? null, ceo: o?.owner_name ?? null, email: o?.owner_email ?? null, phone: o?.owner_phone ?? null },
      status: "PENDING",
      requested_by: actor ?? requested_by ?? "unknown",
      requested_at: now,
      approved_by: null, approved_at: null, issued_at: null,
      nts_no: null, bolta_key: null, url: null, fail_code: null, attempts: 0, reject_reason: null,
      paid_at: null,
      memo: null,
    });
  }

  // 만들면서 곧바로 입금까지 (한 매장일 때만)
  const at = paid_on ? `${paid_on}T00:00:00.000Z` : null;
  if (at) for (const c of created) c.paid_at = at;

  // 백엔드가 원본이면 거기에 넣는다. 실패하면 만들었다고 말하지 않는다.
  if (onBackend) {
    const saved: TaxInvoice[] = [];
    for (const c of created) {
      const { id: _drop, ...payload } = c;
      const r = await remoteSend<{ invoice: TaxInvoice }>("POST", "/api/astro/invoices/", payload);
      if (r.ok && r.data?.invoice) saved.push(r.data.invoice);
      else if (r.handled && r.status !== 409) return NextResponse.json(r.data ?? { detail: "청구를 만들지 못했습니다." }, { status: r.status });
    }
    if (saved.length) {
      if (at) {
        for (const c of saved) await recordDone(c.restaurant_id, [payNote()], actor ?? requested_by ?? "unknown");
        if (!quiet) for (const c of saved) await notifyPartnerOps(`:moneybag: *입금 확인* — ${c.name} · ${c.total.toLocaleString()}원 · ${paid_on} · ${actor ?? requested_by ?? ""}`);
      } else {
        await notifyPartnerOps(
          `:page_facing_up: *세금계산서 품의 ${saved.length}건* — ${label} 월납 · ${actor ?? requested_by ?? ""}\n${saved.map((c) => `· ${c.name} ${c.total.toLocaleString()}원`).join("\n")}`
        );
      }
    }
    return NextResponse.json({ ok: true, created: saved.length, paid: at ? saved.length : 0, invoice_id: at ? saved[0]?.id : undefined, skipped, draft: false });
  }

  if (created.length) {
    writeDraft(KEY, [...created, ...existing]);
    if (at) {
      for (const c of created) { await syncPaid(c.restaurant_id, at, actor ?? requested_by ?? "unknown"); await recordDone(c.restaurant_id, [payNote()], actor ?? requested_by ?? "unknown"); }
      if (!quiet) await notifyPartnerOps(`:moneybag: *입금 확인* — ${created.map((c) => `${c.name} ${c.total.toLocaleString()}원`).join(", ")} · ${paid_on} · ${actor ?? requested_by ?? ""}`);
    } else {
      await notifyPartnerOps(
        `:page_facing_up: *세금계산서 품의 ${created.length}건* — ${label} 월납 · ${actor ?? requested_by ?? ""}\n${created.map((c) => `· ${c.name} ${c.total.toLocaleString()}원`).join("\n")}`
      );
    }
  }
  return NextResponse.json({ ok: true, created: created.length, paid: at ? created.length : 0, invoice_id: at ? created[0]?.id : undefined, skipped, draft: true });
}

/** 입금을 찍으면 매장 운영의 수금 상태도 같은 값으로 옮긴다 — 두 화면이 다른 말을 하지 않게. */
async function syncPaid(restaurantId: number, at: string, by: string) {
  // 백엔드가 원본이면 거기서 이미 맞춰 준다(계산서 뷰가 StoreOps 를 같이 고친다).
  // 초안 경로일 때만 여기서 맞춘다 — 두 곳에 쓰면 값이 갈라진다.
  const list = [...readDraft<StoreOps[]>("astro_store_ops", seedStoreOps)];
  const idx = list.findIndex((o) => o.id === restaurantId);
  const base = { ...emptyStoreOps(restaurantId), ...(idx === -1 ? {} : list[idx]) };
  const next: StoreOps = { ...base, billing: "PAID", billing_checked_at: at.slice(0, 10), billing_checked_by: by, updated_at: new Date().toISOString(), updated_by: by };
  if (idx === -1) list.push(next); else list[idx] = next;
  writeDraft("astro_store_ops", list);
}
