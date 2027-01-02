// The link a returning client is emailed (lib/jobs/choose.ts): which request, the address it went to and when, signed with
// BETTER_AUTH_SECRET under its own purpose, so it works with no sign-in and nobody can make one for someone else's
// request. It stops working 7 days after it was made. The pattern is the webhook block's: an HMAC over the time and the
// payload, compared in constant time, inside a window. Opening the page changes nothing (mail scanners open links); the
// page's press does, and checks the link again (lib/requests/choose.ts).
import { createHmac, timingSafeEqual } from "node:crypto";

export const LINK_DAYS = 7;
const WINDOW_MS = LINK_DAYS * 24 * 3_600_000;

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}
// named for its use, so one kind of link's signature is no good for another, or for anything else the secret signs
const mac = (payload: string, use: "choose" | "follow" = "choose") => createHmac("sha256", secret()).update(`${use}:${payload}`).digest();
const same = (given: Buffer, right: Buffer) => given.length === right.length && timingSafeEqual(given, right);

export function chooseToken(requestId: number, email: string, at: Date): string {
  const payload = Buffer.from(`${requestId}:${at.getTime()}:${email.trim().toLowerCase()}`).toString("base64url");
  return `${payload}.${mac(payload).toString("base64url")}`;
}

export type ChooseLink = { requestId: number; email: string; at: Date };

/** The link's request and address, or null when it was not made by us or has run out at `now`. */
export function readChooseToken(token: string, now: Date): ChooseLink | null {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length || token.length > 600) return null;
  const given = Buffer.from(signature, "base64url");
  if (!same(given, mac(payload))) return null;
  const said = /^(\d+):(\d+):(.+)$/.exec(Buffer.from(payload, "base64url").toString());
  if (!said?.[3]) return null;
  const at = new Date(Number(said[2]));
  const age = now.getTime() - at.getTime();
  return age >= 0 && age <= WINDOW_MS ? { requestId: Number(said[1]), email: said[3], at } : null;
}

/** What the email's tiles link to: the page, with the answer they tapped already picked. */
export const choosePath = (token: string, pick: string) => `/request/${token}?pick=${encodeURIComponent(pick)}`;

/**
 * The link to a request's own page (lib/requests/follow.ts), for whoever sent it: on the form's last screen and in the first
 * email. It says only which request, and has no end, because the email it is in is kept.
 */
export function followToken(requestId: number): string {
  const payload = `f${requestId}`;
  return `${payload}.${mac(payload, "follow").toString("base64url")}`;
}

/** The request a follow link is for, or null when we didn't make it. */
export function readFollowToken(token: string): number | null {
  const said = /^(f(\d{1,15}))\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!said?.[1] || !said[3] || !same(Buffer.from(said[3], "base64url"), mac(said[1], "follow"))) return null;
  return Number(said[2]);
}

/** The path of a request's own page, or null without the secret that signs it: what it goes in is sent without the link. */
export const followPath = (requestId: number): string | null => (process.env.BETTER_AUTH_SECRET ? `/request/${followToken(requestId)}` : null);
