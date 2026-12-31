// What a referrer earns: their cut of what came in on each invoice of a client they sent us, less what that invoice cost us
// outside. The crew sets the cut of each project (`referral_cut`). It counts once the invoice is paid in full, and goes on for as long as the client stays. Nothing here is
// stored: owed is what they've earned less what they've had. Paise, rounded down. Pure.
import { yearOf } from "@/lib/invoices/number";
import type { EmailState, InvoiceRecord, Person } from "@/lib/invoices/record";
import type { ActivityEntry } from "@/lib/platform/pipeline";

/** A project's cut until the crew sets one. */
export const DEFAULT_CUT = 20;

/** One setting of a project's cut, from a day (null: from the start). */
export type Cut = { id: number; projectId: string; pct: number; fromOn: string | null };

/** What a project's cut is on a day: the latest one set by then. */
export const cutOn = (cuts: readonly Cut[], projectId: string, dayIso: string): number =>
  cuts.filter((c) => c.projectId === projectId && (c.fromOn === null || c.fromOn <= dayIso)).sort((a, b) => (b.fromOn ?? "").localeCompare(a.fromOn ?? "") || b.id - a.id)[0]?.pct ?? DEFAULT_CUT;
export const isCut = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100;

/** How they take it. `upi` is money sent, by UPI or to their bank. */
export const takesWays = ["upi", "credit"] as const;
export type Takes = (typeof takesWays)[number];
export const takesLabel: Record<Takes, string> = { upi: "UPI or bank", credit: "Credit" };

export const payoutMethods = ["upi", "bank", "credit"] as const;
export type PayoutMethod = (typeof payoutMethods)[number];
export const methodLabel: Record<PayoutMethod, string> = { upi: "UPI", bank: "Bank", credit: "Credit" };

/** `pct` percent of what is left of `cameInPaise` once the outside costs are off it; never less than nothing. */
export const shareOf = (cameInPaise: number, costsPaise: number, pct: number): number => Math.floor((Math.max(0, cameInPaise - costsPaise) * pct) / 100);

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
  /** the cut it takes: the one of the day it was paid, today's until then */
  pct: number;
  sharePaise: number;
};

export function workingOf(i: InvoiceRecord, costs: readonly Cost[], pctOn: (dayIso: string) => number, todayIso: string): Working {
  const paidIso = paidOn(i);
  const costsPaise = costs.reduce((n, c) => n + c.paise, 0);
  const cameInPaise = cameIn(i);
  const pct = pctOn(paidIso ?? todayIso);
  return { invoiceId: i.id, number: i.number ?? "", projectId: i.project.id, clientName: i.project.clientName, state: i.state, dueIso: i.dueIso, paidIso, cameInPaise, costsPaise, pct, sharePaise: paidIso ? shareOf(cameInPaise, costsPaise, pct) : 0 };
}

type Tagged = { id: string; clientId: string; referrerId: string | null; createdAt: Date; referralScope?: "client" | "project" | "none"; creditedFrom?: string | null };
/** Who a project is credited to, the project that says so (itself, or the client's earlier one), and the day it counts from. */
export type Credit = { referrerId: string; rootId: string; from: string | null };

/**
 * Whose each project is, by project id. A client's later projects follow the one that was tagged, because the share lasts
 * as long as the client does; one that is tagged itself is whoever's it says. One linked as a single project brings nothing after
 * it, and one taken off by hand follows nothing.
 */
export function creditOf(projects: readonly Tagged[]): Map<string, Credit> {
  const by = new Map<string, Credit>();
  for (const p of projects) {
    if (!p.referrerId && p.referralScope === "none") continue;
    const from = p.referrerId
      ? p
      : projects
          .filter((o) => o.clientId === p.clientId && o.referrerId && (o.referralScope ?? "client") === "client" && o.createdAt <= p.createdAt)
          .reduce<Tagged | null>((last, o) => (last && last.createdAt >= o.createdAt ? last : o), null);
    if (from?.referrerId) by.set(p.id, { referrerId: from.referrerId, rootId: from.id, from: from.creditedFrom ?? null });
  }
  return by;
}
export const creditedTo = (projects: readonly Tagged[]): Map<string, string> => new Map([...creditOf(projects)].map(([id, c]) => [id, c.referrerId]));

export type PayoutRecord = { id: number; paise: number; method: PayoutMethod; reference: string; onIso: string; by: Person | null; email: EmailState | null };

/** A project of a client they sent us. `tagged` is false for a later one, which follows the client's first. */
export type Referred = { id: string; clientId: string; clientName: string; name: string; summary: string; createdIso: string; tagged: boolean; icon: string | null; /** its cut now */ pct: number; earnedPaise: number };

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
  /** the card they picked, once they have */
  pass: string | null;
  /** how they join, until they have an email: null when no link works */
  link: { untilIso: string; /** someone typed this address, and it is already another referrer's */ clash: string | null } | null;
  joinedIso: string | null;
  payouts: PayoutRecord[];
  /** their own client's credit notes that aren't a payout yet, newest first */
  credits: { number: string; paise: number; issuedIso: string }[];
  /** the last time we emailed what they've earned */
  told: { id: number; onIso: string; email: EmailState | null } | null;
  activity: ActivityEntry[];
};

/** A project the crew can link: whose it is already, and what it has paid so far, less costs. */
export type Linkable = { id: string; name: string; clientId: string; clientName: string; icon: string | null; sentBy: { id: string; name: string } | null; paidPaise: number };
/** One thing picked to link: a project, or everything a client has asked for and will. */
export type Picked = { kind: "project" | "client"; id: string };

export const referralGroups = ["owed", "paid", "none"] as const;
export type ReferralGroup = (typeof referralGroups)[number];

export const groupOf = (r: Ledger): ReferralGroup => (owedTo(r) > 0 ? "owed" : r.payouts.length > 0 || r.workings.some((w) => w.paidIso) ? "paid" : "none");

/** Their link, as it is read out and as it is opened. */
export const linkText = (id: string) => `blankinterfaces.com/r/${id}`;
export const linkUrl = (id: string) => `https://www.blankinterfaces.com/r/${id}`;
