// The platform's tables (M1). Drizzle reads this file to write the migrations in lib/db/migrations
// (`pnpm db:generate`); nothing else changes the database's shape. Money is integer paise; dates a person
// reads on the India calendar are `date` columns, moments are `timestamptz`.
//
// A Pipeline project's step is never stored: it is worked out from the record (lib/db/pipeline.ts): its
// proposal's versions, the client's messages and the acceptance, or that it was paused or closed. Work (M3)
// adds the step after Accepted.
import { sql } from "drizzle-orm";
import { bigint, boolean, check, customType, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, type AnyPgColumn } from "drizzle-orm/pg-core";
import { abilities, roles } from "@/lib/crew/access";
import { groups } from "@/content/people";
import type { SiteLinks } from "@/lib/crew/site-page";
import type { InvoiceLine, SheetFacts } from "@/lib/invoices/sheet";
import type { PaymentMethod } from "@/lib/invoices/status";
import type { Content } from "@/lib/proposals/content";

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** a file's bytes */
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** The people who run the agency. Whoever signs in with a crew row's email is that crew member (lib/auth). The
 * addresses are set with `blank crew email`, not in a migration, because the repo is public. Stored lowercase. */
export const crew = pgTable("crew", {
  id: text().primaryKey(),
  name: text().notNull(),
  initials: text().notNull(),
  email: text().unique(),
  /** what they do and where from, as they wrote it on their pass */
  title: text(),
  city: text(),
  /** the card they picked, "black" (lib/crew/pass.ts); null picks one from their name */
  pass: text(),
  /** their card at rest as a picture, for the signature on the emails they send (lib/crew/card.ts); null until their browser has drawn it */
  card: text().references(() => card.hash),
  /** an admin may do everything and decides what each member may (lib/crew/access.ts) */
  role: text({ enum: roles }).notNull().default("member"),
  /** a member's abilities; an admin has them all, so theirs is not read */
  can: text({ enum: abilities }).array().notNull().default(sql`'{projects}'::text[]`),
  /** what /people says about them (lib/crew/site-page.ts): their name there, which may not be the card's, what they do and where they are listed */
  siteName: text(),
  siteRole: text(),
  siteGroup: text({ enum: groups }),
  siteLinks: jsonb().$type<SiteLinks>().notNull().default({}),
  portrait: text().references(() => portrait.hash),
  /** where the face is in the portrait for a small circle, a CSS `transform-origin`: "60% 66%" */
  face: text(),
  /** since when they are on /people; null is not there */
  listedAt: at("listed_at"),
  /** when an admin removed them. The row stays, since projects, replies and the audit name it; it has no email, so nobody signs in as it */
  removedAt: at("removed_at"),
});

/**
 * An invite to join the crew (lib/crew/invites.ts). The link carries a random token and only its hash is kept, so
 * the table can't be turned back into links. Whoever opens it claims it with a name and an email; they are crew only
 * once a sign-in link sent to that email has been opened, which is when `used_at` and `crew_id` are set.
 */
export const crewInvite = pgTable(
  "crew_invite",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    tokenHash: text().notNull().unique(),
    title: text(),
    invitedBy: text()
      .notNull()
      .references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    expiresAt: at("expires_at").notNull(),
    revokedAt: at("revoked_at"),
    /** the name and lowercase address given on the pass; they can be corrected until it is used */
    /** the abilities whoever joins starts with */
    can: text({ enum: abilities }).array().notNull().default(sql`'{projects}'::text[]`),
    claimedName: text(),
    claimedTitle: text(),
    claimedCity: text(),
    claimedPass: text(),
    claimedEmail: text(),
    usedAt: at("used_at"),
    crewId: text().references(() => crew.id),
  },
  (t) => [index("crew_invite_claimed_email").on(t.claimedEmail)],
);

/** A company or person we work for, or might. `id` is the slug in /admin/clients/<id>. */
export const client = pgTable(
  "client",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    contactName: text().notNull(),
    contactRole: text(),
    contactEmail: text(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("client_contact_email").on(sql`lower(${t.contactEmail})`)],
);

/**
 * A project's icon, kept by the SHA-256 of its PNG (lib/icons/store.ts): `png` is a 128px square,
 * `mail` an 80px one with its corners already rounded, since Outlook ignores CSS corners. `/icons/<hash>.png` serves
 * them; the hash is the address, so nobody can list our clients by guessing.
 */
export const icon = pgTable("icon", {
  hash: text().primaryKey(),
  png: bytea().notNull(),
  mail: bytea().notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
});

/**
 * A crew card at rest as a 144 by 204 PNG, kept by its SHA-256 like an icon (lib/crew/card.ts). Emails sign with it
 * (`/cards/<hash>.png`), so a card changed later leaves the old picture on emails already sent.
 */
