// What a referrer earns: 20% of what came in on each invoice of a client they sent us, less what that invoice cost us
// outside. It counts once the invoice is paid in full, and goes on for as long as the client stays. Nothing here is
// stored: owed is what they've earned less what they've had. Paise, rounded down. Pure.
import type { GlyphState } from "@/components/platform/status-glyph";
import { yearOf } from "@/lib/invoices/number";
import type { EmailState, InvoiceRecord, Person } from "@/lib/invoices/record";
import type { ActivityEntry } from "@/lib/platform/pipeline";

export const SHARE_PCT = 20;

/** How they take it. `upi` is money sent, by UPI or to their bank. */
export const takesWays = ["upi", "credit"] as const;
export type Takes = (typeof takesWays)[number];
export const takesLabel: Record<Takes, string> = { upi: "UPI or bank", credit: "Credit" };

export const payoutMethods = ["upi", "bank", "credit"] as const;
export type PayoutMethod = (typeof payoutMethods)[number];
export const methodLabel: Record<PayoutMethod, string> = { upi: "UPI", bank: "Bank", credit: "Credit" };

/** 20% of what is left of `cameInPaise` once the outside costs are off it; never less than nothing. */
export const shareOf = (cameInPaise: number, costsPaise: number): number => Math.floor((Math.max(0, cameInPaise - costsPaise) * SHARE_PCT) / 100);

/** What came in on an invoice. TDS counts, as it does everywhere else: the client paid it to the tax office for us. */
export const cameIn = (i: Pick<InvoiceRecord, "receivedPaise" | "tdsPaise">) => i.receivedPaise + i.tdsPaise;

/** The day an invoice was paid in full, which is the day its share was earned; null before that. */
export const paidOn = (i: Pick<InvoiceRecord, "state" | "payments">): string | null => (i.state === "paid" ? i.payments.reduce<string | null>((last, p) => (last && last > p.onIso ? last : p.onIso), null) : null);

/** An outside cost, as it was typed. */
export type Cost = { id: number; label: string; paise: number };

/** One invoice of a client they sent us, and what it earns them. */
export type Working = {
  invoiceId: number;
  number: string;
  projectId: string;
  clientName: string;
  state: InvoiceRecord["state"];
  dueIso: string | null;
  /** null until it is paid in full; it earns nothing before then */
  paidIso: string | null;
  cameInPaise: number;
  costsPaise: number;
  sharePaise: number;
};

export function workingOf(i: InvoiceRecord, costs: readonly Cost[]): Working {
  const paidIso = paidOn(i);
  const costsPaise = costs.reduce((n, c) => n + c.paise, 0);
  const cameInPaise = cameIn(i);
  return { invoiceId: i.id, number: i.number ?? "", projectId: i.project.id, clientName: i.project.clientName, state: i.state, dueIso: i.dueIso, paidIso, cameInPaise, costsPaise, sharePaise: paidIso ? shareOf(cameInPaise, costsPaise) : 0 };
}

type Tagged = { id: string; clientId: string; referrerId: string | null; createdAt: Date };

/**
 * Whose each project is, by project id. A client's later projects follow the one that was tagged, because the share lasts
 * as long as the client does; one that is tagged itself is whoever's it says.
 */
export function creditedTo(projects: readonly Tagged[]): Map<string, string> {
  const by = new Map<string, string>();
  for (const p of projects) {
    const from = p.referrerId
      ? p
      : projects
          .filter((o) => o.clientId === p.clientId && o.referrerId && o.createdAt <= p.createdAt)
          .reduce<Tagged | null>((last, o) => (last && last.createdAt >= o.createdAt ? last : o), null);
    if (from?.referrerId) by.set(p.id, from.referrerId);
  }
  return by;
}

export type PayoutRecord = { id: number; paise: number; method: PayoutMethod; reference: string; onIso: string; by: Person | null; email: EmailState | null };

/** A project of a client they sent us. `tagged` is false for a later one, which follows the client's first. */
export type Referred = { id: string; clientId: string; clientName: string; name: string; summary: string; createdIso: string; tagged: boolean };

