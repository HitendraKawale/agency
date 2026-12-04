// A1 Inbox: one inbox for every channel, where each item has exactly one owner (DIRECTION.md, debate result
// "Incoming traffic"). This file is the model and the pure functions behind the list: which view an item is
// in, which group, and the clock labels. The groups are computed, never set by hand.
import type { GlyphState } from "@/components/platform/status-glyph";
import { daysBetween, istDate } from "./format";

export type Person = { name: string; initials: string };

/** One entry in a thread. A crew note lives in its own table and is only ever rendered in /admin. */
export type ThreadEntry =
  | { kind: "update"; id: string; health: "ontrack" | "atrisk" | "late"; phase: string; body: string; author: Person; atIso: string }
  | {
      kind: "message";
      id: string;
      author: Person;
      /** true for crew, false for the client */
      crew: boolean;
      atIso: string;
      body: string;
      /** the chip a message is anchored to: a phase, a milestone, an invoice */
      anchor?: string;
      /** sending: posted here, not yet confirmed by the server. fix and priced: crew pressed F or P on it */
      state: "sent" | "sending" | "fix" | "priced";
      verdict?: string;
    }
  | { kind: "note"; id: string; author: Person; atIso: string; body: string; state: "sent" | "sending" }
  | { kind: "event"; id: string; glyph: GlyphState; text: string; atIso: string };

export type Thread = {
  id: string;
  title: string;
  /** what kind of thread this is, shown beside the title */
  label: string;
  entries: ThreadEntry[];
  /** the accepted proposal's lines, which a fix or a price must point at (debate result, change requests) */
  basis: string[];
  /** a request links to its row in the Pipeline */
  pipelineId?: string;
};

export type InboxItem = {
  id: string;
  kind: "message" | "request" | "event";
  /** the crew member who has it; null while nobody has claimed it */
  ownerId: string | null;
  /** who sent it, or null for a system event, which shows a glyph instead */
  sender: Person | null;
  glyph?: GlyphState;
  title: string;
  line: string;
  receivedIso: string;
  /** a client message must be answered by this time (4 working hours); null when no reply is owed */
  replyByIso: string | null;
  threadId: string;
  /** the message in the thread that this item is about; its keys show beneath it */
  messageId?: string;
  spam?: boolean;
  /** a crew reply (or a fix) has gone out; the item leaves the list once the cursor moves off it */
  answered?: boolean;
};

export type InboxData = { items: InboxItem[]; threads: Thread[]; nowIso: string };

export const inboxViews = [
  { id: "mine", label: "Mine" },
  { id: "everyone", label: "Everyone" },
  { id: "spam", label: "Spam" },
] as const;
export type InboxView = (typeof inboxViews)[number]["id"];

export function parseInboxView(v: string | string[] | undefined): InboxView {
  return inboxViews.find((x) => x.id === v)?.id ?? "mine";
}

export const inboxGroups = [
  { id: "reply", label: "Needs a reply", glyph: "waiting" },
  { id: "unclaimed", label: "Nobody has it", glyph: "request" },
  { id: "request", label: "New requests", glyph: "request" },
  { id: "fyi", label: "For your information", glyph: "done" },
  { id: "spam", label: "Spam", glyph: "closed" },
] as const satisfies readonly { id: string; label: string; glyph: GlyphState }[];
export type InboxGroupId = (typeof inboxGroups)[number]["id"];

export function groupOf(item: InboxItem): InboxGroupId {
  if (item.spam) return "spam";
  if (item.ownerId === null) return "unclaimed";
  if (item.kind === "request") return "request";
  if (item.replyByIso) return "reply";
  return "fyi";
}

/**
 * Mine is what I own, plus what nobody owns (an unclaimed item shows to everyone). Everyone is the whole
 * inbox. Spam is kept apart in every view but its own.
 */
export function inInboxView(item: InboxItem, view: InboxView, me: string): boolean {
  if (view === "spam") return !!item.spam;
  if (item.spam) return false;
  return view === "everyone" || item.ownerId === me || item.ownerId === null;
}

export type InboxGroup = { id: InboxGroupId; label: string; glyph: GlyphState; items: InboxItem[] };

/**
 * The groups in their fixed order, each sorted by what is due first, empty ones left out. An answered item is
 * kept only while it is `keep` (the one under the cursor), so it does not vanish from under the reader.
 */
export function buildInbox(items: readonly InboxItem[], view: InboxView, me: string, keep?: string): InboxGroup[] {
  const visible = items.filter((i) => inInboxView(i, view, me) && (!i.answered || i.id === keep));
  const sortKey = (i: InboxItem) => i.replyByIso ?? i.receivedIso;
  return inboxGroups
    .map((g) => ({
      ...g,
      items: visible
        .filter((i) => groupOf(i) === g.id)
        .sort((a, b) => (g.id === "reply" ? sortKey(a).localeCompare(sortKey(b)) : b.receivedIso.localeCompare(a.receivedIso))),
    }))
    .filter((g) => g.items.length > 0);
}

// ---- Clock labels, on the India clock ---------------------------------------------------------------

const ist = (iso: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { weekday: get("weekday"), day: get("day"), month: get("month"), year: get("year"), hour: get("hour"), minute: get("minute") };
};
/** Whole calendar days in India between two instants: 0 for the same day, 1 for yesterday. */
const daysAgo = (iso: string, nowIso: string) => daysBetween(istDate(new Date(iso)), istDate(new Date(nowIso)));

/** "1h 50m", "2h", "45m". Whole minutes; never negative. */
export function duration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

/** When a message was written: "Tue 19:25", or "29 Nov" once it is more than six days old. */
export function messageTime(iso: string, nowIso: string): string {
  const p = ist(iso);
  return daysAgo(iso, nowIso) > 6 ? `${p.day} ${p.month}` : `${p.weekday} ${p.hour}:${p.minute}`;
}

/** A row's time for something that already happened: "9:12" today, "Yesterday", then "29 Nov". */
export function rowTime(iso: string, nowIso: string): string {
  if (daysAgo(iso, nowIso) === 0) {
    const p = ist(iso);
    return `${Number(p.hour)}:${p.minute}`;
  }
  const p = ist(iso);
  return daysAgo(iso, nowIso) === 1 ? "Yesterday" : `${p.day} ${p.month}`;
}

/**
 * The figure on the right of a row. Needs a reply: the time left to answer. Nobody has it and new requests:
 * how long it has waited. For your information: when it happened.
 */
export function rowMeta(item: InboxItem, nowIso: string): string {
  if (item.answered) return "Answered";
  const now = Date.parse(nowIso);
  switch (groupOf(item)) {
    case "reply":
      return duration(Date.parse(item.replyByIso ?? nowIso) - now);
    case "unclaimed":
    case "request":
      return duration(now - Date.parse(item.receivedIso));
    case "fyi":
    case "spam":
      return rowTime(item.receivedIso, nowIso);
  }
}