export const card = pgTable("card", {
  hash: text().primaryKey(),
  png: bytea().notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** A crew member's picture on /people and in projects: a 596 by 684 black and white WebP, kept by its SHA-256 (`/portraits/<hash>.webp`, lib/crew/portrait.ts). */
export const portrait = pgTable("portrait", {
  hash: text().primaryKey(),
  webp: bytea().notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** One piece of work for a client, from the first request on: a Pipeline row. */
export const project = pgTable(
  "project",
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => client.id),
    name: text().notNull(),
    summary: text().notNull(),
    description: text(),
    /** null until someone in the crew takes it */
    ownerId: text().references(() => crew.id),
    /** who has the next move */
    ball: text({ enum: ["us", "client"] }).notNull(),
    sourceLabel: text().notNull(),
    referrer: text(),
    /** excluding GST; null before a proposal prices it */
    valuePaise: bigint({ mode: "number" }),
    /** the next deadline, `YYYY-MM-DD` in India */
    dueOn: date({ mode: "string" }).notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    pausedAt: at("paused_at"),
    closedAt: at("closed_at"),
    /** the crew deleted it: only the Deleted filter shows it, until it is restored or erased (lib/projects/erase.ts) */
    deletedAt: at("deleted_at"),
    /** goes up by one with every edit; an edit made against an older rev is refused (lib/projects/edit.ts) */
    rev: integer().notNull().default(0),
    /**
     * When the crew opened this project to its client in /c; null while it is crew-only. The client's contact
     * email signs in only while one of their projects is shared, and sees only the shared ones, since anyone can
     * file a /contact request under a client's address (lib/auth/auth.ts, lib/db/portal.ts).
     */
    sharedAt: at("shared_at"),
    /** when work began: a signed project is Accepted until then, and Active after */
    startedAt: at("started_at"),
    /** the day it went live, `YYYY-MM-DD` in India; monthly costs run from it */
    launchedOn: date({ mode: "string" }),
    /**
     * Since when the next move has been the client's; null while it is ours. The 30 and 90 day clock counts from here
     * (lib/chase), so everything that sets `ball` sets this too.
     */
    waitingSince: at("waiting_since"),
    /** no automatic pause or close while this is set */
    heldAt: at("held_at"),
    /** whose link or word brought it; `referrer` keeps the name as it was given */
    referrerId: text().references((): AnyPgColumn => referrer.id),
    /**
     * How far a referrer's credit goes (`creditOf`, lib/referrals/share.ts). With `referrer_id`: 'client' covers what this client
     * asks for later too, 'project' only this one. Without it: 'client' follows an earlier project of theirs, 'none' was taken
     * off by hand and follows nothing.
     */
    referralScope: text({ enum: ["client", "project", "none"] }).notNull().default("client"),
    /** only invoices paid from this day count for the referrer; null counts them all */
    creditedFrom: date({ mode: "string" }),
    /** its icon (`icon.hash`); null draws the neutral tile */
    icon: text().references(() => icon.hash),
    /** where the icon came from, as R9 says it: a domain ("lumenclinics.in"), or who uploaded it ("uploaded by Aryan") */
    iconSource: text(),
    /** where the site can be seen, as its Site page links to it; https */
    siteUrl: text(),
    /** how soon the crew should get to it. Ours alone: no page of the client's says it */
    urgency: text({ enum: ["urgent", "high", "normal", "low"] }).notNull().default("normal"),
  },
  (t) => [index("project_client").on(t.clientId), index("project_referrer").on(t.referrerId)],
);

/** What happened on a project, newest shown first: the peek's and the Client page's activity. */
export const activity = pgTable(
  "activity",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    /** the avatar's letters */
    initials: text().notNull(),
    text: text().notNull(),
    quote: text(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("activity_project_at").on(t.projectId, t.at)],
);

/**
 * Someone the client's contact added to a project from /c (lib/projects/people.ts). While the project is shared they sign in
 * and do everything the contact can, and every email about the project copies them in; the contact stays on `client`.
 * Taking someone off sets `removed_at`, which locks them out on their next request. The address is lowercase.
 */
export const projectPerson = pgTable(
  "project_person",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    email: text().notNull(),
    name: text().notNull(),
    /** the address of whoever added them, the contact at the time */
    addedBy: text().notNull(),
    addedAt: at("added_at").notNull().defaultNow(),
    removedAt: at("removed_at"),
  },
  (t) => [index("project_person_email").on(t.email).where(sql`${t.removedAt} is null`), index("project_person_project").on(t.projectId)],
);

/**
 * A project request from /contact, as it was sent. `idem` is the visit id plus a hash of the answers, so a
 * double tap or a retried send saves one request. `mailed_at` is when a digest included it.
 */
export const request = pgTable(
  "request",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    idem: text().unique(),
    name: text().notNull(),
    email: text().notNull(),
    company: text().notNull(),
    details: text().notNull(),
    /** the Concierge's lines this visitor saw, by moment */
    lines: jsonb().$type<Record<string, string>>().notNull().default({}),
    origin: text().notNull(),
    country: text().notNull(),
    at: at("at").notNull().defaultNow(),
    mailedAt: at("mailed_at"),
    /** when the crew marked it spam: its project then leaves the Pipeline and the digest; null puts it back */
    spamAt: at("spam_at"),
    /** when the client named the project it became, from the link a returning client is emailed (lib/requests/choose.ts); the link works once */
    chosenAt: at("chosen_at"),
    /** the day we told them they would hear from us, `YYYY-MM-DD` in India (lib/requests/promise.ts); null when we told them nothing (older ones, imports) */
    answerBy: date({ mode: "string" }),
    /** who in the crew opened it in the Inbox first, and when: the request's own page says so (lib/requests/follow.ts) */
    openedAt: at("opened_at"),
    openedBy: text().references(() => crew.id),
    projectId: text()
      .notNull()
      .references(() => project.id),
  },
  (t) => [index("request_unmailed").on(t.id).where(sql`${t.mailedAt} is null`)],
);