/** What the sums need; ./load.ts reads it and ./write.ts checks a payout against it. */
export type Ledger = { workings: Working[]; payouts: Pick<PayoutRecord, "paise" | "onIso">[] };

const inYear = (iso: string | null, year: number | undefined) => iso !== null && (year === undefined || yearOf(iso) === year);

/** Earned altogether, or in a financial year. */
export const earned = (l: Pick<Ledger, "workings">, year?: number) => l.workings.reduce((n, w) => n + (inYear(w.paidIso, year) ? w.sharePaise : 0), 0);
export const paidOut = (l: Pick<Ledger, "payouts">, year?: number) => l.payouts.reduce((n, p) => n + (inYear(p.onIso, year) ? p.paise : 0), 0);
/** Less than nothing when a payment or a cost changed after they were paid: the next share makes it up. */
export const owedTo = (l: Ledger) => earned(l) - paidOut(l);

export type ReferrerRecord = Pick<Ledger, "workings"> & {
  id: string;
  name: string;
  email: string;
  clientId: string | null;
  /** when they are a client too */
  clientName: string | null;
  takes: Takes;
  note: string;
  createdIso: string;
  endedIso: string | null;
  projects: Referred[];
  payouts: PayoutRecord[];
  /** their own client's credit notes that aren't a payout yet, newest first */
  credits: { number: string; paise: number; issuedIso: string }[];
  /** the last time we emailed what they've earned */
  told: { id: number; onIso: string; email: EmailState | null } | null;
  activity: ActivityEntry[];
};

/** A request or project that came from a referrer, for the Tagged requests view. */
export type TaggedRow = Referred & { referrerId: string; referrerName: string; glyph: GlyphState; stepName: string };

/** A project that could still be tagged. */
export type Taggable = { id: string; clientId: string; label: string };

export const referralGroups = ["owed", "paid", "none"] as const;
export type ReferralGroup = (typeof referralGroups)[number];
export const groupLabel: Record<ReferralGroup, string> = { owed: "Owed", paid: "Paid up", none: "No paid invoice yet" };
export const groupGlyph: Record<ReferralGroup, GlyphState> = { owed: "waiting", paid: "paid", none: "draft" };

export const groupOf = (r: Ledger): ReferralGroup => (owedTo(r) > 0 ? "owed" : r.payouts.length > 0 || r.workings.some((w) => w.paidIso) ? "paid" : "none");

export const referralViews = [
  { id: "all", label: "All" },
  { id: "owed", label: "Owed" },
  { id: "tagged", label: "Tagged requests" },
] as const;
export type ReferralView = (typeof referralViews)[number]["id"];
export const parseReferralView = (v: string | string[] | undefined): ReferralView => referralViews.find((x) => x.id === v)?.id ?? "all";

/** Referrers by where they stand, most owed first, then by name. */
export function buildReferrals(referrers: readonly ReferrerRecord[], view: ReferralView): { group: ReferralGroup; rows: ReferrerRecord[] }[] {
  return referralGroups.flatMap((group) => {
    if (view === "owed" && group !== "owed") return [];
    const rows = referrers.filter((r) => groupOf(r) === group).sort((a, b) => owedTo(b) - owedTo(a) || a.name.localeCompare(b.name));
    return rows.length ? [{ group, rows }] : [];
  });
}

/** The financial years there is something in, newest first; always this one. */
export const referralYears = (referrers: readonly ReferrerRecord[], todayIso: string) =>
  [...new Set([yearOf(todayIso), ...referrers.flatMap((r) => [...r.workings.flatMap((w) => (w.paidIso ? [yearOf(w.paidIso)] : [])), ...r.payouts.map((p) => yearOf(p.onIso))])])].sort((a, b) => b - a);

/** The clients they sent, each once, in the order they came. */
export const clientsOf = (r: Pick<ReferrerRecord, "projects">) => [...new Set([...r.projects].sort((a, b) => a.createdIso.localeCompare(b.createdIso)).map((p) => p.clientName))];

/** Their link, as it is read out and as it is opened. */
export const linkText = (id: string) => `blankinterfaces.com/r/${id}`;
export const linkUrl = (id: string) => `https://www.blankinterfaces.com/r/${id}`;
