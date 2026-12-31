// Referrers out of Postgres with what each has earned and had (./share.ts does the sums). `readLedgers` is what a payout is
// checked against inside its transaction; `loadReferrals` adds what the page shows around it.
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { audit, client, crew, invoice, outbox, outsideCost, payout, person as personTable, project, referralCut, referralInvite, referrer, referrerLink, request } from "@/lib/db/schema";
import { iconPath } from "@/lib/icons/store";
import { readInvoices } from "@/lib/invoices/load";
import type { EmailState, InvoiceRecord, Person } from "@/lib/invoices/record";
import { firstName, formatRupees, istDate } from "@/lib/platform/format";
import type { ActivityEntry } from "@/lib/platform/pipeline";
import { initials } from "@/lib/requests/save";
import { cameIn, creditOf, cutOn, methodLabel, workingOf, type Cost, type Cut, type Ledger, type Linkable, type PayoutRecord, type ReferrerRecord, type Working } from "./share";

type Reader = Pick<Database, "select">;

/** The outbox keys of the email that says a payout is on its way, and of the one that says what they've earned (by its audit row). */
export const payoutKey = (payoutId: number) => `payout:${payoutId}`;
export const shareKey = (auditId: number) => `referral-share:${auditId}`;
export const sqlShareKey = sql<string>`'referral-share:' || ${audit.id}`;

/** Every project but the spam ones, or one client's, with whose client it is. */
export const readProjects = (db: Reader, clientId?: string) =>
  db
    .select({ p: project, clientName: client.name })
    .from(project)
    .innerJoin(client, eq(client.id, project.clientId))
    .where(and(clientId === undefined ? undefined : eq(project.clientId, clientId), notInArray(project.id, db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt)))))
    .orderBy(asc(project.createdAt));

async function readCosts(db: Reader, invoiceIds: number[]): Promise<Map<number, Cost[]>> {
  const rows = invoiceIds.length ? await db.select().from(outsideCost).where(inArray(outsideCost.invoiceId, invoiceIds)).orderBy(asc(outsideCost.id)) : [];
  const by = new Map<number, Cost[]>();
  for (const { invoiceId, id, label, paise } of rows) by.set(invoiceId, [...(by.get(invoiceId) ?? []), { id, label, paise }]);
  return by;
}

/** Every cut the crew has set, by referrer. */
export async function readCuts(db: Reader, referrerId?: string): Promise<(id: string) => Cut[]> {
  const rows = await db.select().from(referralCut).where(referrerId === undefined ? undefined : eq(referralCut.referrerId, referrerId));
  const by = new Map<string, Cut[]>();
  for (const { referrerId: r, id, projectId, pct, fromOn } of rows) by.set(r, [...(by.get(r) ?? []), { id, projectId, pct, fromOn }]);
  return (id) => by.get(id) ?? [];
}

/** An invoice that has gone out and still stands: a draft or one credited in full earns nobody anything. */
const counts = (i: InvoiceRecord) => i.kind === "invoice" && i.number !== null && i.state !== "credited";

type StoredLedger = Pick<Ledger, "workings"> & { payouts: (typeof payout.$inferSelect & { onIso: string })[] };

/** What each referrer has earned and had, by their id. */
export async function readLedgers(db: Reader, todayIso: string) {
  // one after the other: inside a write this is a single connection
  const projects = await readProjects(db);
  const credits = creditOf(projects.map(({ p }) => p));
  const by = new Map([...credits].map(([id, c]) => [id, c.referrerId]));
  const cuts = await readCuts(db);
  const invoices = projects.length ? await readInvoices(db, todayIso) : [];
  const theirs = invoices.filter((i) => counts(i) && by.has(i.project.id));
  const costs = await readCosts(db, theirs.map((i) => i.id));
  const payouts = await db.select().from(payout).orderBy(desc(payout.paidOn), desc(payout.id));
  const workings = new Map<string, Working[]>();
  for (const i of theirs) {
    const credit = credits.get(i.project.id);
    if (!credit) continue;
    const id = credit.referrerId;
    const w = workingOf(i, costs.get(i.id) ?? [], (day) => cutOn(cuts(id), i.project.id, day), todayIso);
    // paid before the day the crew counted from
    if (w.paidIso && credit.from && w.paidIso < credit.from) continue;
    workings.set(id, [...(workings.get(id) ?? []), w]);
  }
  const of = (id: string): StoredLedger => ({
    workings: workings.get(id) ?? [],
    payouts: payouts.filter((x) => x.referrerId === id).map((x) => ({ ...x, onIso: x.paidOn })),
  });
  return { projects, by, of, credits, cuts, invoices };
}