/**
 * What a client and the crew write to each other about a project. The crew's (`crew_id`) are replies, each written
 * with the outbox job that emails it (`reply:<id>`, lib/jobs/reply.ts): whether it went is the job's state, not
 * stored here, and Undo deletes the row before the email goes. The client's (`client_name`) come from their
 * proposal in /c: a question, or a request for changes, which puts the project In revision.
 */
export const message = pgTable(
  "message",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    /** who in the crew wrote it; null on the client's */
    crewId: text().references(() => crew.id),
    /** the client's contact as they were called when they wrote it; null on the crew's */
    clientName: text(),
    /**
     * what the client is after: about the proposal a question or changes, once work has started a message, or a /contact
     * request they added to this project from the returning-client link (lib/requests/choose.ts); null on the crew's
     */
    kind: text({ enum: ["question", "changes", "message", "request"] }),
    /** what the client's message is about: a part of the proposal ("Dates"), a phase, an update */
    anchor: text(),
    body: text().notNull(),
    at: at("at").notNull().defaultNow(),
    /** the client's message this one of ours answers; null answers everything they wrote before it (lib/projects/desk-load.ts) */
    answers: bigint({ mode: "number" }).references((): AnyPgColumn => message.id),
    /** the client says something is broken, which the Site page lists until we say it is mended */
    broken: boolean().notNull().default(false),
    /** and nobody can use the site because of it, which gets it the sooner answer (lib/requests/promise.ts) */
    blocking: boolean().notNull().default(false),
    fixedAt: at("fixed_at"),
    fixedBy: text().references(() => crew.id),
    /** what we changed, in our words, which the client reads with it */
    fixNote: text().notNull().default(""),
    /** when they said it works, or that it still doesn't, which is a new message of theirs */
    checkedAt: at("checked_at"),
  },
  (t) => [
    index("message_project_at").on(t.projectId, t.at),
    check("message_one_author", sql`(${t.crewId} is null) <> (${t.clientName} is null)`),
  ],
);

/**
 * A project's proposal: its number ("LC-02") and the draft being written, if there is one. What the client has is
 * in `proposal_version`. The draft is saved as it is typed, so `draft_rev` goes up by one each time and a save made
 * against an older one is refused (lib/proposals/write.ts).
 */
export const proposal = pgTable("proposal", {
  projectId: text()
    .primaryKey()
    .references(() => project.id),
  number: text().notNull().unique(),
  draft: jsonb().$type<Content>(),
  draftRev: integer().notNull().default(0),
  /** who saved the draft last, and when */
  draftBy: text().references(() => crew.id),
  draftAt: at("draft_at"),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** A version as it was sent. Never changed afterwards; Undo deletes it before its email goes. */
export const proposalVersion = pgTable(
  "proposal_version",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => proposal.projectId),
    version: integer().notNull(),
    content: jsonb().$type<Content>().notNull(),
    /** the fixed price and the date, out of `content`, for lists */
    totalPaise: bigint({ mode: "number" }).notNull(),
    validUntil: date({ mode: "string" }).notNull(),
    /** what the crew wrote above the facts in its email */
    note: text().notNull(),
    sentBy: text()
      .notNull()
      .references(() => crew.id),
    sentAt: at("sent_at").notNull().defaultNow(),
  },
  (t) => [unique("proposal_version_number").on(t.projectId, t.version)],
);

/** The client's signature on one version, once per project: what was agreed, by whom and when. Never changed. */
export const acceptance = pgTable("acceptance", {
  projectId: text()
    .primaryKey()
    .references(() => project.id),
  versionId: bigint({ mode: "number" })
    .notNull()
    .references(() => proposalVersion.id),
  /** the fixed price, or by the month */
  plan: text({ enum: ["fixed", "monthly"] }).notNull(),
  /** the fixed price, or the price of one month */
  pricePaise: bigint({ mode: "number" }).notNull(),
  signerName: text().notNull(),
  company: text().notNull(),
  poNumber: text(),
  /** the drawing as SVG path data in a 358 by 148 box */
  signature: text().notNull(),
  /** the address they were signed in with */
  email: text().notNull(),
  at: at("at").notNull().defaultNow(),
});

/**
 * What our invoices say about us, typed in Settings: one row, or none before anyone has. The bank details are only
 * ever here, because the repo is public. `rev` goes up with each save, and an invoice is refused if it was checked
 * against an older one (lib/invoices/write.ts).
 */
