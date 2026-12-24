// Where /admin's Inbox comes from: Postgres when DATABASE_URL is set, the fixtures otherwise. A pinned `?now=`
// (development only) always reads the fixtures, since those are what the Doop frame "A1 Inbox" shows.
import { cache } from "react";
import { loadInbox } from "@/lib/inbox/load";
import { inboxFixture } from "@/lib/platform/fixtures/inbox";
import type { InboxData } from "@/lib/platform/inbox";
import { hasDatabase, run } from "./runtime";

/** `now` from the URL (`2026-12-02T11:00`, India time) as an instant, when it pins a moment in development. */
export const pinnedMoment = (now: string | undefined) =>
  process.env.NODE_ENV !== "production" && now && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(now) ? new Date(`${now}:00+05:30`).toISOString() : undefined;

/** The Inbox as it is now, read once per request: the page lists it and the layout counts it. */
const current = cache(async (): Promise<InboxData> => (hasDatabase() ? run(loadInbox(new Date())) : inboxFixture(new Date().toISOString())));

export async function inboxData(now?: string): Promise<InboxData> {
  const pinned = pinnedMoment(now);
  return pinned ? inboxFixture(pinned) : current();
}