/** A string out of an audit row's fields, or null. */
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);

export type ReferralsData = { referrers: ReferrerRecord[]; linkable: Linkable[] };

/** Everything /admin/referrals shows. */
export const loadReferrals = Effect.fn("loadReferrals")(function* (now: Date = new Date()) {
  const { use } = yield* Db;
  const todayIso = istDate(now);
  return yield* use(async (db): Promise<ReferralsData> => {
    const { projects, by, of, cuts, invoices } = await readLedgers(db, todayIso);
    const [rows, clients, people, log, asked, creditNotes, links, faces] = await Promise.all([
      db.select().from(referrer).orderBy(asc(referrer.name)),
      db.select().from(client).orderBy(asc(client.name)),
      db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew),
      db
        .select()
        .from(audit)
        .where(inArray(audit.action, ["refer", "end referrer", "reopen referrer", "referrer joined", "set cut", "remove payout", "tell referrer", "undo tell referrer"]))
        .orderBy(asc(audit.id)),
      db.select({ projectId: request.projectId }).from(request),
      db
        .select({ number: invoice.number, paise: invoice.totalPaise, issuedIso: invoice.issuedOn, clientId: project.clientId })
        .from(invoice)
        .innerJoin(project, eq(project.id, invoice.projectId))
        .where(and(eq(invoice.kind, "credit"), isNotNull(invoice.number)))
        .orderBy(desc(invoice.id)),
      db.select().from(referrerLink).where(isNull(referrerLink.revokedAt)).orderBy(asc(referrerLink.id)),
      db.select({ email: personTable.email, pass: personTable.pass }).from(personTable),
    ]);
    const own = await readCosts(db, invoices.filter(counts).map((i) => i.id));
    const paidOf = (projectId: string) => invoices.filter((i) => counts(i) && i.state === "paid" && i.project.id === projectId).reduce((n, i) => n + Math.max(0, cameIn(i) - (own.get(i.id) ?? []).reduce((m, c) => m + c.paise, 0)), 0);
    const jobs = await db.select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt }).from(outbox).where(inArray(outbox.kind, ["payout", "referral-share"]));
    const emailOf = (key: string): EmailState | null => {
      const job = jobs.find((j) => j.key === key);
      return job ? (job.deadAt ? "failed" : job.doneAt ? "sent" : "sending") : null;
    };
    const person = (id: string | null): Person | null => {
      const c = people.find((c) => c.id === id);
      return c ? { name: c.name, initials: c.initials } : null;
    };
    const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name ?? null;
    const requested = new Set(asked.map((a) => a.projectId));
    const undone = new Set(log.flatMap((a) => (a.action === "undo tell referrer" ? [num(a.after.auditId)] : [])));
    const usedCredits = new Set(rows.flatMap((r) => of(r.id).payouts.flatMap((p) => (p.method === "credit" ? [p.reference] : []))));

    const referred = projects.flatMap(({ p, clientName }) => {
      const referrerId = by.get(p.id);
      if (!referrerId) return [];
      const theirs = cuts(referrerId);
      const earnedPaise = of(referrerId).workings.reduce((n, w) => n + (w.projectId === p.id ? w.sharePaise : 0), 0);
      return [{ p, referrerId, shown: { id: p.id, clientId: p.clientId, clientName, name: p.name, summary: p.summary, createdIso: istDate(p.createdAt), tagged: p.referrerId !== null, icon: iconPath(p.icon), pct: cutOn(theirs, p.id, todayIso), earnedPaise } }];
    });

    /** Whose link a request came through: the first time it was tagged by hand says what it was before. */
    const linkOf = (p: typeof project.$inferSelect) => {
      if (p.sourceLabel !== "Referral" || !requested.has(p.id)) return null;
      const first = log.find((a) => a.action === "refer" && a.projectId === p.id);
      return first ? str(first.before.referrerId) : p.referrerId;
    };

    const referrers = rows.map((r): ReferrerRecord => {
      const ledger = of(r.id);
      const mine = log.filter((a) => a.after.referrerId === r.id || a.before.referrerId === r.id);
      const first = firstName(r.name);
      type Event = { at: Date; initials: string; text: string };
      const made = person(r.createdBy);
      const events: Event[] = [
        { at: r.createdAt, initials: made?.initials ?? initials(r.name), text: made ? `${made.name} added ${first}` : `${first} got a link` },
        ...projects.flatMap(({ p }) => (linkOf(p) === r.id ? [{ at: p.createdAt, initials: initials(r.name), text: `${p.name} came in through the link` }] : [])),
        ...mine.flatMap((a): Event[] => {
          const by = person(a.crewId);
          const who = by?.name ?? "Someone";
          const said = (text: string) => [{ at: a.at, initials: by?.initials ?? "", text: `${who} ${text}` }];
          const what = projects.find(({ p }) => p.id === (a.projectId ?? str(a.after.about)))?.p.name ?? "a request";
          if (a.action === "refer") return said(a.after.referrerId === r.id ? `tagged ${what} to ${first}` : `took ${what} off ${first}`);
          if (a.action === "referrer joined") return [{ at: a.at, initials: initials(r.name), text: `${first} joined` }];
          if (a.action === "set cut") return said(`set ${first}'s cut of ${what} to ${num(a.after.pct)}%`);
          if (a.action === "end referrer") return said("ended it");
          if (a.action === "reopen referrer") return said("started it again");
          if (a.action === "remove payout") return said(`removed the payout of ${formatRupees(num(a.before.paise) ?? 0)}`);
          if (a.action === "tell referrer" && !undone.has(a.id)) return said(`emailed ${first} what they've earned`);
          return [];
        }),
        ...ledger.payouts.map((p) => {
          const by = person(p.recordedBy);
          return { at: p.at, initials: by?.initials ?? "", text: p.method === "credit" ? `${by?.name ?? "Someone"} gave ${formatRupees(p.paise)} credit, ${p.reference}` : `${by?.name ?? "Someone"} paid ${formatRupees(p.paise)} by ${p.method === "bank" ? "bank transfer" : methodLabel[p.method]}` };
        }),
        // noon in India, so a day's payment sits among that day's other lines
        ...ledger.workings.flatMap((w) => (w.paidIso ? [{ at: new Date(`${w.paidIso}T12:00:00+05:30`), initials: initials(w.clientName), text: `${w.clientName} paid ${w.number}, ${formatRupees(w.sharePaise)} earned` }] : [])),
      ];
      const activity = events
        .map((e, n) => ({ ...e, n }))
        .sort((a, b) => b.at.getTime() - a.at.getTime() || b.n - a.n)
        .map((e): ActivityEntry => ({ initials: e.initials, text: e.text, whenIso: istDate(e.at) }));
      const link = links.findLast((l) => l.referrerId === r.id && !l.usedAt && l.expiresAt > now);
      const joined = links.findLast((l) => l.referrerId === r.id && l.usedAt);
      const clash = link?.claimedEmail ? rows.find((o) => o.id !== r.id && o.email?.toLowerCase() === link.claimedEmail) : undefined;
      const told = mine.findLast((a) => a.action === "tell referrer" && !undone.has(a.id));
      return {
        id: r.id,
        name: r.name,
        email: r.email ?? "",
        clientId: r.clientId,
        clientName: clientName(r.clientId),
        takes: r.takes,
        note: r.note,
        createdIso: istDate(r.createdAt),
        endedIso: r.endedAt ? istDate(r.endedAt) : null,
        pass: faces.find((f) => f.email === r.email?.toLowerCase())?.pass ?? null,
        link: !r.email && !r.endedAt && link ? { untilIso: istDate(link.expiresAt), clash: clash?.name ?? null } : null,
        joinedIso: r.email && joined?.usedAt ? istDate(joined.usedAt) : null,
        projects: referred.filter((x) => x.referrerId === r.id).map((x) => x.shown),
        workings: ledger.workings,
        payouts: ledger.payouts.map((p): PayoutRecord => ({ id: p.id, paise: p.paise, method: p.method, reference: p.reference, onIso: p.onIso, by: person(p.recordedBy), email: emailOf(payoutKey(p.id)) })),
        credits: r.clientId ? creditNotes.flatMap((c) => (c.clientId === r.clientId && c.number && c.paise && c.issuedIso && !usedCredits.has(c.number) ? [{ number: c.number, paise: c.paise, issuedIso: c.issuedIso }] : [])) : [],
        told: told ? { id: told.id, onIso: istDate(told.at), email: emailOf(shareKey(told.id)) } : null,
        activity,
      };
    });

    return {
      referrers,
      linkable: projects
        .map(({ p, clientName }): Linkable => {
          const theirs = by.get(p.id);
          return { id: p.id, name: p.name, clientId: p.clientId, clientName, icon: iconPath(p.icon), sentBy: theirs ? { id: theirs, name: rows.find((r) => r.id === theirs)?.name ?? "" } : null, paidPaise: paidOf(p.id) };
        })
        .reverse(),
    };
  });
});