export const business = pgTable(
  "business",
  {
    id: integer().primaryKey().default(1),
    legalName: text().notNull(),
    tradingAs: text().notNull(),
    address: text().notNull(),
    phone: text().notNull(),
    email: text().notNull(),
    accountName: text().notNull(),
    bank: text().notNull(),
    account: text().notNull(),
    ifsc: text().notNull(),
    upi: text().notNull(),
    /** how many days after it is issued an invoice is due, on new drafts */
    dueDays: integer().notNull().default(7),
    /** the first number to give in the financial year starting `start_year`, when earlier ones were issued by hand */
    startSeq: integer().notNull().default(1),
    startYear: integer(),
    rev: integer().notNull().default(0),
    updatedBy: text().references(() => crew.id),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [check("business_one_row", sql`${t.id} = 1`)],
);

/** Who a client's invoices are made out to. Null fields are still to be asked for. */
export const billing = pgTable("billing", {
  clientId: text()
    .primaryKey()
    .references(() => client.id),
  /** the legal name on the invoice */
  name: text(),
  address: text(),
  /** where invoices are emailed; their contact's address when null */
  email: text(),
  gstin: text(),
  /** what they call us in their books, printed when they gave one */
  vendorCode: text(),
  /** the percent they hold back as TDS; 0 is none, null is not known yet */
  tdsPct: integer(),
  rev: integer().notNull().default(0),
  /** null when the client changed it themselves in /c, or it came from their signature */
  updatedBy: text().references(() => crew.id),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/**
 * An invoice, or a credit note against one. A draft can be edited and deleted; issuing it gives it the next number of
 * its financial year, freezes what it says in `facts` and keeps the PDF as it was sent. An issued one is never changed
 * or deleted: a mistake gets a credit note. Whether it is paid is worked out (lib/invoices/status.ts), not stored.
 */
export const invoice = pgTable(
  "invoice",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    kind: text({ enum: ["invoice", "credit"] }).notNull(),
    /** the invoice a credit note is against */
    againstId: bigint({ mode: "number" }).references((): AnyPgColumn => invoice.id),
    /** what it bills, in a word: "Design sign-off", "Month 2" */
    title: text().notNull(),
    lines: jsonb().$type<InvoiceLine[]>().notNull(),
    /** the proposal's payment it bills, by its id there, or `month:2` on a monthly plan; null when typed by hand */
    paymentId: text(),
    note: text().notNull().default(""),
    poNumber: text(),
    dueDays: integer().notNull(),
    rev: integer().notNull().default(0),
    /** null when the client's signature made it */
    createdBy: text().references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),

    // null until it is issued, then never changed
    number: text().unique(),
    /** the April its financial year starts in, 2026 for 2026-27 */
    year: integer(),
    seq: integer(),
    issuedOn: date({ mode: "string" }),
    dueOn: date({ mode: "string" }),
    issuedAt: at("issued_at"),
    issuedBy: text().references(() => crew.id),
    totalPaise: bigint({ mode: "number" }),
    facts: jsonb().$type<SheetFacts>(),
    pdf: bytea(),
  },
  (t) => [
    index("invoice_project").on(t.projectId),
    index("invoice_against").on(t.againstId),
    unique("invoice_series").on(t.kind, t.year, t.seq),
    check("invoice_issued_whole", sql`num_nonnulls(${t.number}, ${t.year}, ${t.seq}, ${t.issuedOn}, ${t.issuedAt}, ${t.issuedBy}, ${t.totalPaise}, ${t.facts}, ${t.pdf}) in (0, 9)`),
    check("invoice_credit_against", sql`(${t.kind} = 'credit') = (${t.againstId} is not null)`),
  ],
);

/** Money that came in for an invoice, typed in by the crew: what reached the bank, and the TDS they held back for it. */
export const payment = pgTable(
  "payment",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    invoiceId: bigint({ mode: "number" })
      .notNull()
      .references(() => invoice.id),
    receivedPaise: bigint({ mode: "number" }).notNull(),
    tdsPaise: bigint({ mode: "number" }).notNull(),
    receivedOn: date({ mode: "string" }).notNull(),
    method: text().$type<PaymentMethod>().notNull(),
    /** the bank's reference, the UTR */
    reference: text().notNull(),
    recordedBy: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("payment_invoice").on(t.invoiceId), check("payment_some", sql`${t.receivedPaise} >= 0 and ${t.tdsPaise} >= 0 and ${t.receivedPaise} + ${t.tdsPaise} > 0`)],
);

/**
 * A crew note on a project. Its own table, and only lib/inbox/load.ts reads it, for /admin: nothing that
 * serves /c may, so a note can't reach a client through a query that forgot a filter.
 */
export const note = pgTable(
  "note",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    body: text().notNull(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("note_project_at").on(t.projectId, t.at)],
);

/**
 * Work to do outside the database (an email, a call to another service), written in the same transaction
 * as the change that caused it and run by the drainer (lib/jobs/outbox.ts). `key` makes enqueueing
 * idempotent. A job is pending until `done_at`; after its last failed attempt it gets `dead_at` and
 * stays, so its key can't be enqueued again, until `blank redrive` sends it back.
 */
export const outbox = pgTable(
  "outbox",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    kind: text().notNull(),
    key: text().notNull().unique(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    runAfter: at("run_after").notNull().defaultNow(),
    attempts: integer().notNull().default(0),
    lastError: text(),
    /** a drainer has it until then; a crashed drainer's job is picked up again after this */
    lockedUntil: at("locked_until"),
    doneAt: at("done_at"),
    deadAt: at("dead_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("outbox_pending").on(t.runAfter).where(sql`${t.doneAt} is null and ${t.deadAt} is null`)],
);

/**
 * Who changed what, one row per edit from /admin: the crew member, the project (null when it was about a person, who is
 * then in `after.crewId`, or about our business details), the action and the fields before and after. Written in the same transaction as the change. `pnpm blank audit` reads it.
 */
export const audit = pgTable(
  "audit",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: at("at").notNull().defaultNow(),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    projectId: text().references(() => project.id),
    action: text().notNull(),
    before: jsonb().$type<Record<string, unknown>>().notNull(),
    after: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index("audit_project_at").on(t.projectId, t.at)],
);

// Better Auth's tables (lib/auth/auth.ts), its user, session, account, verification and rate limit models
// under our names. The adapter finds them by model name through the map in lib/auth/auth.ts; the columns
// are the ones Better Auth 1.7 expects (`npx auth generate` writes the same).

const updated = (name: string) =>
  at(name)
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Someone who has signed in. Only crew emails get a row until clients sign in (M2). */
export const authUser = pgTable("auth_user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  /** they give a code from an authenticator app after the link or GitHub (lib/auth/second-step.ts) */
  twoFactorEnabled: boolean().notNull().default(false),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: updated("updated_at"),
});

