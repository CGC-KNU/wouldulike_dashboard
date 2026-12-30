"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import PapillonShell from "./satellite/PapillonShell";
import ProductShell from "./ProductShell";
import FinanceOverview from "./finance/FinanceOverview";
import FinanceGlossary from "./finance/FinanceGlossary";
import FinanceIncome from "./finance/FinanceIncome";
import FinanceExpense from "./finance/FinanceExpense";
import CouponCodeTab from "./coupons/CouponCodeTab";
import { canViewFinance } from "@/lib/finance/access";
import { canIssueCouponCodes } from "@/lib/coupons/access";
import { canUseProbeAgent } from "@/lib/probe/access";
import ToolShell from "./_shared/ToolShell";
import AstroHome from "./astro/AstroHome";
import BenefitApprovals from "./astro/BenefitApprovals";
import CommunicationScreen from "@/components/communication/CommunicationScreen";
import CalendarPage from "./astro/CalendarPage";
import SpotBoard from "./astro/SpotBoard";
import ProbeHome from "./probe/ProbeHome";
import ProbeAgent from "./probe/ProbeAgent";
import InstaTrend from "./probe/InstaTrend";
import AppMetrics from "./probe/AppMetrics";
import WebMetrics from "./probe/WebMetrics";
import LiveMetrics from "./probe/LiveMetrics";
import CastorHome from "./castor/CastorHome";
import Atlas from "./atlas/Atlas";
import Playroom from "./playroom/Playroom";
import Hub from "./hub/Hub";
import CampaignBoard from "./campaign/CampaignBoard";
import Cocoon from "./cocoon/Cocoon";
import Roadmap from "./roadmap/Roadmap";
import DriveScreen from "./DriveScreen";
import ImageUploader from "@/components/ImageUploader";
import { BenefitCatalogSection, BenefitGlance, StampRuleSection } from "@/components/CouponCatalog";
import AstroOverview from "./astro/AstroOverview";
import LeadPipeline from "./astro/LeadPipeline";
import ContractBoard from "./astro/ContractBoard";
import BillingBoard from "./astro/BillingBoard";
import AstroDocs from "./astro/AstroDocs";
import TaxInvoices from "./astro/TaxInvoices";
import QuoteBoard from "./astro/QuoteBoard";
import DuplicateStoreChoice, { dupsOf, type DupStore } from "./astro/DuplicateStoreChoice";
import ProbeOverview from "./probe/ProbeOverview";
import DataQuality from "./probe/DataQuality";
import MileageOps from "./probe/MileageOps";
import SurveyOps from "./probe/SurveyOps";
import SignupInflow from "./probe/SignupInflow";
import QrPath from "./probe/QrPath";
import AppErrors from "./probe/AppErrors";
import Reports from "./probe/Reports";
import CastorMap from "./castor/CastorMap";
import dynamic from "next/dynamic";
const HubbleMap = dynamic(() => import("./hubble/HubbleMap"), { ssr: false });
import HubbleWatch from "./hubble/HubbleWatch";
import OrbitBoard from "./orbit/OrbitBoard";
import PolarisMap from "./_shared/PolarisMap";
import CastorScreen from "./castor/CastorScreen";
import CastorResearch from "./castor/CastorResearch";
import CastorRefs from "./castor/CastorRefs";
import CastorFlow from "./castor/CastorFlow";
import CastorChanges from "./castor/CastorChanges";
import CastorExperiments from "./castor/CastorExperiments";
import "./castor/castor.css";
import Launcher from "./_shared/Launcher";
import CommandPalette from "./_shared/CommandPalette";
import AppRail from "./_shared/AppRail";
import AppBar from "./_shared/AppBar";
import HeaderTools from "./_shared/HeaderTools";
import { useSatelliteStatus, navBadges } from "./_shared/useSatelliteStatus";
import ProbeSubTabs from "./probe/ProbeSubTabs";
import { probeGroupOf, probeGroups } from "./probe/nav";
import { useWeekIssues } from "./_shared/useWeekIssues";
import Satty from "./_shared/Satty";
import { Spinner } from "@/app/dashboard/admin/_shared/ui";
import { askAdminMe, fetchAdminMe } from "@/lib/adminMe";

/* ─── 타입 ─── */
interface Restaurant {
  restaurant_id: number;
  name: string;
  tier: string | null;
  is_affiliate?: boolean;
}
interface Stats {
  revisit_this_month: number;
  loyal_total: number;
  coupon_redeemed_this_month: number;
  stamp_earned_this_month: number;
}
type SortKey = "name" | "tier" | "id";
type SortDir = "asc" | "desc";
type Tab =
  | "restaurants"
  | "content"
  | "notifications"
  | "restaurant-notifications"
  // Aether › 쿠폰 — 앱 입력 쿠폰 코드 발급 (1209)
  | "coupon-codes"
  | "satellite"
  | "settings"
  // Aether › 재무 — 민열 · 재민만
  | "finance-overview"
  | "finance-glossary"
  | "finance-income"
  | "finance-expense"
  // Astro(영업) 확장 — 2026-08-07 요구사항 3종을 담는 화면들
  | "astro-home"
  | "astro-calendar"
  | "astro-spots"
  | "astro-ops"
  | "astro-leads"
  | "astro-contracts"
  | "astro-benefits"
  | "astro-notices"
  | "astro-billing"
  | "astro-docs"
  | "astro-tax"
  | "astro-quotes"
  // Probe(지표·데이터)
  | "probe-home"
  | "probe-agent"
  | "probe-metrics"
  | "probe-live"
  | "probe-app"
  | "probe-web"
  | "probe-signups"
  | "probe-qr"
  | "probe-errors"
  | "probe-quality"
  | "probe-reports"
  | "probe-mileage"
  | "probe-surveys"
  | "probe-insta"
  // Castor(앱 구조·여정)
  | "hubble-map"
  | "hubble-watch"
  | "orbit-board"
  | "polaris-map"
  | "castor-home"
  | "castor-map"
  | "castor-flow"
  | "castor-screen"
  | "castor-changes"
  | "castor-experiments"
  | "castor-research"
  | "castor-refs"
  | "atlas-team"
  | "atlas-mission"
  | "atlas-tools"
  | "atlas-history"
  | "playroom"
  | "hub"
  | "campaign"
  | "cocoon"
  | "roadmap";

type Department = "SUPERADMIN" | "ADMIN" | "MARKETING" | "SALES";
type SatelliteRole = "LEAD" | "MEMBER";

interface Permissions {
  can_restaurants: boolean;
  can_content: boolean;
  can_marketing: boolean;
  can_satellite: boolean;
}

interface AdminMe {
  username: string;
  display_name: string;
  department: Department;
  department_label: string;
  satellite_role: SatelliteRole;
  /** 대외 직함 (PO·CEO). 없으면 표시하지 않는다. */
  title?: string | null;
  is_superadmin: boolean;
  is_admin: boolean;
  is_marketing: boolean;
  account_id: number | null;
  kakao_id: number | null;
  permissions: Permissions;
}

/* ─── 상수 ─── */
const TIER_ORDER: Record<string, number> = { CONTENT: 3, BOOST: 2, FREE: 1 };
const TIER_STYLE: Record<string, string> = {
  FREE: "bg-gray-100 text-gray-600",
  BOOST: "bg-amber-100 text-amber-700",
  CONTENT: "bg-indigo-100 text-indigo-700",
};
/* ─── 유틸 ─── */
function sortRestaurants(list: Restaurant[], key: SortKey, dir: SortDir) {
  return [...list].sort((a, b) => {
    let cmp = 0;
    if (key === "name") cmp = a.name.localeCompare(b.name, "ko");
    else if (key === "tier") cmp = (TIER_ORDER[b.tier ?? ""] ?? 0) - (TIER_ORDER[a.tier ?? ""] ?? 0);
    else cmp = a.restaurant_id - b.restaurant_id;
    return dir === "asc" ? cmp : -cmp;
  });
}

