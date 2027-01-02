import type { Metadata } from "next";
import { InboxView } from "@/components/platform/inbox/inbox-view";
import { requireCrew } from "@/lib/auth/server";
import { parseInboxView } from "@/lib/platform/inbox";
import { inboxData, myWork } from "@/lib/server/inbox";

export const metadata: Metadata = { title: "Inbox" };

type Props = { searchParams: Promise<{ view?: string | string[]; now?: string; item?: string | string[] }> };

// The view lives in the URL (?view=everyone, ?view=spam), like every filter.
export default async function InboxPage({ searchParams }: Props) {
  const [me, { view, now, item }] = await Promise.all([requireCrew(), searchParams]);
  // development only: ?now=2026-12-02T11:00 (India time) renders the moment the Doop frame "A1 Inbox" shows
  const [data, work] = await Promise.all([inboxData(typeof now === "string" ? now : undefined), now === undefined ? myWork() : []]);
  // ?item=<id> opens that item's thread, as the Client page's card does; an unknown id is ignored
  const initialItem = data.items.find((i) => i.id === item && !i.spam)?.id;
  return <InboxView data={data} work={work} view={parseInboxView(view)} me={me.id} initialItem={initialItem} />;
}
