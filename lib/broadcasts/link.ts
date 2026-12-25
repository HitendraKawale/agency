// The unsubscribe link in every broadcast: the address and the broadcast it came with, signed, so it works with no sign-in and
// nobody can take someone else off by guessing. Opening it only shows a page, because mail scanners open links; the button on
// that page, and a mail app's own Unsubscribe (RFC 8058), post to /api/unsubscribe/<token>.
import { createHmac, timingSafeEqual } from "node:crypto";
import { authOrigins } from "@/lib/auth/auth";

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}
// named for its one use, so this signature is no good for anything else the secret signs
const mac = (payload: string) => createHmac("sha256", secret()).update(`unsubscribe:${payload}`).digest();

/** `broadcastId` is null in a test. */
export function unsubscribeToken(email: string, broadcastId: number | null): string {
  const payload = Buffer.from(`${broadcastId ?? ""}:${email.trim().toLowerCase()}`).toString("base64url");
  return `${payload}.${mac(payload).toString("base64url")}`;
}

export function readToken(token: string): { email: string; broadcastId: number | null } | null {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length || token.length > 1000) return null;
  const given = Buffer.from(signature, "base64url");
  const right = mac(payload);
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
  const said = /^(\d*):(.+)$/.exec(Buffer.from(payload, "base64url").toString());
  return said?.[2] ? { email: said[2], broadcastId: said[1] ? Number(said[1]) : null } : null;
}

/** The link for a person, and the headers that give their mail app its own Unsubscribe button. */
export function unsubscribeFor(email: string, broadcastId: number | null) {
  const token = unsubscribeToken(email, broadcastId);
  const { baseURL } = authOrigins();
  return {
    url: `${baseURL}/unsubscribe/${token}`,
    headers: { "List-Unsubscribe": `<${baseURL}/api/unsubscribe/${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
