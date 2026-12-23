import { NextResponse } from "next/server";
import { getAccessToken } from "@/lib/apiProxy";
import { OwnerError, authenticateOwner, ownerModeEnabled, positiveId } from "@/lib/owner/appAuth";
import { koyebFetch } from "@/lib/draft/koyeb";
import { communicationMethods, communicationQueryKeys, type CommunicationSide } from "./routes";
import { sameOrigin, validCsrf } from "./csrf";

const privateHeaders = { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" };
const failure = (status: number, code: string, detail: string) => NextResponse.json({ code, detail }, { status, headers: privateHeaders });
async function readBody(req: Request): Promise<string> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new OwnerError(415, "unsupported_media_type", "JSON 입력이 필요합니다.");
  const reader = req.body?.getReader();
  if (!reader) throw new OwnerError(400, "invalid_input", "입력값이 필요합니다.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 65536) { await reader.cancel(); throw new OwnerError(413, "payload_too_large", "요청이 너무 큽니다."); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new OwnerError(400, "invalid_input", "JSON 입력을 확인해 주세요."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new OwnerError(400, "invalid_input", "입력 항목을 확인해 주세요.");
  return JSON.stringify(body);
}

export async function communicationProxy(req: Request, side: CommunicationSide, path: string, app = false) {
  try {
    const allowed = communicationMethods(path, side);
    if (!allowed) return failure(404, "not_found", "지원하지 않는 요청입니다.");
    if (!allowed.includes(req.method)) return NextResponse.json({ code: "method_not_allowed" }, { status: 405, headers: { ...privateHeaders, Allow: allowed.join(", ") } });
    const url = new URL(req.url);
    const keys = communicationQueryKeys(path);
    if ([...url.searchParams.keys()].some(k => !keys.includes(k) || url.searchParams.getAll(k).length !== 1)) return failure(400, "invalid_input", "조회 항목을 확인해 주세요.");
    const query = new URLSearchParams(url.searchParams);
    let access: string;
    let signal: AbortSignal = AbortSignal.timeout(25000);
    if (app) {
      if (!ownerModeEnabled()) return failure(503, "owner_mode_disabled", "사장님 모드를 사용할 수 없습니다.");
      const ctx = await authenticateOwner(req, positiveId(query.get("restaurant_id")));
      access = ctx.access; signal = ctx.signal;
      query.set("restaurant_id", String(ctx.restaurantId));
    } else {
      access = await getAccessToken();
      if (!access) return failure(401, "authentication_required", "로그인이 필요합니다.");
      if (req.method !== "GET" && (!sameOrigin(req) || !validCsrf(access, req.headers.get("x-csrf-token") ?? ""))) return failure(403, "csrf_failed", "페이지를 다시 확인한 뒤 시도해 주세요.");
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${access}`, "Content-Type": "application/json" };
    for (const key of ["Idempotency-Key", "X-Request-ID"]) { const value = req.headers.get(key); if (value) headers[key] = value; }
    const body = ["POST", "PATCH"].includes(req.method) ? await readBody(req) : undefined;
    const prefix = side === "admin" ? "/api/partner/admin/communication/" : "/api/partner/communication/";
    const base = process.env.NEXT_PUBLIC_API_URL;
    if (!base) return failure(503, "upstream_unavailable", "서버 연결 설정이 없습니다.");
    const upstream = await koyebFetch(`${base.replace(/\/$/, "")}${prefix}${path}/${query.size ? `?${query}` : ""}`, { method: req.method, headers, signal, cache: "no-store", redirect: "error", ...(body ? { body } : {}) });
    if (upstream.status === 204) return new NextResponse(null, { status: 204, headers: privateHeaders });
    const data: unknown = await upstream.json().catch(() => null);
    if (!data || typeof data !== "object") return failure(502, "upstream_invalid", "서버 응답을 확인하지 못했습니다.");
    const extra: Record<string, string> = { ...privateHeaders };
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter && /^\d+$/.test(retryAfter)) extra["Retry-After"] = retryAfter;
    return NextResponse.json(data, { status: upstream.status, headers: extra });
  } catch (error) {
    if (error instanceof OwnerError) return failure(error.status, error.code, error.message);
    return failure(502, "upstream_unavailable", "서버에 연결하지 못했습니다. 같은 내용으로 다시 시도해 주세요.");
  }
}
