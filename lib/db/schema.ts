// The platform's tables (M1). Drizzle reads this file to write the migrations in lib/db/migrations
// (`pnpm db:generate`); nothing else changes the database's shape. Money is integer paise; dates a person
// reads on the India calendar are `date` columns, moments are `timestamptz`.
//
// A Pipeline project's step is never stored: it is worked out from the record (lib/db/pipeline.ts): its
// proposal's versions, the client's messages and the acceptance, or that it was paused or closed. Work (M3)
// adds the step after Accepted.
import { sql } from "drizzle-orm";
import { bigint, boolean, check, customType, date, index, integer, jsonb, pgTable, text, timestamp, unique, type AnyPgColumn } from "drizzle-orm/pg-core";
import { abilities, roles } from "@/lib/crew/access";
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
  /** an admin may do everything and decides what each member may (lib/crew/access.ts) */
  role: text({ enum: roles }).notNull().default("member"),
  /** a member's abilities; an admin has them all, so theirs is not read */
  can: text({ enum: abilities }).array().notNull().default(sql`'{projects}'::text[]`),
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
    /** goes up by one with every edit; an edit made against an older rev is refused (lib/projects/edit.ts) */
    rev: integer().notNull().default(0),
    /**
     * When the crew opened this project to its client in /c; null while it is crew-only. The client's contact
     * email signs in only while one of their projects is shared, and sees only the shared ones, since anyone can
     * file a /contact request under a client's address (lib/auth/auth.ts, lib/db/portal.ts).
     */
    sharedAt: at("shared_at"),
  },
  (t) => [index("project_client").on(t.clientId)],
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
    /** what the client is after; null on the crew's */
    kind: text({ enum: ["question", "changes"] }),
    /** the part of the proposal the client's message is about, "Dates" */
    anchor: text(),
    body: text().notNull(),
    at: at("at").notNull().defaultNow(),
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