export const authSession = pgTable(
  "auth_session",
  {
    id: text().primaryKey(),
    expiresAt: at("expires_at").notNull(),
    token: text().notNull().unique(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: updated("updated_at"),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_session_user").on(t.userId)],
);

export const authAccount = pgTable(
  "auth_account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: updated("updated_at"),
  },
  (t) => [index("auth_account_user").on(t.userId)],
);

/** Sign-in links waiting to be used: `identifier` is the token, `value` the email. */
export const authVerification = pgTable(
  "auth_verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: updated("updated_at"),
  },
  (t) => [index("auth_verification_identifier").on(t.identifier)],
);

/** The passkeys crew sign in with: only the public half is here, the private one never leaves their device. */
export const authPasskey = pgTable(
  "auth_passkey",
  {
    id: text().primaryKey(),
    /** where it is kept, "Apple Passwords", when that is known */
    name: text(),
    publicKey: text().notNull(),
    userId: text()
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    credentialID: text().notNull().unique(),
    counter: bigint({ mode: "number" }).notNull(),
    deviceType: text().notNull(),
    backedUp: boolean().notNull(),
    transports: text(),
    aaguid: text(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("auth_passkey_user").on(t.userId)],
);

/** A person's authenticator app: its secret and the recovery codes left, both encrypted by Better Auth. */
export const authTwoFactor = pgTable("auth_two_factor", {
  id: text().primaryKey(),
  secret: text().notNull(),
  backupCodes: text().notNull(),
  userId: text()
    .notNull()
    .unique()
    .references(() => authUser.id, { onDelete: "cascade" }),
  /** false until they have typed a first code from it */
  verified: boolean().notNull().default(false),
  /** wrong codes in a row; ten lock it for fifteen minutes */
  failedVerificationCount: integer().notNull().default(0),
  lockedUntil: at("locked_until"),
});

/** Better Auth's request counts, kept here because a function instance's memory isn't shared. */
export const authRateLimit = pgTable("auth_rate_limit", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  /** milliseconds since the epoch */
  lastRequest: bigint({ mode: "number" }).notNull(),
});

/* ---- The work, once it is signed (lib/work) ---- */

/**
 * How far a phase of the signed proposal has got. The phase itself (its name, lines and agreed dates) stays in the
 * signed version's `content`; no row means it hasn't started.
 */
export const phaseProgress = pgTable(
  "phase_progress",
  {
    projectId: text()
      .notNull()
      .references(() => project.id),
    /** the phase's id in the signed `content` */
    phaseId: text().notNull(),
    startedAt: at("started_at"),
    /** the end as it stands now, when it has moved from the agreed one */
    movedTo: date({ mode: "string" }),
    /** when the crew asked the client to approve it; null again if they say something isn't right */
    askedAt: at("asked_at"),
    askedBy: text().references(() => crew.id),
    approvedAt: at("approved_at"),
    /** the client's contact as they were called then, or the crew member who took their word for it (`approved_crew`) */
    approvedBy: text(),
    approvedCrew: text().references(() => crew.id),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.phaseId] }), check("phase_approval_whole", sql`(${t.approvedAt} is null) = (${t.approvedBy} is null)`)],
);

/** Something the client owes us (a `needs` line of the signed proposal) that has arrived. No row means it hasn't. */
export const needReceived = pgTable(
  "need_received",
  {
    projectId: text()
      .notNull()
      .references(() => project.id),
    needId: text().notNull(),
    /** null when the client said so themselves */
    crewId: text().references(() => crew.id),
    /** where it is, or a word about it, from the client */
    note: text().notNull().default(""),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.needId] })],
);

/**
 * What the crew tells a client about the work, 280 characters at most. At risk and Late are emailed at once (`update:<id>`),
 * the rest in the Tuesday and Friday digest. Undo deletes it before that.
 */
export const workUpdate = pgTable(
  "work_update",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    phaseId: text(),
    health: text({ enum: ["ontrack", "atrisk", "late"] }).notNull(),
    body: text().notNull(),
    /** the phase's new end, which At risk and Late have to give */
    movedTo: date({ mode: "string" }),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
    /** when an email with it went out */
    mailedAt: at("mailed_at"),
  },
  (t) => [index("work_update_project_at").on(t.projectId, t.at)],
);

/* ---- Changes to what was signed (lib/changes) ---- */

/**
 * Something outside the signed proposal, which only the crew can open. It is priced against the line that doesn't cover it
 * (`basis`), and work on it can't start before the client accepts. An accepted one is billed as `change:<id>`.
 */