/** An invoice's outside costs, and the referrer who earns on it, if there is one. */
export const loadInvoiceReferral = Effect.fn("loadInvoiceReferral")(function* (i: InvoiceRecord) {
  const { use } = yield* Db;
  return yield* use(async (db) => {
    const costs = (await readCosts(db, [i.id])).get(i.id) ?? [];
    const projects = await readProjects(db, i.project.clientId);
    const credit = creditOf(projects.map(({ p }) => p)).get(i.project.id);
    const referrerId = credit?.referrerId;
    const cuts = referrerId ? (await readCuts(db, referrerId))(referrerId) : [];
    const [r] = referrerId ? await db.select({ id: referrer.id, name: referrer.name }).from(referrer).where(eq(referrer.id, referrerId)) : [];
    const working = workingOf(i, costs, (day) => cutOn(cuts, i.project.id, day), istDate(new Date()));
    // paid before the day it counts from: it is theirs, and earns nothing
    const before = working.paidIso !== null && credit?.from != null && working.paidIso < credit.from;
    return { costs, referrer: r ?? null, working: before ? { ...working, sharePaise: 0 } : working, before };
  });
});
export type InvoiceReferral = Effect.Success<ReturnType<typeof loadInvoiceReferral>>;

/** For the Source property: who the project is tagged to, and who it could be. */
export const loadSource = Effect.fn("loadSource")(function* (projectId: string) {
  const { use } = yield* Db;
  return yield* use(async (db) => {
    const [p] = await db.select({ clientId: project.clientId, referrerId: project.referrerId, email: client.contactEmail }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, projectId));
    if (!p) return null;
    const people = await db.select({ id: referrer.id, name: referrer.name, email: referrer.email, clientId: referrer.clientId, endedAt: referrer.endedAt }).from(referrer).orderBy(asc(referrer.name));
    const isTheirs = (r: (typeof people)[number]) => r.clientId === p.clientId || (r.email !== null && r.email.toLowerCase() === p.email?.toLowerCase());
    return {
      current: p.referrerId,
      // someone can't refer themselves, and one who has ended keeps what they have but gets nothing new
      referrers: people.filter((r) => r.id === p.referrerId || (!r.endedAt && !isTheirs(r))).map(({ id, name }) => ({ id, name })),
    };
  });
});

/** How many people referrers have asked us to add: the sidebar's count. */
export const countInvites = Effect.fn("countInvites")(function* () {
  const { use } = yield* Db;
  return yield* use(async (db) => {
    const [waiting] = await db.select({ n: sql<number>`count(*)::int` }).from(referralInvite).where(isNull(referralInvite.answer));
    return waiting?.n ?? 0;
  });
});

/** A referrer whose link still works. */
export const findReferrer = Effect.fn("findReferrer")(function* (id: string) {
  const { use } = yield* Db;
  const [r] = yield* use((db) => db.select({ id: referrer.id }).from(referrer).where(and(eq(referrer.id, id), isNull(referrer.endedAt))));
  return r ?? null;
});
