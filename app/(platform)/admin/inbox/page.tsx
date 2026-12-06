import type { Metadata } from "next";
import { InboxView } from "@/components/platform/inbox/inbox-view";
import { inboxFixture } from "@/lib/platform/fixtures/inbox";
import { requireCrew } from "@/lib/auth/server";
import { crew } from "@/lib/platform/fixtures/pipeline";
import { parseInboxView } from "@/lib/platform/inbox";

export const metadata: Metadata = { title: "Inbox" };

type Props = { searchParams: Promise<{ view?: string | string[]; now?: string }> };

// The view lives in the URL (?view=everyone, ?view=spam), like every filter.
export default async function InboxPage({ searchParams }: Props) {
  const [me, { view, now }] = await Promise.all([requireCrew(), searchParams]);
  // development only: ?now=2026-12-02T11:00 (India time) renders the moment the Doop frame "A1 Inbox" shows
  const pinned = process.env.NODE_ENV !== "production" && typeof now === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(now) ? new Date(`${now}:00+05:30`).toISOString() : undefined;
  return <InboxView data={inboxFixture(pinned ?? new Date().toISOString())} view={parseInboxView(view)} me={me.id} crew={crew} />;
}
