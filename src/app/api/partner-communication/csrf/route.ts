import { NextResponse } from "next/server";
import { getAccessToken } from "@/lib/apiProxy";
import { issueCsrf, communicationSession } from "@/lib/communication/csrf";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  const access = await getAccessToken();
  if (!access) return NextResponse.json({ code: "authentication_required" }, { status: 401, headers });
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ code: "csrf_failed" }, { status: 403, headers });
  return NextResponse.json({ token: issueCsrf(access), session: communicationSession(access) }, { headers });
}
