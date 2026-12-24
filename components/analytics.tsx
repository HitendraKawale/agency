"use client";

import { Analytics as VercelAnalytics } from "@vercel/analytics/next";

/** Page views, without secrets: a crew invite's address is the key to it, so /join/<token> is counted as /join. */
export function Analytics() {
  return <VercelAnalytics beforeSend={(event) => ({ ...event, url: event.url.replace(/\/join\/[^/?#]+/, "/join") })} />;
}
