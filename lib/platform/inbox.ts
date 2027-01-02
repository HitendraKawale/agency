// A1 Inbox: one inbox for every channel, where each item has exactly one owner (DIRECTION.md, debate result
// "Incoming traffic"). This file is the model and the pure functions behind the list: which view an item is
// in, which group, and the clock labels. The groups are computed, never set by hand.
import type { GlyphState } from "@/components/platform/status-glyph";
import type { SignedLine } from "@/lib/changes/change";
import { daysBetween, istDate } from "./format";
import type { Piece } from "./desk";
import type { Crew } from "./pipeline";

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
      /** photos, voice notes and files that came with it */
      pieces?: Piece[];
      /** the chip a message is anchored to: a phase, a milestone, an invoice */
      anchor?: string;
      /**
       * sending: posted, and its email hasn't gone yet. failed: the email was refused or ran out of tries.
       * fix and priced: crew pressed F or P on it
       */
      state: "sent" | "sending" | "failed" | "fix" | "priced";
      verdict?: string;
      /** the stored reply's number, to send it again; fixtures have none */
      messageId?: number;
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
  /** a stored project's, once it is signed: the lines, and the phase whose end a change moves */
  signed?: { lines: SignedLine[]; ends: { phase: string; endIso: string } | null };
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
  /** a client message must be answered by this time (4 working hours); null when no clock is running */
  replyByIso: string | null;
  /** a stored client message waiting for our answer: it needs a reply, with how long it has waited, no clock */
  asks?: boolean;
  /** what they say is broken and we haven't mended: a stored message, and whether nobody can use the site */
  broken?: { messageId: number; blocking: boolean };
  threadId: string;
  /** the message in the thread that this item is about; its keys show beneath it */
  messageId?: string;
  spam?: boolean;
  /** the last reply's email didn't go, so the item is back in the list */
  unsent?: boolean;
  /** a crew reply (or a fix) has gone out; the item leaves the list once the cursor moves off it */
  answered?: boolean;
  /** the stored project behind it, sent back with every write (lib/inbox/write.ts); fixtures have none */
  stored?: {
    projectId: string;
    /** the request that opened it, which can be marked spam; null on a project added by hand */
    requestId: number | null;
    /** nobody in the crew has opened that request yet, which its own page would say (lib/requests/follow.ts) */
    unopened: boolean;
    /** the project's version, for taking it */
    rev: number;
    /** where a reply goes */
    email: string;
    /** the newest reply in the thread as shown here, so a reply can tell that someone else got there first */
    lastMessageId: number | null;
  };
};

/** A piece of my own work that has started and isn't finished, on any project (lib/projects/my-work.ts). */
export type MyWork = { id: string; title: string; endIso: string; projectId: string; project: string };

/** `live` is true when the items come from Postgres and writes are saved. */
export type InboxData = { items: InboxItem[]; threads: Thread[]; crew: Crew[]; nowIso: string; live: boolean };

/**
 * One write, as the list shows it straight away. `state` is "sending" while the server has it; the fixtures
 * apply it again with "sent" once their pretend server answers.
 */
export type InboxChange =
  | { kind: "reply" | "note"; itemId: string; entryId: string; body: string; author: Person; atIso: string; state: "sending" | "sent" }
  | { kind: "take"; itemId: string; ownerId: string; replyByIso: string | null }
  | { kind: "spam"; itemId: string; spam: boolean }
  /** P and F, on the message the item is about */
  | { kind: "verdict"; itemId: string; state: "fix" | "priced"; verdict: string };

