import { NextResponse } from "next/server";
import { communicationProxy } from "@/lib/communication/server";
export const dynamic = "force-dynamic";
async function handle(req: Request, { params }: { params: Promise<{ side: string; path: string[] }> }) {
  const { side, path } = await params;
  if (side !== "owner" && side !== "admin") return NextResponse.json({ code: "not_found" }, { status: 404 });
  return communicationProxy(req, side, path.join("/"));
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
