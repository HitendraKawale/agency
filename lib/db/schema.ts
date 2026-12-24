// The platform's tables (M1). Drizzle reads this file to write the migrations in lib/db/migrations
// (`pnpm db:generate`); nothing else changes the database's shape. Money is integer paise; dates a person
// reads on the India calendar are `date` columns, moments are `timestamptz`.
//
// A Pipeline project's step is never stored: it is worked out from the record (lib/db/pipeline.ts). In
// this slice a project is a Request unless it has been paused or closed; proposals (M2) and work (M3)
// add the other steps.
import { sql } from "drizzle-orm";
import { bigint, boolean, date, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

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
    projectId: text()
      .notNull()
      .references(() => project.id),
  },
  (t) => [index("request_unmailed").on(t.id).where(sql`${t.mailedAt} is null`)],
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
 * Who changed what, one row per edit from /admin: the crew member, the project, the action and the fields
 * before and after. Written in the same transaction as the change. `pnpm blank audit` reads it.
 */
export const audit = pgTable(
  "audit",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: at("at").notNull().defaultNow(),
    crewId: text()
      .notNull()
      .references(() => crew.id),
    projectId: text()
      .notNull()
      .references(() => project.id),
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
