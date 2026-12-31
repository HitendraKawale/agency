"use client";

import { Analytics as VercelAnalytics } from "@vercel/analytics/next";

/** Page views, without secrets: a crew invite's address is the key to it, so /join/<token> is counted as /join, as are a referrer's joining link and a returning client's, and an unsubscribe link has an address in it. */
export function Analytics() {
  return <VercelAnalytics beforeSend={(event) => ({ ...event, url: event.url.replace(/\/(join|refer|request|unsubscribe)\/[^/?#]+/, "/$1") })} />;
}