/** The inbox with `change` applied. A reply answers its item, unless something is broken, which stays until it is mended; a note does not. */
export function applyToInbox(data: InboxData, change: InboxChange): InboxData {
  const item = data.items.find((i) => i.id === change.itemId);
  if (!item) return data;
  const patch = (p: Partial<InboxItem>) => data.items.map((i) => (i.id === item.id ? { ...i, ...p } : i));
  const patchThread = (fn: (entries: ThreadEntry[]) => ThreadEntry[]) => data.threads.map((t) => (t.id === item.threadId ? { ...t, entries: fn(t.entries) } : t));
  switch (change.kind) {
    case "take":
      return { ...data, items: patch({ ownerId: change.ownerId, replyByIso: change.replyByIso }) };
    case "spam":
      return { ...data, items: patch({ spam: change.spam }) };
    case "verdict":
      return {
        ...data,
        items: change.state === "fix" ? patch({ answered: true }) : data.items,
        threads: patchThread((entries) => entries.map((e) => (e.id === item.messageId && e.kind === "message" ? { ...e, state: change.state, verdict: change.verdict } : e))),
      };
    case "reply":
    case "note": {
      const { entryId: id, author, atIso, body, state } = change;
      const entry: ThreadEntry = change.kind === "note" ? { kind: "note", id, author, atIso, body, state } : { kind: "message", id, author, crew: true, atIso, body, state };
      return {
        ...data,
        items: change.kind === "reply" ? patch(item.broken ? { replyByIso: null, unsent: false } : { answered: true, unsent: false }) : data.items,
        threads: patchThread((entries) => [...entries.filter((e) => e.id !== id), entry]),
      };
    }
  }
}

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
  { id: "broken", label: "Broken", glyph: "failed" },
  { id: "reply", label: "Needs a reply", glyph: "waiting" },
  { id: "unclaimed", label: "Nobody has it", glyph: "request" },
  { id: "request", label: "New requests", glyph: "request" },
  { id: "fyi", label: "For your information", glyph: "done" },
  { id: "spam", label: "Spam", glyph: "closed" },
] as const satisfies readonly { id: string; label: string; glyph: GlyphState }[];
export type InboxGroupId = (typeof inboxGroups)[number]["id"];

export function groupOf(item: InboxItem): InboxGroupId {
  if (item.spam) return "spam";
  if (item.unsent) return "reply";
  if (item.broken) return "broken";
  if (item.ownerId === null) return "unclaimed";
  if (item.kind === "request") return "request";
  if (item.replyByIso || item.asks) return "reply";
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
  const sortKey = (i: InboxItem) => `${i.broken?.blocking ? 0 : 1}${i.replyByIso ?? i.receivedIso}`;
  return inboxGroups
    .map((g) => ({
      ...g,
      items: visible
        .filter((i) => groupOf(i) === g.id)
        .sort((a, b) => (g.id === "reply" || g.id === "broken" ? sortKey(a).localeCompare(sortKey(b)) : b.receivedIso.localeCompare(a.receivedIso))),
    }))
    .filter((g) => g.items.length > 0);
}

/** How much needs me: what is in my Inbox and isn't only news, and my own work that is late or ends today. */
export const needsMe = (data: Pick<InboxData, "items" | "nowIso">, work: readonly MyWork[], me: string): number =>
  buildInbox(data.items, "mine", me).reduce((n, g) => n + (g.id === "fyi" ? 0 : g.items.length), 0) + work.filter((w) => w.endIso <= istDate(new Date(data.nowIso))).length;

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

/** "1h 50m", "2h", "45m", and "6d" from two days on. Whole minutes; never negative. */
export function duration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  if (h >= 48) return `${Math.floor(h / 24)}d`;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

/** Whether it is past the time they were told, or within the last hour of it. */
export const isPressing = (item: InboxItem, nowIso: string) => Boolean(item.replyByIso && !item.answered && Date.parse(item.replyByIso) - Date.parse(nowIso) < 3_600_000);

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
 * The figure on the right of a row, which says which way it counts. Needs a reply: the time left to answer, or how long it
 * has waited when no clock is running. Nobody has it and new requests: how long it has waited. For your information: when
 * it happened.
 */
export function rowMeta(item: InboxItem, nowIso: string): string {
  if (item.answered) return "Answered";
  if (item.unsent) return "Not sent";
  const now = Date.parse(nowIso);
  const left = (byIso: string) => (Date.parse(byIso) < now ? "Late" : `${duration(Date.parse(byIso) - now).replace(/^(\d{2}h) .*/, "$1")} left`);
  // nobody needs the minutes of a wait that is hours long
  const waited = `Waiting ${duration(now - Date.parse(item.receivedIso)).replace(/^(\d+h) .*/, "$1")}`;
  switch (groupOf(item)) {
    case "broken":
      // answered, and not mended yet
      if (!item.replyByIso) return "Being fixed";
      return left(item.replyByIso);
    case "reply":
      return item.replyByIso ? left(item.replyByIso) : waited;
    case "unclaimed":
    case "request":
      return waited;
    case "fyi":
    case "spam":
      return rowTime(item.receivedIso, nowIso);
  }
}
