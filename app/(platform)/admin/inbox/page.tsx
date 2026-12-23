import type { Metadata } from "next";
import { InboxView } from "@/components/platform/inbox/inbox-view";
import { requireCrew } from "@/lib/auth/server";
import { parseInboxView } from "@/lib/platform/inbox";
import { inboxData } from "@/lib/server/inbox";

export const metadata: Metadata = { title: "Inbox" };

type Props = { searchParams: Promise<{ view?: string | string[]; now?: string }> };

// The view lives in the URL (?view=everyone, ?view=spam), like every filter.
export default async function InboxPage({ searchParams }: Props) {
  const [me, { view, now }] = await Promise.all([requireCrew(), searchParams]);
  // development only: ?now=2026-12-02T11:00 (India time) renders the moment the Doop frame "A1 Inbox" shows
  const data = await inboxData(typeof now === "string" ? now : undefined);
  return <InboxView data={data} view={parseInboxView(view)} me={me.id} />;
}