/* ═══════════════════════════════════════════════════
   식당 드로어
═══════════════════════════════════════════════════ */
function RestaurantDrawer({
  r,
  onClose,
  onUpdated,
  onDeleted,
}: {
  r: Restaurant;
  onClose: () => void;
  onUpdated: (updated: Partial<Restaurant>) => void;
  onDeleted: (id: number) => void;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [campaignCount, setCampaignCount] = useState<number | null>(null);
  const [deleteStep, setDeleteStep] = useState<null | "confirm1" | "confirm2">(null);
  const [secondaryPw, setSecondaryPw] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [actionPending, setActionPending] = useState(false);

  // 홍보물 관리
  const [posterUrl, setPosterUrl] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [promoLoading, setPromoLoading] = useState(true);
  const [promoSaving, setPromoSaving] = useState(false);
  /** 지금 값을 제대로 읽었는가 — 못 읽었으면 저장이 지우개가 된다 (0925) */
  const [promoReadOk, setPromoReadOk] = useState(false);
  const [promoSaved, setPromoSaved] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<string[] | null>(null);

  useEffect(() => {
    fetch(`/api/dashboard/stats?rid=${r.restaurant_id}`)
      .then((res) => res.json())
      .then((data) => setStats(data.stats ?? null))
      .catch(() => setStats(null))
      .finally(() => setStatsLoading(false));
    fetch(`/api/dashboard/admin/campaigns/history?rid=${r.restaurant_id}`)
      .then((res) => res.json())
      .then((data: unknown[]) => setCampaignCount(Array.isArray(data) ? data.length : null))
      .catch(() => setCampaignCount(null));
    fetch(`/api/dashboard/admin/promo-files/${r.restaurant_id}`)
      .then((res) => res.json())
      .then((data: { poster_url?: string; qr_url?: string }) => {
        setPosterUrl(data.poster_url ?? "");
        setQrUrl(data.qr_url ?? "");
        setPromoReadOk(true);
      })
      // 0925: 읽기가 실패하면 두 칸이 빈 문자열로 남고, 그 상태에서 저장을 누르면
      // **그 매장의 포스터·QR 주소가 지워졌다.** 확인도 없고 알려 주지도 않았다.
      // 못 읽었으면 저장을 막는다 — 덮어쓸 값이 우리 것이 아니다.
      .catch(() => setPromoReadOk(false))
      .finally(() => setPromoLoading(false));
    fetch(`/api/dashboard/restaurant?rid=${r.restaurant_id}`)
      .then((res) => res.json())
      .then((data: { s3_image_urls?: string[] }) => setPhotoUrls(data.s3_image_urls ?? []))
      .catch(() => setPhotoUrls([]));
  }, [r.restaurant_id]);

  async function savePromoFiles() {
    if (!promoReadOk) { window.alert("지금 값을 읽지 못해서 저장할 수 없습니다. 화면을 새로고침해 주세요."); return; }
    setPromoSaving(true);
    setPromoSaved(false);
    try {
      const res = await fetch(`/api/dashboard/admin/promo-files/${r.restaurant_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poster_url: posterUrl, qr_url: qrUrl }),
      });
      if (res.ok) { setPromoSaved(true); return; }
      const d = (await res.json().catch(() => ({}))) as { detail?: string };
      window.alert(d.detail ?? `저장하지 못했습니다 (${res.status}).`);
    } finally { setPromoSaving(false); }
  }

  async function toggleAffiliate() {
    setActionPending(true);
    const res = await fetch(`/api/dashboard/admin/restaurants/${r.restaurant_id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_affiliate: !r.is_affiliate }),
    });
    if (res.ok) onUpdated({ is_affiliate: !r.is_affiliate });
    setActionPending(false);
  }

  async function setTier(tier: string) {
    setActionPending(true);
    const res = await fetch(`/api/dashboard/admin/restaurants/${r.restaurant_id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier }),
    });
    if (res.ok) onUpdated({ tier });
    setActionPending(false);
  }

  async function confirmDelete() {
    if (!secondaryPw) { setDeleteError("2차 비밀번호를 입력해주세요."); return; }
    setActionPending(true);
    setDeleteError("");
    const res = await fetch(`/api/dashboard/admin/restaurants/${r.restaurant_id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secondary_password: secondaryPw }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { onDeleted(r.restaurant_id); onClose(); }
    else setDeleteError(data.detail ?? "삭제에 실패했습니다.");
    setActionPending(false);
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <div className="fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>
        <div className="px-5 pb-8 pt-2">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-navy">{r.name}</h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs text-gray-400">ID {r.restaurant_id}</span>
                {r.tier ? (
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TIER_STYLE[r.tier] ?? "bg-gray-100 text-gray-500"}`}>
                    {r.tier}
                  </span>
                ) : (
                  <span className="text-xs text-gray-300">미등록</span>
                )}
                {r.is_affiliate === false && (
                  <span className="text-xs font-semibold text-red-400 bg-red-50 px-2 py-0.5 rounded-full">비활성</span>
                )}
              </div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 mt-1">✕</button>
          </div>

          <div className="bg-gray-50 rounded-xl p-4 mb-4">
            <p className="text-xs font-semibold text-gray-500 mb-3">식당 사진</p>
            {photoUrls == null ? (
              <div className="flex justify-center py-2">
                <Spinner size={16} />
              </div>
            ) : (
              <ImageUploader
                restaurantId={r.restaurant_id}
                initialUrls={photoUrls}
                onSave={async (urls) => {
                  const res = await fetch(`/api/dashboard/restaurant?rid=${r.restaurant_id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ s3_image_urls: urls, restaurant_id: r.restaurant_id }),
                  });
                  if (!res.ok) throw new Error("저장 실패");
                  setPhotoUrls(urls);
                }}
              />
            )}
            <p className="text-[10px] text-gray-400 mt-2">1번 사진이 배너 소재로 쓰입니다. 끌어다 놓거나 ‹ › 로 순서를 바꾸세요.</p>
          </div>

          <div className="bg-gray-50 rounded-xl p-4 mb-4">
            <p className="text-xs font-semibold text-gray-500 mb-3">이번 달 통계</p>
            {statsLoading ? (
              <div className="flex justify-center py-2">
                <Spinner size={16} />
              </div>
            ) : stats ? (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "재방문 단골", value: stats.revisit_this_month, unit: "명" },
                  { label: "누적 단골", value: stats.loyal_total, unit: "명" },
                  { label: "쿠폰 사용", value: stats.coupon_redeemed_this_month, unit: "건" },
                  { label: "스탬프 적립", value: stats.stamp_earned_this_month, unit: "건" },
                ].map(({ label, value, unit }) => (
                  <div key={label} className="bg-white rounded-lg p-3">
                    <p className="text-[10px] text-gray-400">{label}</p>
                    <p className="text-xl font-bold text-navy mt-0.5">
                      {value}<span className="text-xs font-normal text-gray-400 ml-0.5">{unit}</span>
                    </p>
                  </div>
                ))}
                {campaignCount !== null && (
                  <div className="bg-white rounded-lg p-3 col-span-2">
                    <p className="text-[10px] text-gray-400">캠페인 신청 이력</p>
                    <p className="text-xl font-bold text-navy mt-0.5">
                      {campaignCount}<span className="text-xs font-normal text-gray-400 ml-0.5">건</span>
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-gray-400 text-center py-1">통계를 불러오지 못했습니다.</p>
            )}
          </div>

          {/* ── 혜택 한눈에 보기 ── */}
          <div className="bg-gray-50 rounded-xl p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-500">혜택 한눈에 보기</p>
              <a
                href={`/dashboard/owner/coupons?rid=${r.restaurant_id}`}
                className="text-[10px] text-periwinkle hover:underline shrink-0"
              >
                관리하기 →
              </a>
            </div>
            <BenefitGlance rid={String(r.restaurant_id)} />
          </div>

          {/* ── 홍보물 파일 관리 ── */}
          <div className="bg-gray-50 rounded-xl p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-500">홍보물 파일</p>
              {!promoLoading && (
                <div className="flex items-center gap-2">
                  {(posterUrl || qrUrl) && (
                    <span className="text-[10px] text-green-600 bg-green-50 px-2 py-0.5 rounded-full">설정됨</span>
                  )}
                  {promoSaved && (
                    <span className="text-[10px] text-periwinkle">저장됨 ✓</span>
                  )}
                </div>
              )}
            </div>
            {promoLoading ? (
              <div className="flex justify-center py-2">
                <Spinner size={16} />
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div>
                  <label className="text-[10px] text-gray-400 mb-1 block">포스터 URL</label>
                  <input
                    type="url"
                    value={posterUrl}
                    onChange={(e) => { setPosterUrl(e.target.value); setPromoSaved(false); }}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle transition-colors"
                  />
                  {posterUrl && (
                    <a href={posterUrl} target="_blank" rel="noopener noreferrer"
                       className="text-[10px] text-periwinkle mt-0.5 inline-block hover:underline">
                      미리보기 →
                    </a>
                  )}
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 mb-1 block">QR 스티커 URL</label>
                  <input
                    type="url"
                    value={qrUrl}
                    onChange={(e) => { setQrUrl(e.target.value); setPromoSaved(false); }}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle transition-colors"
                  />
                  {qrUrl && (
                    <a href={qrUrl} target="_blank" rel="noopener noreferrer"
                       className="text-[10px] text-periwinkle mt-0.5 inline-block hover:underline">
                      미리보기 →
                    </a>
                  )}
                </div>
                <button
                  onClick={savePromoFiles}
                  disabled={promoSaving}
                  className="mt-1 w-full py-2 rounded-lg bg-periwinkle text-white text-xs font-bold hover:bg-navy transition-colors disabled:opacity-60"
                >
                  {promoSaving ? "저장 중..." : "홍보물 URL 저장"}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <a
                href={`/dashboard/owner?rid=${r.restaurant_id}`}
                className="flex-1 py-2.5 rounded-xl bg-periwinkle text-white text-sm font-bold text-center hover:bg-navy transition-colors"
              >
                사장님 모드
              </a>
              <a
                href={`/dashboard/admin/restaurants/${r.restaurant_id}`}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-sm font-bold text-center hover:bg-gray-200 transition-colors"
              >
                자세히 보기 →
              </a>
            </div>
            <div className="rounded-lg bg-gray-50 p-2">
              <p className="text-[10px] text-gray-400 mb-1.5">
                플랜 (식당 관리에서 직접 지정 — 점주 가입 여부와 무관, 슬랙 메시징 세팅의 "유료 식당" 판정 기준)
              </p>
              <div className="flex gap-1.5">
                {(["FREE", "BOOST", "CONTENT"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTier(t)}
                    disabled={actionPending}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                      r.tier === t ? TIER_STYLE[t] : "bg-white text-gray-400 border border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={toggleAffiliate}
              disabled={actionPending}
              className={`w-full py-2 rounded-lg text-xs font-semibold transition-colors ${
                r.is_affiliate === false
                  ? "bg-green-50 text-green-600 hover:bg-green-100"
                  : "bg-gray-50 text-gray-400 hover:bg-gray-100"
              }`}
            >
              {actionPending ? "처리 중..." : r.is_affiliate === false ? "활성화" : "비활성화"}
            </button>
            {deleteStep === null && (
              <button
                onClick={() => setDeleteStep("confirm1")}
                className="text-xs text-gray-300 hover:text-red-400 transition-colors py-1 text-center"
              >
                식당 삭제
              </button>
            )}
            {deleteStep === "confirm1" && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-600 mb-1">정말 삭제하시겠습니까?</p>
                <p className="text-xs text-red-400 mb-3">
                  <strong>{r.name}</strong> 식당이 영구 삭제됩니다. 이 작업은 되돌릴 수 없습니다.
                </p>
                <div className="flex gap-2">
                  <button onClick={() => setDeleteStep(null)} className="flex-1 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 bg-white">취소</button>
                  <button onClick={() => { setDeleteStep("confirm2"); setDeleteError(""); }} className="flex-1 py-2 rounded-lg bg-red-500 text-white text-sm font-bold">계속</button>
                </div>
              </div>
            )}
            {deleteStep === "confirm2" && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-600 mb-3">2차 비밀번호를 입력하세요</p>
                <input
                  type="password"
                  value={secondaryPw}
                  onChange={(e) => setSecondaryPw(e.target.value)}
                  placeholder="2차 비밀번호"
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-red-200 rounded-lg mb-2 focus:outline-none focus:border-red-400 bg-white"
                />
                {deleteError && <p className="text-xs text-red-500 mb-2">{deleteError}</p>}
                <div className="flex gap-2">
                  <button onClick={() => { setDeleteStep(null); setSecondaryPw(""); setDeleteError(""); }} className="flex-1 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 bg-white">취소</button>
                  <button onClick={confirmDelete} disabled={actionPending} className="flex-1 py-2 rounded-lg bg-red-500 text-white text-sm font-bold disabled:opacity-60">
                    {actionPending ? "삭제 중..." : "삭제 확인"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════
   탭: 알림 관리
═══════════════════════════════════════════════════ */
const TEST_KAKAO_ID = 4424485763;

// 백엔드 accounts.User.CAMPUS_CHOICES 와 같은 값. 빈 문자열 = 대학가 제한 없음(전체).
const PUSH_CAMPUSES = ["경북대", "영남대", "계명대"] as const;

interface PushNotification {
  id: number;
  title: string;
  body: string;
  content: string;
  deep_link: string | null;
  scheduled_time: string;
  sent: boolean;
  sent_at: string | null;
  target_kakao_ids: number[] | null;
  target_campus?: string | null;
  test_only: boolean;
  send_success?: number;
  send_failure?: number;
  sending?: boolean;
  created_at: string;
}

function fmtKST(iso: string) {
  return new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// KST 기준 현재 시각을 datetime-local input 기본값으로 변환
function nowKSTInput() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 16);
}

/* ═══════════════════════════════════════════════════
   식당 알림 캘린더 패널 (관리자)
═══════════════════════════════════════════════════ */
interface RestaurantSchedule {
  id: number;
  restaurant_id: number;
  restaurant_name: string;
  date: string;
  slot: "noon" | "evening";
  content: string;
  scheduled_datetime: string;
  sent: boolean;
  sent_at: string | null;
}

const R_SLOT_LABEL: Record<string, string> = { noon: "정오 12:00", evening: "저녁 18:00" };

const R_SLOT_DOT:   Record<string, string> = { noon: "bg-amber-400", evening: "bg-indigo-400" };
const R_SLOT_BG:    Record<string, string> = { noon: "bg-amber-50 text-amber-700", evening: "bg-indigo-50 text-indigo-700" };
const DAY_KO2 = ["일", "월", "화", "수", "목", "금", "토"];

function RestaurantCalendarPanel() {
  const today = new Date();
  const [year, setYear]       = useState(today.getFullYear());
  const [month, setMonth]     = useState(today.getMonth() + 1);
  const [schedules, setSchedules] = useState<RestaurantSchedule[]>([]);
  const [loading, setLoading] = useState(true);

  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard/admin/restaurant-notifications?year=${year}&month=${month}`);
      if (res.ok) setSchedules(await res.json().catch(() => ({})));
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { load(); }, [load]);

  function prevMonth() { if (month === 1) { setYear(y => y - 1); setMonth(12); } else setMonth(m => m - 1); }
  function nextMonth() { if (month === 12) { setYear(y => y + 1); setMonth(1); } else setMonth(m => m + 1); }

  async function deleteSchedule(id: number) {
    if (!confirm("이 식당 알림 예약을 삭제할까요?")) return;
    const res = await fetch(`/api/dashboard/admin/restaurant-notifications/${id}`, { method: "DELETE" });
    if (res.ok || res.status === 204) {
      setSchedules(prev => prev.filter(s => s.id !== id));
    } else {
      const d = await res.json().catch(() => ({}));
      alert(d?.detail ?? "삭제 실패");
    }
  }

  // 월 그리드 계산
  const firstDay     = new Date(year, month - 1, 1).getDay();
  const daysInMonth  = new Date(year, month, 0).getDate();
  const totalCells   = Math.ceil((firstDay + daysInMonth) / 7) * 7;
  const dateStr = (d: number) =>
    `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const getSched = (d: number, slot: "noon" | "evening") =>
    schedules.find(s => s.date === dateStr(d) && s.slot === slot);

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white rounded-2xl shadow-sm p-4">
        {/* 월 네비 */}
        <div className="flex items-center justify-between mb-3">
          <button onClick={prevMonth} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">‹</button>
          <span className="text-sm font-bold text-gray-700">{year}년 {month}월</span>
          <button onClick={nextMonth} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">›</button>
        </div>
        {/* 범례 */}
        <div className="flex gap-4 mb-3">
          {(["noon", "evening"] as const).map(slot => (
            <div key={slot} className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${R_SLOT_DOT[slot]}`} />
              <span className="text-xs text-gray-500">{R_SLOT_LABEL[slot]}</span>
            </div>
          ))}
        </div>
        {loading ? (
          <div className="flex justify-center py-6">
            <Spinner size={16} />
          </div>
        ) : (
          <>
            {/* 요일 헤더 */}
            <div className="grid grid-cols-7 mb-1">
              {DAY_KO2.map(d => (
                <div key={d} className="text-[10px] text-center text-gray-400 font-medium py-1">{d}</div>
              ))}
            </div>
            {/* 날짜 그리드 */}
            <div className="grid grid-cols-7 gap-0.5">
              {Array.from({ length: totalCells }, (_, i) => {
                const day = i - firstDay + 1;
                if (day < 1 || day > daysInMonth) return <div key={i} className="min-h-[60px]" />;
                const ds     = dateStr(day);
                const isToday = ds === todayStr;
                const isPast  = ds < todayStr;
                const noon = getSched(day, "noon");
                const eve  = getSched(day, "evening");
                return (
                  <div key={i} className={`border border-gray-100 rounded-lg p-1 min-h-[60px] ${isPast ? "bg-gray-50" : "bg-white"}`}>
                    <div className={`text-[10px] font-semibold mb-1 ${isToday ? "text-periwinkle" : isPast ? "text-gray-300" : "text-gray-600"}`}>
                      {day}
                    </div>
                    {/* 정오 */}
                    {noon ? (
                      <div className={`text-[8px] rounded px-1 py-0.5 mb-0.5 flex items-center gap-0.5 ${noon.sent ? "bg-gray-100 text-gray-400" : "bg-amber-50 text-amber-700"}`}>
                        <span className="truncate flex-1">{noon.restaurant_name}</span>
                        {!noon.sent && <button onClick={() => deleteSchedule(noon.id)} className="shrink-0 text-red-400 hover:text-red-600">×</button>}
                      </div>
                    ) : <div className="h-4 mb-0.5" />}
                    {/* 저녁 */}
                    {eve ? (
                      <div className={`text-[8px] rounded px-1 py-0.5 flex items-center gap-0.5 ${eve.sent ? "bg-gray-100 text-gray-400" : "bg-indigo-50 text-indigo-700"}`}>
                        <span className="truncate flex-1">{eve.restaurant_name}</span>
                        {!eve.sent && <button onClick={() => deleteSchedule(eve.id)} className="shrink-0 text-red-400 hover:text-red-600">×</button>}
                      </div>
                    ) : <div className="h-4" />}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 예약 리스트 */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700">{month}월 식당 알림 예약 ({schedules.length}건)</h3>
          <button onClick={() => load()} className="text-[10px] text-gray-400 hover:text-periwinkle">새로고침</button>
        </div>
        {schedules.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-6">예약된 식당 알림이 없습니다</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {[...schedules]
              .sort((a, b) => new Date(a.scheduled_datetime).getTime() - new Date(b.scheduled_datetime).getTime())
              .map(s => (
                <div key={s.id} className="px-4 py-3 flex items-start gap-3">
                  <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${s.sent ? "bg-gray-300" : R_SLOT_DOT[s.slot]}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-400 mb-0.5">{s.date} · {R_SLOT_LABEL[s.slot]}</p>
                    <p className="text-sm font-semibold text-gray-800">{s.restaurant_name}</p>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{s.content}</p>
                  </div>
                  <div className="shrink-0">
                    {s.sent ? (
                      <span className="text-[10px] bg-green-100 text-green-600 px-2 py-0.5 rounded-full">발송됨</span>
                    ) : (
                      <div className="flex flex-col items-end gap-1">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full ${R_SLOT_BG[s.slot]}`}>예약</span>
                        <button onClick={() => deleteSchedule(s.id)} className="text-[10px] text-red-400 hover:text-red-600">삭제</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   탭: 푸시알림
═══════════════════════════════════════════════════ */
function MarketingTab() {
  const [notifications, setNotifications] = useState<PushNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  // 푸시 알림 2차 비번 잠금
  const [pushUnlocked, setPushUnlocked] = useState(false);
  const [pushSecPw, setPushSecPw] = useState("");
  const [pushVerifying, setPushVerifying] = useState(false);
  const [pushVerifyErr, setPushVerifyErr] = useState("");

  // 폼 상태
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [deepLink, setDeepLink] = useState("");
  const [scheduledTime, setScheduledTime] = useState(nowKSTInput);
  const [testOnly, setTestOnly] = useState(true);
  const [campus, setCampus] = useState("");
  const [campusCounts, setCampusCounts] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState("");

  // 즉시발송 상태
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [sendResult, setSendResult] = useState<{ id: number; msg: string } | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setErr("");
    try {
      const res = await fetch("/api/dashboard/admin/notifications");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.detail ?? "불러오기 실패");
      setNotifications(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "불러오기 실패");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // 푸시 알림은 잠금 해제 후에만 로드
  useEffect(() => { if (pushUnlocked) load(); }, [pushUnlocked, load]);

  useEffect(() => {
    if (!pushUnlocked) return;
    fetch("/api/dashboard/admin/notifications/campus-audience")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: { campus: string; count: number }[]) => {
        if (!Array.isArray(rows)) return;
        setCampusCounts(Object.fromEntries(rows.map((r) => [r.campus, r.count])));
      })
      .catch(() => {});
  }, [pushUnlocked]);

  const anySending = notifications.some((n) => n.sending);
  useEffect(() => {
    if (!anySending) return;
    const timer = setInterval(() => { load(true); }, 5000);
    return () => clearInterval(timer);
  }, [anySending, load]);

  async function verifyPush() {
    if (!pushSecPw) { setPushVerifyErr("2차 비밀번호를 입력해주세요."); return; }
    setPushVerifying(true); setPushVerifyErr("");
    const res = await fetch("/api/dashboard/admin/verify-secondary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pushSecPw }),
    });
    const data = await res.json().catch(() => ({}));
    setPushVerifying(false);
    if (data.valid) {
      setPushUnlocked(true);
      setPushSecPw("");
    } else if (data.not_set) {
      setPushVerifyErr("2차 비밀번호가 설정되지 않았습니다. 서버 환경변수 ADMIN_SECONDARY_PASSWORD를 설정해주세요.");
    } else {
      setPushVerifyErr(data.detail ?? "인증 실패");
    }
  }

  async function create() {
    if (!title.trim()) { setFormErr("제목을 입력하세요."); return; }
    setSubmitting(true);
    setFormErr("");
    try {
      /**
       * 0925: **9시간이 두 번 빠지고 있었다.**
       *
       * `new Date("2026-09-25T14:00:00")` 은 시간대 표기가 없으면 **브라우저 현지 시각**으로
       * 읽는다. 우리 브라우저는 KST 라 이미 14:00 KST(=05:00 UTC)가 된 뒤, 여기서 또 9시간을
       * 뺐다. 결국 저장된 값은 전날 20:00 UTC — 푸시가 **의도한 시각보다 9시간 일찍**,
       * 새벽 5시에 손님 폰으로 나갔다. 저장하고 목록을 보면 14:00 이 05:00 으로 바뀌어 있었다.
       *
       * 입력칸 값은 **한국 시간 벽시계**다. 그러니 그 숫자를 그대로 한국 시간으로 읽어서
       * UTC 로 옮긴다 — 브라우저가 어느 시간대에 있든 같은 결과가 나온다.
       * (ContentTab 의 `kstInputToApi` 가 원래 이 방식이다.)
       */
      const [datePart, timePart = "00:00"] = scheduledTime.split("T");
      const [yy, mo, dd] = datePart.split("-").map(Number);
      const [hh, mi] = timePart.split(":").map(Number);
      const utcIso = new Date(Date.UTC(yy, mo - 1, dd, hh, mi) - 9 * 60 * 60 * 1000).toISOString();
      const res = await fetch("/api/dashboard/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          deep_link: deepLink.trim() || null,
          scheduled_time: utcIso,
          test_only: testOnly,
          campus: campus || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.detail ?? "생성 실패");
      setNotifications((prev) => [data, ...prev]);
      setTitle("");
      setBody("");
      setDeepLink("");
      setScheduledTime(nowKSTInput());
    } catch (e: unknown) {
      setFormErr(e instanceof Error ? e.message : "생성 실패");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("이 알림 예약을 삭제할까요?")) return;
    const res = await fetch(`/api/dashboard/admin/notifications/${id}`, { method: "DELETE" });
    if (res.ok || res.status === 204) {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } else {
      const d = await res.json().catch(() => ({}));
      alert(d?.detail ?? "삭제 실패");
    }
  }

  async function sendNow(id: number) {
    setSendingId(id);
    setSendResult(null);
    try {
      const res = await fetch(`/api/dashboard/admin/notifications/${id}/send-now`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.detail ?? "발송 실패");
      const updated = data.notification;
      setNotifications((prev) =>
        prev.map((n) => (n.id === id && updated ? { ...n, ...updated } : n))
      );
      setSendResult({
        id,
        msg: updated?.sent
          ? `발송 완료 — 성공 ${data.success ?? 0}건 / 실패 ${data.failure ?? 0}건`
          : "발송을 시작했습니다. 순서대로 전달됩니다.",
      });
    } catch (e: unknown) {
      setSendResult({ id, msg: `오류: ${e instanceof Error ? e.message : "발송 실패"}` });
    } finally {
      setSendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!pushUnlocked ? (
        <div className="bg-white rounded-2xl shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="text-base">🔒</span>
            <p className="text-sm font-semibold text-gray-700">푸시알림</p>
          </div>
          <p className="text-xs text-gray-500">접근하려면 2차 비밀번호를 입력하세요.</p>
          {pushVerifyErr && <p className="text-xs text-red-500">{pushVerifyErr}</p>}
          <div className="flex gap-2">
            <input
              type="password"
              value={pushSecPw}
              onChange={(e) => setPushSecPw(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") verifyPush(); }}
              placeholder="2차 비밀번호"
              className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle"
            />
            <button
              onClick={verifyPush}
              disabled={pushVerifying}
              className="px-4 py-2 bg-periwinkle text-white text-xs font-semibold rounded-lg hover:bg-navy transition-colors disabled:opacity-60"
            >
              {pushVerifying ? "확인 중..." : "인증"}
            </button>
          </div>
        </div>
      ) : (
      <div className="flex flex-col gap-5">
      {/* 알림 작성 폼 */}
      <div className="bg-white rounded-2xl shadow-sm p-4 flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-700">알림 예약</h2>

        {/* 테스트 모드 배너 */}
        <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
          testOnly ? "bg-amber-50 text-amber-700 border border-amber-200" : "bg-red-50 text-red-600 border border-red-200"
        }`}>
          <span>
            {testOnly
              ? `🧪 테스트 모드 — 카카오 ID ${TEST_KAKAO_ID}에게만 발송됩니다${campus ? ` (대학가 ${campus}는 저장만 되고, 테스트 발송은 대학가와 무관하게 갑니다)` : ""}`
              : campus
                ? `⚠️ ${campus} 발송 모드 — 대학가를 ${campus}로 등록한 회원에게만 발송됩니다`
                : "⚠️ 전체 발송 모드 — 앱 전체 사용자에게 발송됩니다"}
          </span>
          <button
            onClick={() => setTestOnly((v) => !v)}
            className={`ml-auto shrink-0 relative w-9 h-5 rounded-full transition-colors ${testOnly ? "bg-amber-400" : "bg-red-500"}`}
          >
            <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${testOnly ? "translate-x-0.5" : "translate-x-4"}`} />
          </button>
        </div>

        <div>
          <label className="text-xs text-gray-400 mb-1 block">발송 대상 대학가</label>
          <div className="flex flex-wrap gap-1.5">
            {["", ...PUSH_CAMPUSES].map((c) => (
              <button
                key={c || "all"}
                type="button"
                onClick={() => setCampus(c)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  campus === c
                    ? "bg-navy text-white border-navy"
                    : "bg-white text-gray-500 border-gray-200 hover:border-periwinkle"
                }`}
              >
                {c || "전체"}
                {c && campusCounts[c] !== undefined && (
                  <span className={campus === c ? "text-white/70" : "text-gray-400"}> · {campusCounts[c].toLocaleString()}명</span>
                )}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            대학가를 고르면 앱에서 그 대학가로 등록한 회원(과 연결된 기기)에게만 갑니다. 대학가를 등록하지 않은 회원·비로그인 게스트는 받지 않습니다. 숫자는 푸시를 받을 수 있는 회원 수입니다.
          </p>
        </div>

        <div>
          <label className="text-xs text-gray-400 mb-1 block">제목 *</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="알림 제목"
            className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-periwinkle/40"
          />
        </div>

        <div>
          <label className="text-xs text-gray-400 mb-1 block">내용</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="알림 본문 내용 (선택)"
            rows={3}
            className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-periwinkle/40 resize-none"
          />
        </div>

        <div>
          <label className="text-xs text-gray-400 mb-1 block">딥링크 (선택)</label>
          <input
            value={deepLink}
            onChange={(e) => setDeepLink(e.target.value)}
            placeholder="예: wouldulike://restaurant/123 — 비워두면 앱 기본 화면으로 접속됩니다"
            className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-periwinkle/40"
          />
          <p className="text-[10px] text-gray-400 mt-1">알림을 탭했을 때 이동할 화면입니다. 설정하지 않으면 앱만 실행됩니다.</p>
        </div>

        <div>
          <label className="text-xs text-gray-400 mb-1 block">발송 예약 시간 (KST)</label>
          <input
            type="datetime-local"
            value={scheduledTime}
            onChange={(e) => setScheduledTime(e.target.value)}
            className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-periwinkle/40"
          />
          <p className="text-[10px] text-gray-400 mt-1">Cloud Scheduler가 매 5분 주기로 예약된 알림을 자동 발송합니다.</p>
        </div>

        {formErr && <p className="text-xs text-red-500">{formErr}</p>}

        <button
          onClick={create}
          disabled={submitting}
          className="w-full py-2.5 bg-navy text-white text-sm font-semibold rounded-xl hover:bg-navy/90 disabled:opacity-60 transition-colors"
        >
          {submitting ? "예약 중..." : "알림 예약"}
        </button>
      </div>

      {/* 예약 목록 */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700">예약 / 발송 내역</h2>
          <button onClick={() => load()} className="text-[10px] text-gray-400 hover:text-periwinkle">새로고침</button>
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner size={16} />
          </div>
        ) : err ? (
          <p className="text-xs text-red-500 px-4 py-4">{err}</p>
        ) : notifications.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-8">예약된 알림이 없습니다.</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {notifications.map((n) => (
              <div key={n.id} className={`px-4 py-3 ${n.sent ? "opacity-60" : ""}`}>
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      {n.sent ? (
                        <span className="text-[10px] bg-green-100 text-green-600 px-2 py-0.5 rounded-full">발송됨</span>
                      ) : n.sending ? (
                        <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">발송 중</span>
                      ) : (
                        <span className="text-[10px] bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full">예약</span>
                      )}
                      {n.test_only ? (
                        <span className="text-[10px] bg-amber-100 text-amber-600 px-2 py-0.5 rounded-full">테스트</span>
                      ) : n.target_campus ? (
                        <span className="text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full">{n.target_campus} 발송</span>
                      ) : (
                        <span className="text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full">전체발송</span>
                      )}
                      {n.test_only && n.target_campus && (
                        <span className="text-[10px] bg-periwinkle/10 text-periwinkle px-2 py-0.5 rounded-full">{n.target_campus}</span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-gray-800 truncate">{n.title}</p>
                    {n.body && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.body}</p>}
                    {n.deep_link && (
                      <p className="text-[10px] text-periwinkle mt-0.5 truncate">🔗 {n.deep_link}</p>
                    )}
                    <p className="text-[10px] text-gray-400 mt-1">
                      예약: {fmtKST(n.scheduled_time)}
                      {n.sent_at && ` · 발송: ${fmtKST(n.sent_at)}`}
                      {(n.sending || n.sent) && ((n.send_success ?? 0) > 0 || (n.send_failure ?? 0) > 0) &&
                        ` · 성공 ${n.send_success ?? 0} / 실패 ${n.send_failure ?? 0}`}
                    </p>
                    {/* 발송 결과 인라인 표시 */}
                    {sendResult?.id === n.id && (
                      <p className={`text-[10px] mt-1 ${sendResult.msg.startsWith("오류") ? "text-red-500" : "text-green-600"}`}>
                        {sendResult.msg}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    {!n.sent && (
                      <button
                        onClick={() => sendNow(n.id)}
                        disabled={sendingId === n.id}
                        className="text-[10px] px-2 py-1.5 bg-periwinkle text-white rounded-lg hover:bg-periwinkle/90 disabled:opacity-60 transition-colors font-semibold"
                      >
                        {sendingId === n.id ? "시작 중..." : n.sending ? "이어서 발송" : "지금 발송"}
                      </button>
                    )}
                    {!n.sent && (
                      <button
                        onClick={() => remove(n.id)}
                        className="text-[10px] px-2 py-1 rounded-lg border border-gray-100 text-gray-300 hover:border-red-200 hover:text-red-400 transition-colors"
                      >
                        삭제
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   탭: 비밀번호 / 관리자 설정
═══════════════════════════════════════════════════ */
function SettingsTab() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: "", next: "", next2: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submitMainPw() {
    if (form.next !== form.next2) { setMsg({ ok: false, text: "새 비밀번호가 일치하지 않습니다." }); return; }
    if (form.next.length < 4) { setMsg({ ok: false, text: "4자 이상 입력해주세요." }); return; }
    setSaving(true); setMsg(null);
    const res = await fetch("/api/dashboard/admin/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "main", current_password: form.current, new_password: form.next }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setMsg({ ok: true, text: "변경되었습니다." });
      setForm({ current: "", next: "", next2: "" });
      setOpen(false);
    } else {
      setMsg({ ok: false, text: data.detail ?? "변경에 실패했습니다." });
    }
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 로그인 비밀번호 변경 */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50">
          <h2 className="text-sm font-semibold text-gray-700">로그인 비밀번호</h2>
          <p className="text-xs text-gray-400 mt-0.5">슈퍼어드민 계정의 로그인 비밀번호를 변경합니다</p>
        </div>
        <div className="p-4 flex flex-col gap-2">
          {msg && (
            <p className={`text-xs px-3 py-2 rounded-lg ${msg.ok ? "bg-green-50 text-green-600" : "bg-red-50 text-red-500"}`}>
              {msg.text}
            </p>
          )}
          <button
            onClick={() => { setOpen((v) => !v); setMsg(null); }}
            className="text-left text-sm font-medium text-gray-700 py-1 flex items-center justify-between"
          >
            비밀번호 변경
            <span className="text-gray-400 text-xs">{open ? "▲" : "▶"}</span>
          </button>
          {open && (
            <div className="flex flex-col gap-2 pt-1">
              {(["현재 비밀번호", "새 비밀번호", "새 비밀번호 확인"] as const).map((label, i) => {
                const key = (["current", "next", "next2"] as const)[i];
                return (
                  <input
                    key={key}
                    type="password"
                    placeholder={label}
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle"
                  />
                );
              })}
              <button onClick={submitMainPw} disabled={saving} className="w-full py-2.5 rounded-xl bg-periwinkle text-white text-sm font-bold disabled:opacity-60">
                {saving ? "저장 중..." : "저장"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 계정 관리 (2차 인증 필요) */}
      <AdminAccountsSection />
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   대시보드 계정 관리 (슈퍼관리자 + 2차 인증)

   로그인은 카카오(신원) + 공용 관리자 비번(관문) 2단계라
   여기서 계정별 비밀번호를 다루지 않는다. 카카오 ID 가 곧 열쇠다.
═══════════════════════════════════════════════════ */
interface AdminAccountItem {
  username: string;
  kakao_id: number | null;
  display_name: string;
  /** 대외 직함 (PO·CEO). 권한(department)과 다른 축이다 — 상단 바에 이게 뜬다. */
  title: string;
  department: Department;
  department_label: string;
  satellite_role: SatelliteRole;
  weekly_quota: number;
  is_active: boolean;
  active_from: string | null;
  active_until: string | null;
  created_at: string;
}
interface DepartmentInfo {
  code: Department;
  label: string;
  used: number;
  max: number;
  permissions: Permissions;
}

const DEPT_CHIP: Record<Department, string> = {
  SUPERADMIN: "bg-navy text-white",
  ADMIN: "bg-periwinkle/15 text-periwinkle",
  MARKETING: "bg-gold/20 text-gold",
  SALES: "bg-emerald-100 text-emerald-700",
};
const DEPT_ORDER: Department[] = ["SUPERADMIN", "ADMIN", "MARKETING", "SALES"];
const PERM_FIELDS: { key: keyof Permissions; label: string }[] = [
  { key: "can_restaurants", label: "식당" },
  { key: "can_content", label: "배너" },
  { key: "can_marketing", label: "마케팅" },
  { key: "can_satellite", label: "세틀라이트" },
];

function AccountRow({
  account: a,
  departments,
  patchAccount,
  remove,
}: {
  account: AdminAccountItem;
  departments: DepartmentInfo[];
  patchAccount: (username: string, body: Record<string, unknown>) => Promise<boolean>;
  remove: (username: string) => Promise<void>;
}) {
  const [name, setName] = useState(a.display_name);
  const [title, setTitle] = useState(a.title ?? "");
  const [kakao, setKakao] = useState(a.kakao_id != null ? String(a.kakao_id) : "");

  useEffect(() => {
    setName(a.display_name);
    setTitle(a.title ?? "");
    setKakao(a.kakao_id != null ? String(a.kakao_id) : "");
  }, [a.display_name, a.title, a.kakao_id]);

  async function saveName() {
    const next = name.trim();
    if (next === (a.display_name || "")) return;
    await patchAccount(a.username, { display_name: next });
  }

  async function saveTitle() {
    const next = title.trim();
    if (next === (a.title ?? "")) return;
    await patchAccount(a.username, { title: next });
  }

  async function saveKakao() {
    const next = kakao.trim() || null;
    const prev = a.kakao_id != null ? String(a.kakao_id) : null;
    if (next === prev) return;
    await patchAccount(a.username, { kakao_id: next });
  }

  return (
    <div className="px-4 py-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          placeholder="팀원명"
          className="text-sm font-semibold text-gray-800 border border-gray-200 rounded-lg px-2 py-1 w-[140px] focus:outline-none focus:border-periwinkle"
        />
        {/* 직함 — 상단 바의 관리자 자리에 이 값이 뜬다. 비우면 직무 이름으로 돌아간다. */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          placeholder="직함 (예: PO·CEO)"
          title="상단 바에 표시되는 대외 직함입니다"
          className="text-[12px] text-gray-700 border border-gray-200 rounded-lg px-2 py-1 w-[120px] focus:outline-none focus:border-periwinkle"
        />
        <span className="text-[11px] text-gray-400">{a.username}</span>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${DEPT_CHIP[a.department]}`}>
          {a.department_label}
        </span>
        {a.satellite_role === "LEAD" && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-periwinkle/10 text-periwinkle">
            세틀 리드
          </span>
        )}
        {a.kakao_id == null && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-red-50 text-red-500">
            카카오 ID 없음
          </span>
        )}
        <span className={`ml-auto text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
          a.is_active ? "bg-green-50 text-green-600" : "bg-gray-100 text-gray-400"
        }`}>
          {a.is_active ? "활성" : "비활성"}
        </span>
      </div>

      <label className="flex items-center gap-1.5 w-full">
        <span className="text-[10px] text-gray-400 shrink-0">카카오 ID</span>
        <input
          type="text"
          inputMode="numeric"
          value={kakao}
          onChange={(e) => setKakao(e.target.value.replace(/[^0-9]/g, ""))}
          onBlur={saveKakao}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          placeholder="미등록 · 비우면 로그인 차단"
          className="flex-1 min-w-0 text-[11px] font-mono text-gray-600 border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:border-periwinkle"
        />
      </label>

      <div className="flex items-center gap-1.5 flex-wrap">
        <select
          value={a.department}
          onChange={(e) => patchAccount(a.username, { department: e.target.value })}
          className="text-[10px] text-gray-600 border border-gray-200 rounded-lg px-1.5 py-1 focus:outline-none focus:border-periwinkle"
        >
          {DEPT_ORDER.map((d) => (
            <option key={d} value={d}>
              {departments.find((x) => x.code === d)?.label ?? d}
            </option>
          ))}
        </select>
        <select
          value={a.satellite_role}
          onChange={(e) => patchAccount(a.username, { satellite_role: e.target.value })}
          className="text-[10px] text-gray-600 border border-gray-200 rounded-lg px-1.5 py-1 focus:outline-none focus:border-periwinkle"
        >
          <option value="MEMBER">세틀 멤버</option>
          <option value="LEAD">세틀 리드</option>
        </select>
        <label className="flex items-center gap-1 text-[10px] text-gray-400">
          주
          <input
            type="number" min={0} max={20}
            defaultValue={a.weekly_quota}
            onBlur={(e) => {
              const v = Number(e.target.value);
              if (v !== a.weekly_quota) patchAccount(a.username, { weekly_quota: v });
            }}
            className="w-10 text-[10px] text-gray-600 border border-gray-200 rounded-lg px-1 py-1 text-center focus:outline-none focus:border-periwinkle"
          />
          건
        </label>

        <button
          onClick={() => patchAccount(a.username, { is_active: !a.is_active })}
          disabled={!a.is_active && a.kakao_id == null}
          title={!a.is_active && a.kakao_id == null ? "카카오 ID를 먼저 등록하세요" : ""}
          className={`ml-auto text-[10px] px-2 py-1 rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            a.is_active
              ? "text-amber-500 border-amber-100 hover:border-amber-400"
              : "text-green-500 border-green-100 hover:border-green-400"
          }`}
        >
          {a.is_active ? "비활성화" : "활성화"}
        </button>
        {a.department !== "MARKETING" && a.department !== "SUPERADMIN" && (
          <button
            onClick={() => remove(a.username)}
            className="text-[10px] text-red-400 hover:text-red-600 px-2 py-1 rounded-lg border border-red-100 hover:border-red-300"
          >
            삭제
          </button>
        )}
      </div>
    </div>
  );
}

function AdminAccountsSection() {
  const [isSuperadmin, setIsSuperadmin] = useState<boolean | null>(null);
  // 2차 인증
  const [unlocked, setUnlocked] = useState(false);
  const [secPw, setSecPw] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyErr, setVerifyErr] = useState("");
  // 목록
  const [accounts, setAccounts] = useState<AdminAccountItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentInfo[]>([]);
  const [loading, setLoading] = useState(false);
  // 신규 계정
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newKakao, setNewKakao] = useState("");
  const [newDept, setNewDept] = useState<Department>("ADMIN");
  const [newSatRole, setNewSatRole] = useState<SatelliteRole>("MEMBER");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetchAdminMe<AdminMe>().then((d) => setIsSuperadmin(!!d?.is_superadmin));
  }, []);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/admin/accounts");
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        setAccounts(d.accounts ?? []);
        setDepartments(d.departments ?? []);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { if (unlocked) loadAccounts(); }, [unlocked, loadAccounts]);

  /**
   * 2차 비밀번호 확인.
   *
   * 예전엔 try 가 없어서 **서버가 JSON 이 아닌 걸 돌려주면 버튼이 영원히 '확인 중'** 에
   * 머물렀다 (민열님 0918: 한글 비밀번호가 백엔드에서 500 을 냈다). 무슨 일이 나든
   * 버튼은 풀리고 사람이 읽을 말이 남아야 한다 — 멈춘 화면은 아무것도 알려 주지 않는다.
   */
  async function verify2FA() {
    if (!secPw) { setVerifyErr("2차 비밀번호를 입력해주세요."); return; }
    setVerifying(true); setVerifyErr("");
    try {
      const res = await fetch("/api/dashboard/admin/verify-secondary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: secPw }),
      });
      const data = await res.json().catch(() => null);
      if (!data) { setVerifyErr(`서버가 답을 제대로 주지 못했습니다 (${res.status}). 잠시 뒤 다시 시도해 주세요.`); return; }
      if (data.valid) { setUnlocked(true); setSecPw(""); }
      else if (data.not_set) setVerifyErr("2차 비밀번호가 설정되지 않았습니다. 서버 환경변수 ADMIN_SECONDARY_PASSWORD를 설정해주세요.");
      else setVerifyErr(data.detail ?? "인증 실패");
    } catch {
      setVerifyErr("서버에 연결하지 못했습니다.");
    } finally {
      setVerifying(false);
    }
  }

  async function create() {
    if (!newId.trim()) { setErr("내부 ID를 입력해주세요."); return; }
    setCreating(true); setErr("");
    const res = await fetch("/api/dashboard/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: newId.trim(),
        display_name: newName.trim(),
        kakao_id: newKakao.trim() || null,
        department: newDept,
        satellite_role: newSatRole,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setCreating(false);
    if (res.ok) {
      setNewId(""); setNewName(""); setNewKakao("");
      await loadAccounts();
    } else setErr(data.detail ?? "생성 실패");
  }

  async function patchAccount(username: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/dashboard/admin/accounts/${username}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { alert(d.detail ?? "변경 실패"); return false; }
    await loadAccounts();
    return true;
  }

  async function remove(username: string) {
    if (!confirm(`"${username}" 계정을 삭제할까요?`)) return;
    const res = await fetch(`/api/dashboard/admin/accounts/${username}`, { method: "DELETE" });
    if (res.ok || res.status === 204) loadAccounts();
    else {
      const d = await res.json().catch(() => ({}));
      alert(d.detail ?? "삭제 실패");
    }
  }

  async function togglePerm(dept: Department, field: keyof Permissions, next: boolean) {
    const res = await fetch(`/api/dashboard/admin/department-permissions/${dept}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: next }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { alert(d.detail ?? "권한 변경 실패"); return; }
    setDepartments((prev) =>
      prev.map((x) => (x.code === dept ? { ...x, permissions: { ...x.permissions, [field]: next } } : x))
    );
  }

  if (isSuperadmin === null || !isSuperadmin) return null;

  const totalUsed = departments.reduce((s, q) => s + q.used, 0);
  const totalMax = departments.reduce((s, q) => s + q.max, 0);
  const isFull = (dept: Department) => {
    const q = departments.find((x) => x.code === dept);
    return q ? q.used >= q.max : false;
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden mt-4">
      {/* 헤더 */}
      <div className="px-4 py-3 border-b border-gray-50 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-gray-700">구성원 · 권한 관리</h2>
          <p className="text-xs text-gray-400 mt-0.5">슈퍼관리자 전용 · 카카오 ID로 로그인</p>
        </div>
        <span className={`text-xs flex items-center gap-1 ${unlocked ? "text-green-500" : "text-gray-400"}`}>
          {unlocked ? `🔓 ${totalUsed}/${totalMax}` : "🔒 잠김"}
        </span>
      </div>

      {/* 2차 인증 게이트 */}
      {!unlocked ? (
        <div className="p-4 flex flex-col gap-3">
          <p className="text-xs text-gray-500">구성원 명단과 직무별 권한을 관리하려면 2차 비밀번호를 입력하세요.</p>
          {verifyErr && <p className="text-xs text-red-500">{verifyErr}</p>}
          <div className="flex gap-2">
            <input
              type="password"
              value={secPw}
              onChange={(e) => setSecPw(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") verify2FA(); }}
              placeholder="2차 비밀번호"
              className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle"
            />
            <button onClick={verify2FA} disabled={verifying}
              className="px-4 py-2 bg-periwinkle text-white text-xs font-semibold rounded-lg hover:bg-navy transition-colors disabled:opacity-60">
              {verifying ? "확인 중..." : "인증"}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 직무별 권한 */}
          <div className="px-4 py-3 border-b border-gray-50">
            <p className="text-[11px] font-semibold text-gray-500 mb-2">직무별 접근 권한</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[10px] text-gray-400">
                    <th className="text-left font-semibold py-1 w-[84px]">직무</th>
                    {PERM_FIELDS.map((f) => (
                      <th key={f.key} className="font-semibold py-1">{f.label}</th>
                    ))}
                    <th className="font-semibold py-1 w-[48px]">인원</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.code} className="border-t border-gray-50">
                      <td className="py-1.5">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${DEPT_CHIP[d.code]}`}>
                          {d.label}
                        </span>
                      </td>
                      {PERM_FIELDS.map((f) => (
                        <td key={f.key} className="text-center py-1.5">
                          <input
                            type="checkbox"
                            checked={d.permissions[f.key]}
                            disabled={d.code === "SUPERADMIN"}
                            onChange={(e) => togglePerm(d.code, f.key, e.target.checked)}
                            className="w-3.5 h-3.5 accent-periwinkle cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        </td>
                      ))}
                      <td className={`text-center py-1.5 text-[11px] ${d.used >= d.max ? "text-amber-600 font-semibold" : "text-gray-400"}`}>
                        {d.used}/{d.max}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">
              관리자 설정(이 화면)은 항상 슈퍼관리자 전용입니다. 슈퍼관리자 직무의 권한은 끌 수 없습니다.
            </p>
          </div>

          {/* 계정 목록 */}
          {loading ? (
            <div className="flex justify-center py-5"><Spinner size={16} /></div>
          ) : accounts.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-5">등록된 구성원이 없습니다</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {accounts.map((a) => (
                <AccountRow
                  key={a.username}
                  account={a}
                  departments={departments}
                  patchAccount={patchAccount}
                  remove={remove}
                />
              ))}
            </div>
          )}

          {/* 새 계정 추가 */}
          <div className="p-4 border-t border-gray-50 flex flex-col gap-2">
            <p className="text-[11px] font-semibold text-gray-500">구성원 추가</p>
            {err && <p className="text-xs text-red-500">{err}</p>}
            <div className="flex gap-2">
              <input value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="내부 ID (영문)"
                className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle" />
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="이름"
                className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle" />
            </div>
            <input
              value={newKakao}
              onChange={(e) => setNewKakao(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="카카오 ID (비우면 비활성 placeholder 로 생성)"
              inputMode="numeric"
              className="w-full px-3 py-2 text-sm font-mono border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle"
            />
            <div className="flex gap-2">
              <select value={newDept} onChange={(e) => setNewDept(e.target.value as Department)}
                className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle">
                {DEPT_ORDER.map((d) => (
                  <option key={d} value={d} disabled={isFull(d)}>
                    {departments.find((x) => x.code === d)?.label ?? d}{isFull(d) ? " (정원 초과)" : ""}
                  </option>
                ))}
              </select>
              <select value={newSatRole} onChange={(e) => setNewSatRole(e.target.value as SatelliteRole)}
                className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle">
                <option value="MEMBER">세틀라이트 멤버</option>
                <option value="LEAD">세틀라이트 리드</option>
              </select>
            </div>
            <button onClick={create} disabled={creating || isFull(newDept)}
              className="w-full py-2 bg-periwinkle text-white text-xs font-semibold rounded-lg hover:bg-navy transition-colors disabled:opacity-60">
              {creating ? "추가 중..." : "구성원 추가"}
            </button>
            <p className="text-[10px] text-gray-400 leading-relaxed">
              비밀번호는 설정하지 않습니다. 카카오로 로그인한 뒤 팀 공용 관리자 비번을 입력하는 방식이라,
              카카오 ID 가 등록돼 있고 계정이 활성이면 바로 접속됩니다.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   탭: 식당 관리
═══════════════════════════════════════════════════ */
function RestaurantsTab() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [glanceOpenId, setGlanceOpenId] = useState<number | null>(null);

  const fetchRestaurants = useCallback((query: string) => {
    setLoading(true);
    const url = query
      ? `/api/dashboard/restaurants?search=${encodeURIComponent(query)}`
      : "/api/dashboard/restaurants";
    fetch(url)
      .then((r) => r.json())
      .then((data) => setRestaurants(data.restaurants ?? []))
      .catch(() => setRestaurants([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchRestaurants(""); }, [fetchRestaurants]);
  useEffect(() => {
    const timer = setTimeout(() => fetchRestaurants(search), 300);
    return () => clearTimeout(timer);
  }, [search, fetchRestaurants]);

  const sorted = sortRestaurants(restaurants, sortKey, sortDir);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
  }

  function SortIcon({ k }: { k: SortKey }) {
    if (sortKey !== k) return <span className="text-gray-300 ml-0.5">↕</span>;
    return <span className="text-periwinkle ml-0.5">{sortDir === "asc" ? "↑" : "↓"}</span>;
  }

  function handleUpdated(updated: Partial<Restaurant>) {
    if (!selected) return;
    const next = { ...selected, ...updated };
    setSelected(next);
    setRestaurants((prev) => prev.map((r) => (r.restaurant_id === next.restaurant_id ? next : r)));
  }

  function handleDeleted(id: number) {
    setRestaurants((prev) => prev.filter((r) => r.restaurant_id !== id));
  }

  function handleCreated(r: Restaurant) {
    // 모달은 닫지 않는다 — 등록 직후 쿠폰/스탬프 설정 단계를 보여준 뒤 모달이 스스로 닫는다.
    setRestaurants((prev) => [r, ...prev]);
  }

  return (
    <>
      {/* 요약 카드 */}
      <div className="grid grid-cols-1 gap-3 mb-4">
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <p className="text-xs text-gray-400">전체 식당</p>
          <p className="text-2xl font-bold text-navy mt-1">{loading ? "—" : restaurants.length}</p>
        </div>
      </div>

      {/* 식당 목록 */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-50 flex items-center gap-3">
          <h2 className="text-sm font-semibold text-gray-700 shrink-0">제휴 식당</h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="식당명 검색..."
            className="flex-1 text-xs px-3 py-1.5 border border-gray-200 rounded-lg focus:outline-none focus:border-periwinkle"
          />
          <span className="text-xs text-gray-400 shrink-0">{loading ? "..." : `${sorted.length}개`}</span>
          <button
            onClick={() => setShowNew(true)}
            className="shrink-0 text-[11px] font-semibold text-white bg-navy rounded-lg px-2.5 py-1.5 hover:bg-periwinkle"
          >
            + 새 식당 등록
          </button>
        </div>
        <div className="flex items-center px-4 py-2 bg-gray-50 border-b border-gray-100 text-xs text-gray-500">
          <button onClick={() => toggleSort("id")} className="w-10 text-left font-medium hover:text-navy">
            ID <SortIcon k="id" />
          </button>
          <button onClick={() => toggleSort("name")} className="flex-1 text-left font-medium hover:text-navy">
            식당명 <SortIcon k="name" />
          </button>
          <button onClick={() => toggleSort("tier")} className="w-20 text-right font-medium hover:text-navy">
            플랜 <SortIcon k="tier" />
          </button>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner size={20} />
          </div>
        ) : sorted.length === 0 ? (
          <p className="text-center text-sm text-gray-400 py-8">
            {search ? "검색 결과가 없습니다." : "식당 목록을 불러오지 못했습니다."}
          </p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {sorted.map((r) => (
              <li
                key={r.restaurant_id}
                onClick={() => setSelected(r)}
                className={`flex items-center px-4 py-3 gap-2 cursor-pointer hover:bg-gray-50 transition-colors ${
                  r.is_affiliate === false ? "opacity-50" : ""
                }`}
              >
                <span className="w-10 text-xs text-gray-400 shrink-0">{r.restaurant_id}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{r.name}</p>
                  {r.is_affiliate === false && (
                    <span className="text-[10px] text-red-400 font-medium">비활성</span>
                  )}
                </div>
                <div className="w-20 flex justify-end">
                  {r.tier ? (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TIER_STYLE[r.tier] ?? "bg-gray-100 text-gray-500"}`}>
                      {r.tier}
                    </span>
                  ) : (
                    <span className="text-xs text-gray-300">미등록</span>
                  )}
                </div>
                <span className="text-xs text-gray-300 shrink-0">›</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 혜택 조회 — 식당명을 클릭하면 DB에서 혜택을 불러와 한눈에 보여준다 */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden mt-4">
        <div className="px-4 py-3 border-b border-gray-50">
          <h2 className="text-sm font-semibold text-gray-700">혜택 조회</h2>
          <p className="text-[10px] text-gray-400 mt-0.5">식당을 클릭하면 등록된 쿠폰·스탬프 혜택이 바로 보여요.</p>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner size={20} />
          </div>
        ) : sorted.length === 0 ? (
          <p className="text-center text-sm text-gray-400 py-8">
            {search ? "검색 결과가 없습니다." : "식당 목록을 불러오지 못했습니다."}
          </p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {sorted.map((r) => {
              const open = glanceOpenId === r.restaurant_id;
              return (
                <li key={r.restaurant_id}>
                  <button
                    onClick={() => setGlanceOpenId(open ? null : r.restaurant_id)}
                    className="w-full flex items-center px-4 py-3 gap-2 hover:bg-gray-50 transition-colors text-left"
                  >
                    <span className="w-10 text-xs text-gray-400 shrink-0">{r.restaurant_id}</span>
                    <span className="flex-1 min-w-0 text-sm font-medium text-gray-800 truncate">{r.name}</span>
                    <span className={`text-xs text-gray-300 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {open && (
                    <div className="px-4 pb-4 bg-gray-50/60">
                      <BenefitGlance rid={String(r.restaurant_id)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && (
        <RestaurantDrawer
          r={selected}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
          onDeleted={handleDeleted}
        />
      )}

      {showNew && <NewRestaurantModal onClose={() => setShowNew(false)} onCreated={handleCreated} />}
    </>
  );
}

/* ═══════════════════════════════════════════════════
   신규 식당 등록 모달
═══════════════════════════════════════════════════ */
function NewRestaurantModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (r: Restaurant) => void;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [category, setCategory] = useState("");
  const [url, setUrl] = useState("");
  const [mainMenu, setMainMenu] = useState("");
  const [description, setDescription] = useState("");
  const [photoUrls, setPhotoUrls] = useState(""); // 줄바꿈으로 구분, 최대 5장
  const [tier, setTier] = useState<"" | "FREE" | "BOOST" | "CONTENT">("");
  const [isAffiliate, setIsAffiliate] = useState(true); // 실제 앱 내 표기 여부
  const [couponEnabled, setCouponEnabled] = useState(false);
  const [couponContent, setCouponContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [dups, setDups] = useState<DupStore[] | null>(null);
  const [created, setCreated] = useState<Restaurant | null>(null);

  async function submit(allowDuplicate = false) {
    if (!name.trim()) {
      setErr("식당명을 입력해주세요.");
      return;
    }
    const photos = photoUrls
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    setSaving(true);
    setErr("");
    setDups(null);
    try {
      const res = await fetch("/api/dashboard/admin/restaurants/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          phone_number: phoneNumber.trim(),
          category: category.trim(),
          url: url.trim(),
          main_menu: mainMenu.trim(),
          description: description.trim(),
          s3_image_urls: photos,
          tier: tier || null,
          is_affiliate: isAffiliate,
          naver_alarm_coupon_enabled: couponEnabled,
          naver_alarm_coupon_content: couponContent.trim(),
          allow_duplicate: allowDuplicate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const dup = dupsOf(res.status, data);
      if (dup) {
        setDups(dup);
        return;
      }
      if (!res.ok) {
        setErr(data.detail ?? "식당 등록에 실패했습니다.");
        return;
      }
      const r: Restaurant = {
        restaurant_id: data.restaurant_id,
        name: data.name,
        tier: data.tier ?? null,
        is_affiliate: data.is_affiliate,
      };
      onCreated(r);
      setCreated(r); // 등록 완료 → 쿠폰/스탬프 설정 단계로 전환 (모달은 유지)
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  // ── 2단계: 등록 완료 후 쿠폰/스탬프 설정 ──
  if (created) {
    const rid = String(created.restaurant_id);
    return (
      <>
        <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
        <div className="fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-xl max-h-[85vh] overflow-y-auto">
          <div className="flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 rounded-full bg-gray-200" />
          </div>
          <div className="px-5 pb-8 pt-2">
            <div className="flex items-start justify-between mb-1">
              <div>
                <p className="text-[10px] text-green-600 font-semibold">등록 완료 ✓</p>
                <h2 className="text-lg font-bold text-navy">{created.name} — 쿠폰·스탬프 설정</h2>
              </div>
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600 mt-1">✕</button>
            </div>
            <p className="text-xs text-gray-400 mb-4">지금 바로 설정하거나, 나중에 &quot;사장님 모드&quot;에서 설정할 수 있어요.</p>

            <section className="mb-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">혜택 카탈로그</h3>
                <span className="text-[10px] text-gray-400">일반 쿠폰과 한정 쿠폰 혜택을 등록해요</span>
              </div>
              <BenefitCatalogSection rid={rid} />
            </section>

            <section className="mb-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">스탬프 규칙</h3>
                <span className="text-[10px] text-gray-400">방문 적립 → 보상 쿠폰 자동 지급</span>
              </div>
              <StampRuleSection rid={rid} />
            </section>

            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-navy text-white text-sm font-bold hover:bg-periwinkle transition-colors"
            >
              완료
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <div className="fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>
        <div className="px-5 pb-8 pt-2">
          <div className="flex items-start justify-between mb-4">
            <h2 className="text-lg font-bold text-navy">새 식당 등록</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 mt-1">✕</button>
          </div>

          {dups && <div className="mb-3"><DuplicateStoreChoice dups={dups} busy={saving} onNew={() => submit(true)} /></div>}
          {err && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 mb-3">
              <p className="text-xs text-red-600">{err}</p>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="식당명 *" value={name} onChange={setName} placeholder="예: 우주식당" />
              <Field label="카테고리" value={category} onChange={setCategory} placeholder="예: 한식" />
            </div>
            <Field label="주소" value={address} onChange={setAddress} placeholder="도로명 주소" />
            <div className="grid grid-cols-2 gap-2">
              <Field label="전화번호" value={phoneNumber} onChange={setPhoneNumber} placeholder="02-0000-0000" />
              <Field label="링크(URL)" value={url} onChange={setUrl} placeholder="https://..." />
            </div>
            <Field label="대표 메뉴" value={mainMenu} onChange={setMainMenu} placeholder="예: 김치찌개" />
            <div>
              <label className="text-[10px] text-gray-400 mb-1 block">소개</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="식당 소개 문구"
                className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle resize-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 mb-1 block">사진 URL (한 줄에 하나씩, 최대 5장)</label>
              <textarea
                value={photoUrls}
                onChange={(e) => setPhotoUrls(e.target.value)}
                rows={3}
                placeholder={"https://...jpg\nhttps://...jpg"}
                className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle resize-none"
              />
            </div>

            <div className="rounded-lg bg-gray-50 p-2">
              <p className="text-[10px] text-gray-400 mb-1.5">플랜</p>
              <div className="flex gap-1.5">
                {(["", "FREE", "BOOST", "CONTENT"] as const).map((t) => (
                  <button
                    key={t || "none"}
                    onClick={() => setTier(t)}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      tier === t ? (t ? TIER_STYLE[t] : "bg-gray-200 text-gray-600") : "bg-white text-gray-400 border border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    {t || "미지정"}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-lg bg-gray-50 p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isAffiliate}
                onChange={(e) => setIsAffiliate(e.target.checked)}
                className="accent-periwinkle"
              />
              <span className="text-xs text-gray-600">앱에 표시 (실제 앱 내 노출 여부 — 끄면 등록만 되고 사용자에게는 안 보여요)</span>
            </label>

            <div className="rounded-lg border border-gray-100 p-2.5 flex flex-col gap-2">
              <p className="text-[11px] font-semibold text-gray-600">네이버 알림쿠폰</p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={couponEnabled}
                  onChange={(e) => setCouponEnabled(e.target.checked)}
                  className="accent-periwinkle"
                />
                <span className="text-xs text-gray-600">네이버 스마트플레이스 알림쿠폰 사용</span>
              </label>
              <input
                value={couponContent}
                onChange={(e) => setCouponContent(e.target.value)}
                placeholder="예: 신규가입 3,000원 할인"
                className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle"
              />
              <p className="text-[10px] text-gray-300">
                앱 안에서 실제로 발급되는 쿠폰·스탬프 혜택은 등록 후 다음 단계에서 설정해요.
              </p>
            </div>

            <button
              onClick={() => submit()}
              disabled={saving || !name.trim()}
              className="mt-1 w-full py-2.5 rounded-xl bg-navy text-white text-sm font-bold hover:bg-periwinkle transition-colors disabled:opacity-40"
            >
              {saving ? "등록 중..." : "식당 등록 → 쿠폰 설정"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="text-[10px] text-gray-400 mb-1 block">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-periwinkle"
      />
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   메인 페이지
═══════════════════════════════════════════════════ */
/**
 * 탭 노출은 직무별 권한(DepartmentPermission)으로 결정된다.
 * 관리자 설정만은 권한 설정과 무관하게 슈퍼관리자 전용이다 —
 * 권한 설정을 권한 설정으로 열 수 있으면 누구나 자기 권한을 올릴 수 있다.
 */
const TABS: { key: Tab; label: string; icon: string; allow: (me: AdminMe) => boolean }[] = [
  { key: "restaurants", label: "식당 관리", icon: "⌂", allow: (me) => me.permissions.can_restaurants },
  { key: "content", label: "배너 & 팝업", icon: "▥", allow: (me) => me.permissions.can_content },
  { key: "notifications", label: "푸시알림", icon: "✉", allow: (me) => me.permissions.can_marketing },
  { key: "restaurant-notifications", label: "식당알림", icon: "⌂", allow: (me) => me.permissions.can_marketing },
  // 쿠폰 코드 발급(1209) — 백엔드가 관리자(is_admin)만 받고, 발급·닫기는 쿠폰 발급 2차 비밀번호를 한 번 더 묻는다.
  { key: "coupon-codes", label: "쿠폰 코드 발급", icon: "✦", allow: (me) => canIssueCouponCodes(me.username) },
  { key: "satellite", label: "세틀라이트", icon: "▦", allow: (me) => me.permissions.can_satellite },
  // 재무(Aether) — 부서 권한이 아니라 사람으로 막는다: 민열 · 재민만. Next 라우트와 백엔드도 같은 규칙으로 한 번 더 막는다.
  { key: "finance-overview", label: "재무 현황", icon: "₩", allow: (me) => canViewFinance(me.username) },
  { key: "finance-glossary", label: "용어 정리", icon: "≡", allow: (me) => canViewFinance(me.username) },
  { key: "finance-income", label: "입금 내역", icon: "↙", allow: (me) => canViewFinance(me.username) },
  { key: "finance-expense", label: "출금 관리", icon: "↗", allow: (me) => canViewFinance(me.username) },
  { key: "settings", label: "관리자 설정", icon: "⚙", allow: (me) => me.is_superadmin },

  // ── Astro 확장. 식당 관리와 같은 권한을 쓴다 — 영업이 보는 매장 정보의 다른 레이어일 뿐이다.
  { key: "astro-home", label: "홈", icon: "⌂", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-calendar", label: "일정", icon: "▦", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-spots", label: "스팟 제작", icon: "▶", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-ops", label: "파트너 매장", icon: "◉", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-leads", label: "파트너 후보", icon: "◇", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-contracts", label: "파트너 계약", icon: "✎", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-benefits", label: "혜택 신청", icon: "◈", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-notices", label: "파트너 안내·문의", icon: "◈", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-billing", label: "입금 현황", icon: "₩", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-tax", label: "세금계산서", icon: "▥", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-quotes", label: "견적서", icon: "▧", allow: (me) => me.permissions.can_restaurants },
  { key: "astro-docs", label: "자료실", icon: "▤", allow: (me) => me.permissions.can_restaurants },

  // ── Probe. 입금·계약 상태까지 다루므로 식당 관리와 같은 권한이다.
  //    마케팅에게 지표를 열려면 입금 규칙을 뺀 별도 탭으로 — 여기서 조용히 권한을 넓히지 않는다.
  { key: "probe-home", label: "홈", icon: "⌂", allow: (me) => me.permissions.can_restaurants },
  // 맡긴 일(1225) — 한 사람만 쓰는 Probe 에이전트. 부서 권한이 아니라 아이디로 가르고, 실제로는 백엔드가 막는다
  { key: "probe-agent", label: "맡긴 일", icon: "✓", allow: (me) => canUseProbeAgent(me.username) },
  { key: "probe-metrics", label: "매장 지표", icon: "▲", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-live", label: "실시간 지표", icon: "◉", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-app", label: "앱 지표", icon: "▤", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-web", label: "웹 지표", icon: "◎", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-signups", label: "신규 유입", icon: "+", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-qr", label: "매장 QR", icon: "▣", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-errors", label: "앱 에러", icon: "!", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-quality", label: "정합성 점검", icon: "!", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-reports", label: "매장 리포트", icon: "▤", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-mileage", label: "마일리지 추첨", icon: "◍", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-surveys", label: "설문 조사", icon: "?", allow: (me) => me.permissions.can_restaurants },
  { key: "probe-insta", label: "인스타 추이", icon: "◫", allow: (me) => me.permissions.can_restaurants },

  // ── Hubble — 파트너 탐색(1010). 영업 권한(Astro 와 같음).
  { key: "hubble-map", label: "지도", icon: "◎", allow: (me) => me.permissions.can_restaurants },
  { key: "hubble-watch", label: "이번 주 변동", icon: "◷", allow: (me) => me.permissions.can_restaurants },
  { key: "orbit-board", label: "보드", icon: "◎", allow: () => true },
  // Polaris 방향 지도(1122) — 지금 방향 · 인사이트 · 판단 필요. 전략 문서라 관리자만
  { key: "polaris-map", label: "방향 지도", icon: "★", allow: (me) => me.is_admin || me.is_superadmin },

  // ── Castor. 앱 구조를 바꾸는 제안을 만드는 곳이라 관리자만 본다.
  { key: "castor-home", label: "홈", icon: "⌂", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-map", label: "지도", icon: "◫", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-flow", label: "흐름", icon: "↘", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-screen", label: "화면", icon: "▯", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-changes", label: "변경", icon: "▤", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-experiments", label: "실험", icon: "⇄", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-research", label: "조사", icon: "?", allow: (me) => me.is_admin || me.is_superadmin },
  { key: "castor-refs", label: "레퍼런스", icon: "◧", allow: (me) => me.is_admin || me.is_superadmin },

  // ── Atlas — ABOUT WOULDULIKE. 팀 내부용이라 로그인한 구성원 누구나 (민열님 0919).
  { key: "atlas-team", label: "조직도", icon: "◉", allow: () => true },
  { key: "atlas-mission", label: "미션 · Polaris", icon: "★", allow: () => true },
  { key: "atlas-tools", label: "Satellite", icon: "▦", allow: () => true },
  { key: "atlas-history", label: "연혁", icon: "⌛", allow: () => true },
  // 놀이방은 업무 탭이 아니다 — 사이드바에도 명령 팔레트에도 두지 않고 런처에서만 들어간다
  { key: "playroom", label: "세티랑 놀기", icon: "◍", allow: () => true },
  // 허브(1209) — 혜택 모음. 데이터는 아직 민열님 맥의 hub 서버에만 있어 다른 사람에겐 「연결되지 않음」으로 보인다
  { key: "hub", label: "Hub", icon: "◎", allow: () => true },
  // 캠페인(1213) — 아윤의 연간 캠페인 보드. 캠페인 일정 · 매장 · 혜택의 정본
  { key: "campaign", label: "Campaign", icon: "◇", allow: () => true },
  // Cocoon(1223) — 카드뉴스 만들기. 캠페인 보드와 매장 정보를 읽기만 한다
  { key: "cocoon", label: "Cocoon", icon: "◠", allow: () => true },
  // 팀 로드맵(1228) — 팀 전체가 보고 고친다. 결재 · 전체 방향 · 부탁하기만 민열님(백엔드가 막는다)
  { key: "roadmap", label: "팀 로드맵", icon: "≡", allow: () => true },
];

/**
 * 관리자 대시보드 전체가 "세틀라이트"다 — Papillon(마케팅)/Astro(영업)/Aether(관리운영)/Probe(지표)
 * 4개 제품으로 나뉘고, 대시보드 진입 시 이 중 하나를 고르게 한다. 기존 5개 탭은 그대로 두되
 * 각 탭을 어느 제품 산하로 볼지만 여기서 묶는다 (§0 큰 그림 / §5 코드베이스 연결점).
 *
 * Drive는 이 TABS 권한 체계 밖에 있는 별도 제품이다 — tabs: [] 로 두면 아래
 * availableProducts 필터에서 부서 권한과 무관하게 항상 노출된다(요청: "모두가
 * 다운로드 받을 수 있게"). 목록 맨 끝에 추가해 선택 화면에서 맨 우측(그리드가 꽉 차면
 * 다음 줄 첫 칸)에 나온다.
 */
type Product = "papillon" | "astro" | "hubble" | "aether" | "probe" | "castor" | "atlas" | "orbit" | "polaris" | "drive" | "playroom" | "hub" | "campaign" | "cocoon" | "roadmap";

/**
 * Astro 사이드바 묶음 (민열님 0928). 순서는 요청 그대로:
 * 홈 · 일정 · 파트너 관리(매장·계약·후보) · 스팟 제작 · 혜택 신청 · 정산(입금 현황·세금계산서) · 자료실.
 * "재무" 대신 **정산** — 입금 확인과 계산서 발행은 둘 다 '받을 돈을 마무리하는 일'이라 그 말이 맞다.
 * 묶음은 화면이 아니다. 권한으로 빠진 탭은 묶음에서도 빠지고, 다 빠지면 묶음도 안 보인다.
 */
/** Probe 메뉴 — 대상별 다섯 칸(홈 · 매장 · 사용자 · 인스타 · 이벤트). 칸 안 화면은 본문 위 탭으로 고른다. 1130 (probe/nav.ts) */
function probeNav(tabs: { key: string }[]): { key: string; label: string; icon: string; also: string[] }[] {
  return probeGroups(new Set(tabs.map((t) => t.key))).map((g) => ({
    key: g.items[0].tab, label: g.label, icon: g.icon, also: g.items.slice(1).map((i) => i.tab),
  }));
}
const ASTRO_NAV_GROUPS: { key: string; label: string; items: string[] }[] = [
  { key: "astro-partners", label: "파트너 관리", items: ["astro-ops", "astro-contracts", "astro-leads"] },
  { key: "astro-finance", label: "정산", items: ["astro-billing", "astro-tax", "astro-quotes"] },
];
/** Aether — 예전 마케팅 탭. 캠페인 캘린더는 빼고 푸시알림(기본)과 식당알림만 둔다. 그 밑에 재무(민열 · 재민만). */
const AETHER_NAV_GROUPS: { key: string; label: string; items: string[] }[] = [
  { key: "aether-alerts", label: "알림", items: ["notifications", "restaurant-notifications"] },
  { key: "aether-coupons", label: "쿠폰", items: ["coupon-codes"] },
  { key: "aether-finance", label: "재무", items: ["finance-overview", "finance-glossary", "finance-income", "finance-expense"] },
];
function groupNav<T extends { key: string; label: string }>(items: T[], groups: { key: string; label: string; items: string[] }[]): (T & { children?: T[] })[] {
  if (!groups.length) return items;
  const byKey = new Map(items.map((i) => [i.key, i]));
  const placed = new Set<string>();
  const out: (T & { children?: T[] })[] = [];
  for (const it of items) {
    if (placed.has(it.key)) continue;
    const g = groups.find((x) => x.items.includes(it.key));
    if (!g) { out.push(it); continue; }
    const children = g.items.map((k) => byKey.get(k)).filter((x): x is T => Boolean(x));
    children.forEach((c) => placed.add(c.key));
    out.push({ ...it, key: g.key, label: g.label, children });
  }
  return out;
}

const PRODUCTS: {
  key: Product;
  name: string;
  subtitle: string;
  description: string;
  tabs: Tab[];   // 이 제품 산하로 묶이는 기존 탭들 — 진입 후 그 탭들만 보인다
  ready: boolean;
}[] = [
  {
    key: "papillon",
    name: "Papillon",
    subtitle: "마케팅 툴",
    description: "협찬 캘린더 · 칸반보드 · 인스타 에디터 · 성과",
    tabs: ["satellite"],
    ready: true,
  },
  {
    key: "astro",
    name: "Astro",
    subtitle: "영업 툴",
    description: "파트너 매장 · 파트너 후보 · 입금 · 계산서",
    /* 0913 민열님: 식당 관리에서 하던 일(사진·플랜·PIN·제휴·포스터/QR)이 파트너 매장 상세로 옮겨져
       탭을 없앤다. 데이터 풀은 그대로 백엔드 매장 레코드다 — 화면만 하나로 합쳤다. */
    tabs: ["astro-home", "astro-calendar", "astro-ops", "astro-spots", "astro-leads", "astro-contracts", "astro-benefits", "astro-notices", "astro-billing", "astro-tax", "astro-quotes", "astro-docs"],
    ready: true,
  },
  {
    key: "hubble",
    name: "Hubble V2",
    subtitle: "파트너 탐색",
    description: "전국 대학가 지도 · 정문 1km 매장 · 적합도 · 후보 추가",
    tabs: ["hubble-map", "hubble-watch"],
    ready: true,
  },
  {
    key: "aether",
    name: "Houston",
    subtitle: "관제 · 운영",
    description: "푸시알림 · 식당알림 · 쿠폰 코드 발급 · 재무 · 관리자 설정",
    tabs: ["notifications", "restaurant-notifications", "coupon-codes", "finance-overview", "finance-glossary", "finance-income", "finance-expense", "settings"],
    ready: true,
  },
  {
    key: "probe",
    name: "Probe",
    subtitle: "지표 · 데이터 분석",
    description: "매장 지표·리포트 · 앱·웹 사용자 · 인스타 · 마일리지·설문 · 정합성",
    tabs: ["probe-home", "probe-agent", "probe-reports", "probe-mileage", "probe-surveys", "probe-quality", "probe-metrics", "probe-live", "probe-app", "probe-web", "probe-signups", "probe-errors", "probe-qr", "probe-insta"],
    ready: true,
  },
  {
    key: "castor",
    name: "Castor",
    subtitle: "앱 구조 · 여정",
    description: "앱 지도 · 흐름 · 화면 · 변경 · 실험 · 조사",
    tabs: ["castor-home", "castor-map", "castor-flow", "castor-screen", "castor-changes", "castor-experiments", "castor-research", "castor-refs"],
    ready: true,
  },
  {
    key: "orbit",
    name: "Orbit",
    subtitle: "큰 일 현황",
    description: "여러 팀이 걸친 큰 일 · 4단계 보드 · 슬랙 소식",
    tabs: ["orbit-board"],
    ready: true,
  },
  {
    key: "polaris",
    name: "Polaris",
    subtitle: "방향 지도",
    description: "지금 방향 지도 · 매일 인사이트 · 판단 필요 · 내 생각 · 아이디어 메모",
    tabs: ["polaris-map"],
    ready: true,
  },
  {
    key: "atlas",
    name: "Atlas",
    subtitle: "ABOUT WOULDULIKE",
    description: "조직도 · 미션 · Satellite · 연혁",
    tabs: ["atlas-team", "atlas-mission", "atlas-tools", "atlas-history"],
    ready: true,
  },
  {
    key: "hub",
    name: "Hub",
    subtitle: "혜택 모음",
    description: "대학생 · 20대 혜택 — 학생회 제휴 · 브랜드 이벤트 · 대구 상권 · 청년 정책",
    tabs: ["hub"],
    ready: true,
  },
  {
    key: "campaign",
    name: "Campaign",
    subtitle: "연간 캠페인 보드",
    description: "캠페인 일정 · 콘셉트 · 참여 매장 · 혜택 — 담당 아윤",
    tabs: ["campaign"],
    ready: true,
  },
  {
    key: "cocoon",
    name: "Cocoon",
    subtitle: "카드뉴스 만들기",
    description: "캠페인 · 혜택 · 매장 소개 카드와 캡션 — 캠페인을 고르면 매장과 쿠폰이 채워짐",
    tabs: ["cocoon"],
    ready: true,
  },
  {
    key: "roadmap",
    name: "로드맵",
    subtitle: "팀 로드맵",
    description: "지금 가는 방향 · 팀별 일정 · 이번 주 · 고친 기록",
    tabs: ["roadmap"],
    ready: true,
  },
  {
    key: "playroom",
    name: "세티랑 놀기",
    subtitle: "쉬는 곳",
    description: "밥 주고 놀아 주기 · 대화 · 잘 챙겨준 팀원",
    tabs: ["playroom"],
    ready: true,
  },
  {
    key: "drive",
    name: "Drive",
    subtitle: "파일 저장소",
    description: "트렌드 · 팝업 · 기획전 이미지와 매장 테이블 QR을 모아보고 다운로드",
    tabs: [],
    ready: true,
  },
];

const FALLBACK_ME: AdminMe = {
  username: "",
  display_name: "",
  department: "MARKETING",
  department_label: "마케팅",
  satellite_role: "MEMBER",
  is_superadmin: false,
  is_admin: false,
  is_marketing: true,
  account_id: null,
  kakao_id: null,
  permissions: {
    can_restaurants: false,
    can_content: false,
    can_marketing: false,
    can_satellite: true,
  },
};

export default function AdminHomePage() {
  const [me, setMe] = useState<AdminMe | null>(null);
  /** 내 계정을 못 읽었다(거부가 아니라 연결) — again 이면 저절로 다시 묻는 중 */
  const [meDown, setMeDown] = useState<false | "again" | "stop">(false);
  const [activeTab, setActiveTab] = useState<Tab | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  // Orbit 에서 열 큰 일 — 런처 카드에서 누른 것, 또는 슬랙 「Orbit에서 보기」 링크의 ?p= (1011)
  const [orbitPick, setOrbitPick] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("p")));
  // Castor 화면 지도에서 블록 순서를 바꾼 뒤 "A/B 후보로" 를 누르면 여기에 담겨 A/B 탭으로 넘어간다
  const [castorScreen, setCastorScreen] = useState<string | null>(null);

  useEffect(() => {
    // AdminHeader 와 같은 요청을 같이 기다린다(lib/adminMe) — 받은 객체는 나눠 쓰므로 고치기 전에 복사한다
    // 거부당했으면(null) 최소 권한으로 취급한다. 연결이 안 된 것이면 권한이 없는 척하지 않고 저절로 다시 묻는다(1228)
    return askAdminMe<AdminMe>((got) => {
        if (!got) { setMe(FALLBACK_ME); return; }
        const d = { ...got };
        // 구 토큰 호환 — permissions 가 없으면 is_admin/is_marketing 으로 역산
        if (!d.permissions) {
          d.permissions = {
            can_restaurants: !!d.is_admin,
            can_content: !!d.is_admin,
            can_marketing: !!d.is_admin,
            can_satellite: !!d.is_marketing,
          };
        }
        setMe(d);
      }, (again) => setMeDown(again ? "again" : "stop"));
  }, []);

  // 권한이 정해지면 기본 제품/탭 결정 — ?tab= 이 있으면 그쪽을 우선하고,
  // 그 탭을 산하로 둔 제품으로 바로 들어간다. 접근 가능한 실제 제품(Probe 제외)이
  // 하나뿐이면 선택 화면 없이 바로 그 제품으로 들어간다 (예: 마케팅팀 → Papillon).
  const bootstrapped = useRef(false);
  /**
   * 처음 들어갈 곳을 정했는가(1210). 정하기 전에는 런처를 그리지 않는다 — `?tab=probe-metrics` 로 바로 들어와도
   * me 를 읽은 직후 한 번은 제품이 비어 런처가 붙었고, 그 사이 런처의 무거운 요청(마케팅 요약 14.8초 등)이 나가
   * fetchJson 의 동시 3자리를 붙잡았다. 그 뒤에 들어간 화면의 요청이 9초씩 줄을 섰다.
   */
  const [entryDecided, setEntryDecided] = useState(false);
  useEffect(() => {
    if (!me || selectedProduct) return;
    // 처음 들어올 때만 주소로 자동 입장한다. 사용자가 런처로 나온 뒤에는 다시 끌고 들어가지 않는다.
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    setEntryDecided(true);
    const allowed = TABS.filter((t) => t.allow(me));
    const rawTab = new URL(window.location.href).searchParams.get("tab");
    // 0913: 홍보 인사이트가 매장 리포트로 합쳐졌다 — 옛 링크(슬랙 알림 등)는 그대로 살려 둔다
    const wanted = (rawTab === "probe-insights" ? "probe-reports" : rawTab) as Tab | null;

    if (wanted && allowed.some((t) => t.key === wanted)) {
      const owner = PRODUCTS.find((p) => p.tabs.includes(wanted));
      if (owner) {
        setSelectedProduct(owner.key);
        setActiveTab(wanted);
        return;
      }
    }

    const realProducts = PRODUCTS.filter((p) =>
      p.tabs.some((t) => allowed.some((a) => a.key === t))
    );
    if (realProducts.length === 1) {
      const p = realProducts[0];
      setSelectedProduct(p.key);
      setActiveTab(p.tabs.find((t) => allowed.some((a) => a.key === t)) ?? null);
    }
    // 여러 제품이 가능하면 아무것도 정하지 않고 선택 화면을 보여준다
  }, [me, selectedProduct]);

  /** 주소창의 ?tab / ?open 을 화면 상태와 맞춘다. 안 맞추면 새로고침·뒤로가기가 엉뚱한 데로 간다. */
  function syncUrl(tab: string | null) {
    try {
      const url = new URL(window.location.href);
      if (tab) url.searchParams.set("tab", tab);
      else url.searchParams.delete("tab");
      url.searchParams.delete("open"); // 딥링크는 한 번 쓰고 버린다
      // 1121: 위쪽 ‹ › (슬랙처럼)가 먹도록 기록을 쌓는다. 같은 주소면 쌓지 않는다
      if (url.toString() !== window.location.href) window.history.pushState(null, "", url.toString());
    } catch { /* file:// 등 */ }
  }

  function selectProduct(key: Product) {
    if (!me) return;
    const meta = PRODUCTS.find((p) => p.key === key)!;
    const allowed = TABS.filter((t) => t.allow(me));
    const first = meta.tabs.find((t) => allowed.some((a) => a.key === t)) ?? null;
    setSelectedProduct(key);
    setActiveTab(first);
    syncUrl(first);           // 도크로 툴을 바꾸면 주소도 같이 바뀐다
  }

  /** 런처로 나가기. **주소의 ?tab 을 반드시 지운다** — 안 지우면 아래 효과가 곧바로 그 툴로 다시 들어간다(0914 버그). */
  function backToProducts() {
    setEntryDecided(true);
    syncUrl(null);
    setSelectedProduct(null);
    setActiveTab(null);
  }

  // 뒤로 · 앞으로(1121) — 주소의 ?tab 을 읽어 그 툴 · 탭으로. 없으면 메인
  useEffect(() => {
    const onPop = () => {
      const tab = new URL(window.location.href).searchParams.get("tab") as Tab | null;
      const owner = tab ? PRODUCTS.find((p) => p.tabs.includes(tab)) : null;
      setEntryDecided(true);
      if (owner && tab) { setSelectedProduct(owner.key); setActiveTab(tab); }
      else { setSelectedProduct(null); setActiveTab(null); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /** 다른 제품의 탭으로도 뛴다 — 매장 상세의 'Papillon 열기', 정합성의 '고치러 가기' 등. */
  function go(target: string) {
    // "astro-ops?open=256" 처럼 항목까지 지정할 수 있다 — 캘린더·알림에서 바로 연다
    const [tab, query] = target.split("?");
    const owner = PRODUCTS.find((p) => p.tabs.includes(tab as Tab));
    if (owner) setSelectedProduct(owner.key);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.searchParams.delete("open");
    if (query) for (const [k, v] of new URLSearchParams(query)) url.searchParams.set(k, v);
    window.history.pushState(null, "", url.toString());
    setActiveTab(tab as Tab);
  }

  // 런처·사이드바 배지가 쓰는 전체 현황. 훅이라 조건부 return 앞에 둔다.
  const satStatus = useSatelliteStatus(Boolean(me));
  // 툴 안 Satty(도크 옆 축소판)의 '피곤' 판정에 쓴다 — 런처의 WeekIssues 와 같은 셈.
  const weekIssues = useWeekIssues(Boolean(me));

  /**
   * 브라우저 탭 이름 = `Satellite | 지금 있는 자리` (민열님 0915).
   * 툴은 주소가 아니라 화면 상태라 metadata 로는 못 정한다 — 여기서 직접 적는다.
   * 런처에 있으면 '메인', 툴에 들어가 있으면 그 툴 이름.
   */
  useEffect(() => {
    const here = selectedProduct ? PRODUCTS.find((p) => p.key === selectedProduct)?.name : null;
    document.title = `Satellite | ${here ?? "메인"}`;
  }, [selectedProduct]);

  if (!me || (!selectedProduct && !entryDecided)) {
    return (
      <div className="px-4 pt-4 pb-20 max-w-2xl mx-auto">
        <div className="h-9 bg-gray-100 rounded-2xl animate-pulse mb-5" />
        <div className="h-40 bg-white rounded-2xl border border-gray-100 animate-pulse" />
        {/* 오래 걸릴 때만 보인다. 시간은 CSS 가 잰다 — 배포 직후처럼 화면 코드가 늦게 와도 멈춘 화면으로 남지 않게(1228) */}
        <p role="status" className={`mt-5 text-center text-[15px] text-gray-600 ${meDown ? "" : "sat-late"}`}>
          {meDown === "again" ? "내 계정을 아직 확인하지 못했습니다. 잠시 뒤 저절로 다시 확인합니다. " : meDown ? "내 계정을 확인하지 못했습니다. " : "불러오는 중이 길어지고 있습니다. "}
          <a href="" className="font-semibold text-navy underline underline-offset-2">다시 열기</a>
        </p>
      </div>
    );
  }

  const visibleTabs = TABS.filter((t) => t.allow(me));

  // Drive처럼 tabs: [] 인 제품은 TABS 권한과 무관하게 항상 접근 가능해야 하므로
  // (요청: "모두가 다운로드 받을 수 있게"), "접근 가능한 메뉴가 없습니다" 판정도
  // visibleTabs가 아니라 availableProducts 기준으로 내린다.
  const availableProducts = PRODUCTS.filter(
    (p) => p.tabs.length === 0 || p.tabs.some((t) => visibleTabs.some((v) => v.key === t))
  );

  if (availableProducts.length === 0) {
    return (
      <div className="px-4 pt-10 pb-20 max-w-md mx-auto text-center">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-10">
          <p className="text-sm font-bold text-gray-700">접근 가능한 메뉴가 없습니다</p>
          <p className="text-xs text-gray-400 mt-2 leading-relaxed">
            {me.department_label} 직무에 허용된 기능이 없습니다.
            <br />
            슈퍼관리자에게 권한 설정을 요청하세요.
          </p>
        </div>
      </div>
    );
  }

  /* ─── 놀이방 — 툴 셸도 도크도 없다. 방 하나가 화면을 다 쓴다. ─── */
  if (activeTab === "playroom") return <Playroom onBack={backToProducts} />;

  /* ─── 왼쪽 앱 레일 (1121 민열님: 슬랙처럼 왼쪽에) — lg 이상에서만 보인다. 메인 · 툴 어디서든 같은 자리 ─── */
  const railItems = availableProducts.filter((p) => p.ready).map((p) => ({ key: p.key, name: p.name })); // 무엇을 · 어떤 순서로 보일지는 apps.tsx
  const railBadge = (k: string) => (k === "astro" ? (satStatus?.billing?.unpaid ?? 0)
    : k === "probe" && satStatus?.probe ? satStatus.probe.due + satStatus.probe.held : 0);
  /** 위쪽 줄 가운데(‹ › · 검색) + 검색 창 — 메인 · 툴 공통 (1121) */
  const palette = <CommandPalette tabs={PRODUCTS.flatMap((p) => p.tabs.map((t) => ({ key: t, label: TABS.find((x) => x.key === t)?.label ?? t, product: p.name }))).filter((t) => visibleTabs.some((v) => v.key === t.key))} go={go} />;
  const headerTools = <HeaderTools />;
  const rail = availableProducts.length > 1 ? (
    <>
    <AppRail items={railItems} active={selectedProduct} onHome={backToProducts} onSelect={(k) => selectProduct(k as Product)} badge={railBadge}
      user={{ name: me.display_name || me.username, title: me.title, role: me.department_label }} />
      <AppBar items={railItems} active={selectedProduct} onHome={backToProducts} onSelect={(k) => selectProduct(k as Product)} badge={railBadge} />
    </>
  ) : null;

  /* ─── 제품 선택 화면 (대시보드 진입점) — 런처 ─── */
  if (!selectedProduct) {
    return (
      <div className={rail ? "md:pl-[var(--sat-rail)]" : ""}>
        {rail}
        {palette}
        {headerTools}
        <Launcher
          key={me.username} // 사용자가 바뀌면 지난 값 · 되돌리기까지 처음부터
          userName={me.display_name || me.username}
          username={me.username}
          canStores={me.permissions.can_restaurants || me.is_superadmin}
          status={satStatus}
          onGo={go}
        />
      </div>
    );
  }

  /* ─── 제품 내부 화면 ─── */
  const productMeta = PRODUCTS.find((p) => p.key === selectedProduct)!;
  // 입금 체크·활동 기록에 "누가" 를 남기기 위한 이름. 시트가 못 남기던 값이다.
  const actorName = me.display_name || me.username || "unknown";
  // 사이드바 순서는 PRODUCTS 선언 순서를 따른다 — TABS 배열 순서가 아니라. (Astro 첫 칸 = 영업 현황)
  const productTabs = productMeta.tabs
    .map((k) => TABS.find((t) => t.key === k))
    .filter((t): t is (typeof TABS)[number] => !!t && t.allow(me));
  const showProductPicker = availableProducts.length > 1;

  return (
    <div className={rail ? "md:pl-[var(--sat-rail)]" : ""}>
    {rail}
    {palette}
    {headerTools}
    <div className="px-4 pt-4 pb-20 max-w-6xl mx-auto">
      <div className={`flex items-center justify-between mb-3 px-1 ${rail ? "hidden" : ""}`}>
        {showProductPicker ? (
          <button
            onClick={backToProducts}
            className="text-[11px] font-semibold text-gray-400 hover:text-gray-600 flex items-center gap-1"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
              <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            메인으로
          </button>
        ) : (
          <div>
            <p className="text-[10px] font-semibold text-periwinkle uppercase tracking-widest">
              {productMeta.name}
            </p>
            <h1 className="text-lg font-bold text-navy leading-tight">{productMeta.subtitle}</h1>
          </div>
        )}
        <span className="text-[11px] text-gray-400">
          {me.display_name || me.username}
          {selectedProduct === "papillon" && (
            <span className="ml-1.5 text-[10px] font-semibold text-periwinkle">
              {me.satellite_role === "LEAD" ? "리드" : "멤버"}
            </span>
          )}
        </span>
      </div>

      {showProductPicker && (
        <p className={`text-[10px] font-semibold text-periwinkle uppercase tracking-widest mb-1 px-1 ${rail ? "md:hidden" : ""}`}>
          {productMeta.name} · {productMeta.subtitle}
        </p>
      )}

      {selectedProduct !== "papillon" && <div className="mb-5" />}

      {/* 탭 컨텐츠 — 다섯 제품이 이제 같은 사이드바(ToolShell)를 쓴다 (민열님 0914).
          Papillon 은 PapillonShell, Aether 는 ProductShell 을 거치는데 둘 다 안에서 ToolShell 을 부른다.
          화면 구성과 기능은 그대로고 메뉴 생김새만 통일했다. */}
      {/* Polaris 방향 지도 — 툴 사이드바 없이 레일 · 위쪽 줄 사이 전체 화면 (민열님 1122) */}
      {/* 허브(1209) — 시안대로 레일 · 위쪽 줄 사이 전체 화면 */}
      {selectedProduct === "hub" && activeTab === "hub" && (
        <div className="fixed inset-x-0 md:left-[var(--sat-rail)] top-11 md:top-[var(--sat-top)] bottom-0 z-20 overflow-y-auto bg-background">
          <Hub />
        </div>
      )}
      {/* 캠페인(1213) — 허브처럼 레일 · 위쪽 줄 사이 전체 화면. 아윤 보드를 세틀라이트 화면으로 다시 그린다(같은 데이터) */}
      {selectedProduct === "campaign" && activeTab === "campaign" && (
        <div className="fixed inset-x-0 md:left-[var(--sat-rail)] top-11 md:top-[var(--sat-top)] bottom-0 z-20 overflow-y-auto bg-background">
          <CampaignBoard username={me.username} />
        </div>
      )}
      {/* Cocoon(1223) — 캠페인처럼 레일 · 위쪽 줄 사이 전체 화면 */}
      {selectedProduct === "cocoon" && activeTab === "cocoon" && (
        <div className="fixed inset-x-0 md:left-[var(--sat-rail)] top-11 md:top-[var(--sat-top)] bottom-0 z-20 overflow-y-auto bg-background">
          <Cocoon />
        </div>
      )}
      {/* 팀 로드맵(1228) — 스크롤은 안쪽 판이 갖는다(날짜 줄이 위에 붙어 있어야 해서) */}
      {selectedProduct === "roadmap" && activeTab === "roadmap" && (
        <div className="fixed inset-x-0 md:left-[var(--sat-rail)] top-11 md:top-[var(--sat-top)] bottom-0 z-20 overflow-hidden bg-background">
          <Roadmap />
        </div>
      )}
      {selectedProduct === "polaris" && activeTab === "polaris-map" && (
        <div className="fixed inset-x-0 md:left-[var(--sat-rail)] top-11 md:top-[var(--sat-top)] bottom-[76px] md:bottom-0 z-20 bg-[#f7f5ee]">
          <PolarisMap full />
        </div>
      )}
      {activeTab === "satellite" && <PapillonShell onBack={showProductPicker ? backToProducts : undefined} />}


      {/* Satty 축소판 — 툴 안에서도 같이 산다. 도크 옆(폰에서는 도크 위)에 36px. 런처와 같은 기분 규칙 (민열님 0919). */}
      {showProductPicker && <Satty size="sm" status={satStatus} weekItems={weekIssues.items.length} onGo={go} />}

      {activeTab && activeTab !== "satellite" && selectedProduct === "aether" && (
        <ProductShell
          product={{ key: productMeta.key, name: productMeta.name, subtitle: productMeta.subtitle }}
          navItems={groupNav(productTabs.map((t) => ({ key: t.key, label: t.label, icon: t.icon })), AETHER_NAV_GROUPS)}
          activeKey={activeTab}
          onSelect={(key) => { setActiveTab(key as Tab); syncUrl(key); }}
          onBack={showProductPicker ? backToProducts : undefined}
          user={{ name: me.display_name || me.username, role: me.department_label }}
        >
          {activeTab === "notifications" && <MarketingTab />}
          {activeTab === "restaurant-notifications" && <RestaurantCalendarPanel />}
          {activeTab === "coupon-codes" && <CouponCodeTab />}
          {activeTab === "finance-overview" && <FinanceOverview onGo={go} />}
          {activeTab === "finance-glossary" && <FinanceGlossary />}
          {activeTab === "finance-income" && <FinanceIncome onGo={go} />}
          {activeTab === "finance-expense" && <FinanceExpense onGo={go} />}
          {activeTab === "settings" && <SettingsTab />}
        </ProductShell>
      )}

      {activeTab &&
        activeTab !== "satellite" &&
        (selectedProduct === "astro" || selectedProduct === "hubble" || selectedProduct === "orbit" || selectedProduct === "probe" || selectedProduct === "castor" || selectedProduct === "atlas") && (
        <ToolShell
          product={{ key: productMeta.key, name: productMeta.name, subtitle: productMeta.subtitle }}
          navItems={selectedProduct === "probe" ? probeNav(productTabs) : groupNav(productTabs.map((t) => ({ key: t.key, label: t.label })), selectedProduct === "astro" ? ASTRO_NAV_GROUPS : [])}
          activeKey={activeTab}
          onSelect={(key) => { setActiveTab(key as Tab); syncUrl(key); }}
          onBack={showProductPicker ? backToProducts : undefined}
          badges={navBadges(satStatus)}
          user={{ name: me.display_name || me.username, role: me.department_label }}
        >
          {/* Astro: 영업 */}
          {activeTab === "restaurants" && <RestaurantsTab />}
          {activeTab === "astro-home" && <AstroHome user={me.username} actor={actorName} onGo={go} />}
          {activeTab === "astro-calendar" && <CalendarPage actor={actorName} onGo={go} />}
          {activeTab === "astro-spots" && <SpotBoard actor={actorName} />}
          {activeTab === "astro-ops" && <AstroOverview actor={actorName} onGo={go} />}
          {activeTab === "astro-docs" && <AstroDocs actor={actorName} />}
          {activeTab === "astro-quotes" && <QuoteBoard actor={actorName} />}
          {activeTab === "astro-tax" && <TaxInvoices actor={actorName} isAdmin={Boolean(me.is_admin || me.is_superadmin)} onGo={go} />}
          {activeTab === "astro-leads" && <LeadPipeline actor={actorName} onGo={go} />}
          {activeTab === "astro-contracts" && <ContractBoard actor={actorName} onGo={go} />}
          {activeTab === "astro-benefits" && <BenefitApprovals onGo={go} />}
          {activeTab === "astro-notices" && <CommunicationScreen admin />}
          {activeTab === "astro-billing" && <BillingBoard actor={actorName} onGo={go} />}

          {/* Probe: 지표·데이터. 정합성 점검의 '고치러 가기'는 다른 제품의 탭으로도 뛴다. */}
          {selectedProduct === "probe" && (() => {
            const groups = probeGroups(new Set(productTabs.map((t) => t.key)));
            return <ProbeSubTabs group={probeGroupOf(activeTab, groups)} active={activeTab} badges={navBadges(satStatus)} onSelect={(key) => { setActiveTab(key as Tab); syncUrl(key); }} />;
          })()}
          {activeTab === "probe-home" && <ProbeHome user={me.username} onGo={go} />}
          {/* 뒤로 가기 · 주소로 들어와도 남에게는 그리지 않는다 — 그리지 않으면 요청도 없다 */}
          {activeTab === "probe-agent" && canUseProbeAgent(me.username) && <ProbeAgent />}
          {activeTab === "probe-reports" && <Reports onGo={go} />}
          {activeTab === "probe-mileage" && <MileageOps actor={actorName} />}
          {activeTab === "probe-surveys" && <SurveyOps />}
          {activeTab === "probe-metrics" && <ProbeOverview onGo={go} />}
          {activeTab === "probe-live" && <LiveMetrics />}
          {activeTab === "probe-app" && <AppMetrics />}
          {activeTab === "probe-web" && <WebMetrics />}
          {activeTab === "probe-signups" && <SignupInflow />}
          {activeTab === "probe-qr" && <QrPath />}
          {activeTab === "probe-errors" && <AppErrors />}
          {activeTab === "probe-quality" && (
            <DataQuality onGo={go} actor={actorName} />
          )}
          {activeTab === "probe-insta" && <InstaTrend />}

          {/* Castor: 앱 구조·여정 — 기획안 Castor 절 메뉴(지도 · 흐름 · 화면 · 변경 · 실험 · 조사 · 레퍼런스). 지도에서 고른 화면은 화면 탭으로. */}
          {activeTab === "hubble-map" && <HubbleMap actor={actorName} onOpenLead={() => { selectProduct("astro"); setTimeout(() => go("astro-leads"), 0); }} />}
          {activeTab === "hubble-watch" && <HubbleWatch />}
          {activeTab === "orbit-board" && <OrbitBoard actor={actorName} initial={orbitPick} />}
          {activeTab === "castor-home" && <CastorHome onGo={(t) => setActiveTab(t as Tab)} />}
          {(activeTab === "atlas-team" || activeTab === "atlas-mission" || activeTab === "atlas-tools" || activeTab === "atlas-history") && (
            <Atlas tab={activeTab} canPolaris={!!(me?.is_admin || me?.is_superadmin)} onGo={(t) => { if (t === "launcher") backToProducts(); else if (PRODUCTS.some((p) => p.key === t)) selectProduct(t as Product); else go(t); }} />
          )}
          {activeTab === "castor-map" && <CastorMap onOpenScreen={(id) => { setCastorScreen(id); setActiveTab("castor-screen"); }} />}
          {activeTab === "castor-flow" && <CastorFlow />}
          {activeTab === "castor-screen" && <CastorScreen initial={castorScreen} actor={actorName} />}
          {activeTab === "castor-changes" && <CastorChanges actor={actorName} />}
          {activeTab === "castor-experiments" && <CastorExperiments actor={actorName} />}
          {activeTab === "castor-research" && <CastorResearch actor={actorName} />}
          {activeTab === "castor-refs" && <CastorRefs />}
        </ToolShell>
      )}

      {selectedProduct === "drive" && <DriveScreen />}
    </div>
    </div>
  );
}
