// The tick's signature. The realtime Worker's minute cron posts to /api/jobs/tick with
// `x-tick-signature: t=<ms>,v1=<hex>`, where v1 is HMAC-SHA256 of the time under TICK_SECRET (the Worker
// signs with Web Crypto, realtime/worker.ts). A signature more than 5 minutes from the server's clock is
// refused, so a captured one can't be replayed later.
import { createHmac, timingSafeEqual } from "node:crypto";

const SKEW_MS = 5 * 60_000;

export const sign = (secret: string, t: number) => `t=${t},v1=${createHmac("sha256", secret).update(String(t)).digest("hex")}`;

/** True when `header` was signed with `secret` within 5 minutes of `now` (ms). */
export function verify(header: string | null, secret: string, now: number): boolean {
  const parts = new Map((header ?? "").split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.get("t"));
  const v1 = parts.get("v1") ?? "";
  if (!Number.isFinite(t) || Math.abs(now - t) > SKEW_MS || !/^[0-9a-f]{64}$/.test(v1)) return false;
  const expected = createHmac("sha256", secret).update(String(t)).digest();
  return timingSafeEqual(Buffer.from(v1, "hex"), expected);
}