export const change = pgTable(
  "change",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    /** the client's message it came from */
    messageId: bigint({ mode: "number" }).references(() => message.id),
    title: text().notNull(),
    /** what they get, and what we'll do meanwhile */
    body: text().notNull(),
    /** "Version 3, Booking flow: has English only" */
    basis: text().notNull(),
    pricePaise: bigint({ mode: "number" }).notNull(),
    /** how many days it moves the end of the work by */
    days: integer().notNull().default(0),
    rev: integer().notNull().default(0),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    /** when the price went to the client; a draft before that */
    pricedAt: at("priced_at"),
    pricedBy: text().references(() => crew.id),
    answer: text({ enum: ["accepted", "declined"] }),
    answeredAt: at("answered_at"),
    answeredBy: text(),
    /** we built it and they can try it: their yes is what sets `done_at`, and sending it back clears this */
    readyAt: at("ready_at"),
    readyBy: text().references(() => crew.id),
    doneAt: at("done_at"),
    /** whoever of the client's said it is right; null when we marked it done */
    doneBy: text(),
    withdrawnAt: at("withdrawn_at"),
  },
  (t) => [index("change_project").on(t.projectId), check("change_answer_whole", sql`num_nonnulls(${t.answer}, ${t.answeredAt}, ${t.answeredBy}) in (0, 3)`), check("change_price", sql`${t.pricePaise} >= 0`)],
);

/* ---- After launch (lib/handover, lib/costs) ---- */

/* ---- A project's own pages (lib/projects/desk-load.ts, desk-write.ts) ---- */

/** Who works on a project besides its owner, who leads it. */
export const projectCrew = pgTable(
  "project_crew",
  {
    projectId: text()
      .notNull()
      .references(() => project.id),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.crewId] })],
);

/** Something the work needs to hand: a link to the design file or the repository, or a file of ours. The crew's alone (lib/projects/links.ts). */
export const projectLink = pgTable(
  "project_link",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    label: text().notNull(),
    /** one of the two */
    url: text(),
    attachmentId: text().references(() => attachment.id),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
    /** taken off; kept, so it can be put back */
    removedAt: at("removed_at"),
  },
  (t) => [index("project_link_project").on(t.projectId)],
);

/** What the crew writes down about a project, in markdown, listed with its resources (lib/projects/docs.ts). Never read by a client's page. */
export const projectDoc = pgTable(
  "project_doc",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    /** empty until it is given one */
    title: text().notNull().default(""),
    body: text().notNull().default(""),
    /** up by one with every save */
    rev: integer().notNull().default(0),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedBy: text()
      .notNull()
      .references(() => crew.id),
    updatedAt: at("updated_at").notNull().defaultNow(),
    /** taken off; kept, so it can be put back */
    removedAt: at("removed_at"),
  },
  (t) => [index("project_doc_project").on(t.projectId)],
);

/** A stretch of days someone in the crew has on a project. What the client owes us is the signed proposal's `needs`. */
export const task = pgTable(
  "task",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    title: text().notNull(),
    startOn: date({ mode: "string" }).notNull(),
    endOn: date({ mode: "string" }).notNull(),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    /** taken off the calendar; kept, so it can be put back */
    removedAt: at("removed_at"),
    /** whoever did it said so; a day that has passed doesn't */
    doneAt: at("done_at"),
    doneBy: text().references(() => crew.id),
  },
  (t) => [index("task_project").on(t.projectId), check("task_days", sql`${t.endOn} >= ${t.startOn}`)],
);

/**
 * A photo, a voice note or a file sent with a message, or with something the client owed us. It is uploaded on its own first,
 * with neither, and one that is never sent is deleted a day later (lib/projects/files.ts).
 */
export const attachment = pgTable(
  "attachment",
  {
    /** unguessable, since it is in the file's address */
    id: text().primaryKey(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    messageId: bigint({ mode: "number" }).references(() => message.id),
    needId: text(),
    /** the document it is shown in */
    docId: bigint({ mode: "number" }).references(() => projectDoc.id),
    name: text().notNull(),
    kind: text({ enum: ["image", "pdf", "voice", "file"] }).notNull(),
    type: text().notNull(),
    bytes: bytea().notNull(),
    /** a voice note's length, and its shape as 0 to 1 */
    seconds: integer(),
    peaks: jsonb().$type<number[]>(),
    /** who sent it: one of the crew, or someone of the client's by the name they went by */
    crewId: text().references(() => crew.id),
    clientName: text(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("attachment_project").on(t.projectId), index("attachment_message").on(t.messageId), check("attachment_one_author", sql`(${t.crewId} is null) <> (${t.clientName} is null)`)],
);

/** An emoji on a line of the history. Undoing what the line says takes them with it. */
export const reaction = pgTable(
  "reaction",
  {
    activityId: bigint({ mode: "number" })
      .notNull()
      .references(() => activity.id, { onDelete: "cascade" }),
    projectId: text()
      .notNull()
      .references(() => project.id),
    emoji: text().notNull(),
    /** a crew id, or someone of the client's as `client:` and their name */
    who: text().notNull(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.activityId, t.emoji, t.who] }), index("reaction_project").on(t.projectId)],
);

/** The client says they paid an invoice. Only a `payment` counts; this stops our reminders until we have looked. */
export const paymentClaim = pgTable(
  "payment_claim",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    invoiceId: bigint({ mode: "number" })
      .notNull()
      .references(() => invoice.id),
    reference: text().notNull().default(""),
    clientName: text().notNull(),
    at: at("at").notNull().defaultNow(),
    /** we looked and it isn't here yet */
    checkedAt: at("checked_at"),
    checkedBy: text().references(() => crew.id),
  },
  (t) => [index("payment_claim_project").on(t.projectId), index("payment_claim_invoice").on(t.invoiceId)],
);

