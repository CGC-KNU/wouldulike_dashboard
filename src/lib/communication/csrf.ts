import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const signature = (access: string, value: string) => createHmac("sha256", access).update(`partner-communication:${value}`).digest("hex");
export const communicationSession = (access: string) => signature(access, "session").slice(0, 32);
export function issueCsrf(access: string, now = Date.now()): string {
  const value = `${now + 60 * 60 * 1000}.${randomBytes(24).toString("hex")}`;
  return `${value}.${signature(access, value)}`;
}
export function validCsrf(access: string, value: string, now = Date.now()): boolean {
  const match = /^(\d{13})\.([0-9a-f]{48})\.([0-9a-f]{64})$/.exec(value);
  if (!access || !match || Number(match[1]) <= now || Number(match[1]) > now + 60 * 60 * 1000) return false;
  return timingSafeEqual(Buffer.from(match[3], "hex"), Buffer.from(signature(access, `${match[1]}.${match[2]}`), "hex"));
}
export function sameOrigin(req: Request): boolean {
  const expected = new URL(req.url).origin;
  const source = req.headers.get("origin") ?? req.headers.get("referer");
  try { return source !== null && new URL(source).origin === expected && req.headers.get("sec-fetch-site") !== "cross-site"; } catch { return false; }
}