/** A line of what a client pays each month once they are live: hosting, a database, domains. */
export const costLine = pgTable(
  "cost_line",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    label: text().notNull(),
    note: text().notNull().default(""),
    monthlyPaise: bigint({ mode: "number" }).notNull(),
    createdBy: text().references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    endedAt: at("ended_at"),
  },
  (t) => [index("cost_line_project").on(t.projectId), check("cost_line_some", sql`${t.monthlyPaise} >= 0`)],
);

/** Something we delivered, by its link: we keep no files ourselves yet. One that is changed or taken off ends (`ended_at`), as a cost line does. */
export const deliverable = pgTable(
  "deliverable",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: text()
      .notNull()
      .references(() => project.id),
    phaseId: text(),
    label: text().notNull(),
    url: text().notNull(),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
    endedAt: at("ended_at"),
  },
  (t) => [index("deliverable_project").on(t.projectId)],
);

/** The end of a project: the letter and what goes with it, and the words the client lets us quote. */
export const handover = pgTable("handover", {
  projectId: text()
    .primaryKey()
    .references(() => project.id),
  letter: text().notNull().default(""),
  docUrl: text(),
  sentAt: at("sent_at"),
  sentBy: text().references(() => crew.id),
  openedAt: at("opened_at"),
  /** the quote as it would be printed; approved by the client, or it is never used */
  quote: text().notNull().default(""),
  quoteName: text().notNull().default(""),
  quoteRole: text().notNull().default(""),
  quoteAskedAt: at("quote_asked_at"),
  quoteApprovedAt: at("quote_approved_at"),
  rev: integer().notNull().default(0),
});

/* ---- Referrals (lib/referrals) ---- */

/** Someone who brings us work. `id` is the slug of their link, /r/<id>. What they earn on each paid invoice is `referral_cut`. */
export const referrer = pgTable("referrer", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text(),
  /** when they are a client too, whose invoices a credit goes on */
  clientId: text().references(() => client.id),
  takes: text({ enum: ["credit", "upi"] }).notNull(),
  note: text().notNull().default(""),
  createdBy: text().references(() => crew.id),
  createdAt: at("created_at").notNull().defaultNow(),
  endedAt: at("ended_at"),
});

/**
 * A referrer's cut of one project in whole percent, from a day on. An invoice takes the cut of the day it was paid, so a new
 * one never changes what was earned before it (`cutOn`, lib/referrals/share.ts). A project with no row is 20%.
 */
export const referralCut = pgTable(
  "referral_cut",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    referrerId: text()
      .notNull()
      .references(() => referrer.id),
    projectId: text()
      .notNull()
      .references(() => project.id),
    pct: integer().notNull(),
    /** null is from the start */
    fromOn: date({ mode: "string" }),
    createdBy: text().references(() => crew.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("referral_cut_referrer").on(t.referrerId), check("referral_cut_pct", sql`${t.pct} between 0 and 100`)],
);

/**
 * The private link a referrer joins with, /refer/<token> (lib/referrals/join.ts). The token is this row's id, signed, so it
 * isn't kept anywhere and copying it again gives the same one. It works once, while the referrer has no email.
 */
export const referrerLink = pgTable(
  "referrer_link",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    referrerId: text()
      .notNull()
      .references(() => referrer.id),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    createdAt: at("created_at").notNull().defaultNow(),
    expiresAt: at("expires_at").notNull(),
    /** the lowercase address typed on it, until a code proves it */
    claimedEmail: text(),
    usedAt: at("used_at"),
    revokedAt: at("revoked_at"),
  },
  (t) => [index("referrer_link_referrer").on(t.referrerId)],
);

/** What an invoice cost us outside (hosting, licences, contractors), taken off before a referrer's share. */
export const outsideCost = pgTable(
  "outside_cost",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    invoiceId: bigint({ mode: "number" })
      .notNull()
      .references(() => invoice.id),
    label: text().notNull(),
    paise: bigint({ mode: "number" }).notNull(),
    createdBy: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("outside_cost_invoice").on(t.invoiceId), check("outside_cost_some", sql`${t.paise} > 0`)],
);

/** Money a referrer has had from us. What they are owed is worked out: earned less these. */
export const payout = pgTable(
  "payout",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    referrerId: text()
      .notNull()
      .references(() => referrer.id),
    paise: bigint({ mode: "number" }).notNull(),
    method: text({ enum: ["credit", "upi", "bank"] }).notNull(),
    /** the UTR, or the credit note's number */
    reference: text().notNull(),
    paidOn: date({ mode: "string" }).notNull(),
    recordedBy: text()
      .notNull()
      .references(() => crew.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("payout_referrer").on(t.referrerId), check("payout_some", sql`${t.paise} > 0`)],
);

/**
 * Someone a referrer wants to refer people too (lib/referrals/invite.ts). Nothing goes to them until the crew says yes,
 * which makes `referrer_id`'s row and emails them; a no is `answer` 'no' and only the referrer is told.
 */
export const referralInvite = pgTable(
  "referral_invite",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    invitedBy: text()
      .notNull()
      .references(() => referrer.id),
    name: text().notNull(),
    /** lowercase */
    email: text().notNull(),
    /** how the referrer knows them, for the crew */
    note: text().notNull().default(""),
    at: at("at").notNull().defaultNow(),
    answer: text({ enum: ["yes", "no"] }),
    answeredBy: text().references(() => crew.id),
    answeredAt: at("answered_at"),
    referrerId: text().references(() => referrer.id),
  },
  (t) => [index("referral_invite_by").on(t.invitedBy)],
);

/* ---- People outside the crew (lib/people) ---- */

/**
 * A photo someone gave for their card, kept by the SHA-256 of its JPEG like an icon (`/photos/<hash>.jpg`): 512px
 * square, and a 96px PNG with rounded corners for email (`/photos/<hash>.mail.png`).
 */
export const photo = pgTable("photo", {
  hash: text().primaryKey(),
  jpg: bytea().notNull(),
  mail: bytea().notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
});

/**
 * A client, someone added to a project, or a referrer, once they have signed in to /c: the name they go by, their
 * photo and their card. Keyed by their lowercase address, so someone who is both a client and a referrer has one
 * card. `welcomed_at` is when they shook hands at the end of their first visit (components/platform/sign-in).
 */
export const person = pgTable("person", {
  email: text().primaryKey(),
  name: text().notNull(),
  photo: text().references(() => photo.hash),
  /** the card they picked (lib/crew/pass.ts); null picks one from their name */
  pass: text(),
  welcomedAt: at("welcomed_at"),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/* ---- Running the agency ---- */

/** Someone who applied to work here (lib/applications). */
export const application = pgTable(
  "application",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    /** the visit and a hash of the answers, so a double tap saves one */
    idem: text().unique(),
    role: text().notNull(),
    name: text().notNull(),
    email: text().notNull(),
    links: text().notNull().default(""),
    body: text().notNull(),
    step: text({ enum: ["new", "talking", "offer", "closed"] }).notNull().default("new"),
    ownerId: text().references(() => crew.id),
    rev: integer().notNull().default(0),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("application_step").on(t.step)],
);
/** What the crew say about an application among themselves. */
export const applicationNote = pgTable(
  "application_note",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    applicationId: bigint({ mode: "number" })
      .notNull()
      .references(() => application.id),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    body: text().notNull(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("application_note_of").on(t.applicationId)],
);

/** A decision the crew wrote down, and why (lib/decisions). */
export const decision = pgTable("decision", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  title: text().notNull(),
  /** null when it is about the agency */
  projectId: text().references(() => project.id),
  context: text().notNull().default(""),
  decided: text().notNull().default(""),
  consequences: text().notNull().default(""),
  state: text({ enum: ["open", "decided", "replaced"] }).notNull().default("open"),
  replacedBy: bigint({ mode: "number" }).references((): AnyPgColumn => decision.id),
  rev: integer().notNull().default(0),
  crewId: text()
    .notNull()
    .references(() => crew.id),
  at: at("at").notNull().defaultNow(),
  decidedAt: at("decided_at"),
});
export const decisionComment = pgTable(
  "decision_comment",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    decisionId: bigint({ mode: "number" })
      .notNull()
      .references(() => decision.id),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    body: text().notNull(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("decision_comment_of").on(t.decisionId)],
);

/** An email to many (lib/broadcasts). One job for each person, `broadcast:<id>:<email hash>`, so none gets it twice. */
export const broadcast = pgTable("broadcast", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  subject: text().notNull().default(""),
  body: text().notNull().default(""),
  audience: text({ enum: ["clients", "referrers", "everyone"] }).notNull().default("clients"),
  rev: integer().notNull().default(0),
  createdBy: text()
    .notNull()
    .references(() => crew.id),
  createdAt: at("created_at").notNull().defaultNow(),
  sendAt: at("send_at"),
  sentAt: at("sent_at"),
  sentBy: text().references(() => crew.id),
});
/** Addresses that asked for no more broadcasts. Emails about their own project still go. Lowercase. */
export const unsubscribe = pgTable("unsubscribe", { email: text().primaryKey(), broadcastId: bigint({ mode: "number" }).references(() => broadcast.id), at: at("at").notNull().defaultNow() });

/** A post we mean to put up ourselves (lib/social): nothing posts for us. */
export const socialPost = pgTable("social_post", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  channel: text({ enum: ["linkedin", "x", "instagram"] }).notNull(),
  body: text().notNull().default(""),
  /** what it links to, before the UTM tags */
  link: text().notNull().default(""),
  state: text({ enum: ["drafted", "approved", "posted"] }).notNull().default("drafted"),
  goesOn: date({ mode: "string" }),
  postedUrl: text(),
  rev: integer().notNull().default(0),
  createdBy: text()
    .notNull()
    .references(() => crew.id),
  approvedBy: text().references(() => crew.id),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** What the tick found when it looked at a part of the system (lib/checks). Kept 90 days. */
export const checkRun = pgTable(
  "check_run",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    ok: boolean().notNull(),
    ms: integer().notNull(),
    detail: text(),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("check_run_name_at").on(t.name, t.at)],
);

/** What runs by itself and writes to clients. No row, or `on` false, and it doesn't: an admin turns each on in Settings (lib/automations). */
export const automation = pgTable("automation", {
  id: text({ enum: ["updates", "chase", "invoices", "costs", "returning"] }).primaryKey(),
  on: boolean().notNull().default(false),
  by: text().references(() => crew.id),
  at: at("at").notNull().defaultNow(),
});
