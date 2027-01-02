// Joining the crew. Someone in the crew makes an invite (Settings) and sends its link, /join/<token>. The person who
// opens it writes their name and email on the pass, which claims the invite, and a sign-in link goes to that email.
// Opening it proves the address is theirs, and that is when the crew row is made (lib/auth/auth.ts calls acceptClaim).
//
// So a link that leaks gives nobody access by itself, and what it can do is bounded: it works once, for a week, until
// someone revokes it or whoever sent it leaves the crew. Only the token's SHA-256 is stored.
import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "@/lib/db/db";
import { crew, crewInvite } from "@/lib/db/schema";
import { usual, type Ability } from "@/lib/crew/access";
import { isStyle } from "@/lib/crew/pass";
import { initials, slug } from "@/lib/requests/save";

export const INVITE_DAYS = 7;
export const NAME_MAX = 40;
export const TITLE_MAX = 32;
export const CITY_MAX = 24;

/** What Better Auth will accept as an email (zod's rule), so nothing is claimed that the link can't be sent to. */
const EMAIL = /^(?!\.)(?!.*\.\.)([a-z0-9_'+\-.]*)[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
/** One line, no control characters, single spaces. */
const tidy = (s: string, max: number) =>
  s
    .normalize("NFC")
    // the two joiners stay: names in Hindi, Persian and others are spelt with them
    .replace(/(?:(?![\u200c\u200d])[\p{C}\s])+/gu, " ")
    .trim()
    .slice(0, max)
    .trim();

/** An invite that can still be used: not used, not revoked, not run out, and its sender is still in the crew. */
const isOpen = (now: Date) => and(isNull(crewInvite.usedAt), isNull(crewInvite.revokedAt), gt(crewInvite.expiresAt, now), isNotNull(crew.email), eq(crew.role, "admin"));

/** Make an invite as `by`. The token is returned this once; it can't be read back. */
export async function createInvite(db: Database, by: string, title: string, can: readonly Ability[] = usual, now = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000);
  await db.insert(crewInvite).values({ tokenHash: hash(token), title: tidy(title, TITLE_MAX) || null, invitedBy: by, can: [...can], createdAt: now, expiresAt });
  return { token, expiresAt };
}

/** Stop an invite that hasn't been used. False when it was too late: used, or stopped already. */
export async function revokeInvite(db: Database, id: number, now = new Date()): Promise<boolean> {
  const stopped = await db
    .update(crewInvite)
    .set({ revokedAt: now })
    .where(and(eq(crewInvite.id, id), isNull(crewInvite.usedAt), isNull(crewInvite.revokedAt)))
    .returning({ id: crewInvite.id });
  return stopped.length > 0;
}

export type OpenInvite = { title: string | null; invitedBy: string; expiresAt: Date };

/** The invite behind a link, while it can still be used; null whatever the reason it can't. */
export async function findInvite(db: Database, token: string, now = new Date()): Promise<OpenInvite | null> {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const [row] = await db
    .select({ title: crewInvite.title, invitedBy: crew.name, expiresAt: crewInvite.expiresAt })
    .from(crewInvite)
    .innerJoin(crew, eq(crew.id, crewInvite.invitedBy))
    .where(and(eq(crewInvite.tokenHash, hash(token)), isOpen(now)));
  return row ?? null;
}

export type ClaimResult = "claimed" | "name" | "email" | "crew" | "closed";

/** What someone writes on their pass. `pass` is the card they picked, "black". */
export type Claim = { name: string; email: string; title?: string; city?: string; pass?: string };

/** Write the pass's details on the invite. Again corrects them, until the emailed link is opened. */
export async function claimInvite(db: Database, token: string, given: Claim, now = new Date()): Promise<ClaimResult> {
  const name = tidy(given.name, NAME_MAX);
  const email = given.email.trim().toLowerCase();
  if (!/[^\s\u200c\u200d]/u.test(name)) return "name";
  if (email.length > 254 || !EMAIL.test(email)) return "email";
  if (!(await findInvite(db, token, now))) return "closed";
  const [member] = await db.select({ id: crew.id }).from(crew).where(sql`lower(${crew.email}) = ${email}`);
  if (member) return "crew";
  const claimed = await db
    .update(crewInvite)
    .set({
      claimedName: name,
      claimedEmail: email,
      claimedTitle: tidy(given.title ?? "", TITLE_MAX) || null,
      claimedCity: tidy(given.city ?? "", CITY_MAX) || null,
      claimedPass: isStyle(given.pass) ? given.pass : null,
    })
    .where(and(eq(crewInvite.tokenHash, hash(token)), isNull(crewInvite.usedAt), isNull(crewInvite.revokedAt)))
    .returning({ id: crewInvite.id });
  return claimed.length ? "claimed" : "closed";
}

const claimFor = (email: string, now: Date) => and(eq(crewInvite.claimedEmail, email.trim().toLowerCase()), isOpen(now));

/** The open invite `email` has claimed, or null. */
export async function openClaim(db: Database, email: string, now = new Date()): Promise<{ name: string } | null> {
  const [row] = await db
    .select({ name: crewInvite.claimedName })
    .from(crewInvite)
    .innerJoin(crew, eq(crew.id, crewInvite.invitedBy))
    .where(claimFor(email, now))
    .limit(1);
  return row?.name ? { name: row.name } : null;
}

/**
 * Make `email` crew from the invite it claimed, and use the invite up. Does nothing without an open claim, or when the
 * address is crew already. Only call it once the address is proven.
 */
export async function acceptClaim(db: Database, email: string, now = new Date()): Promise<void> {
  const address = email.trim().toLowerCase();
  await db.transaction(async (tx) => {
    // one at a time, so two people with one first name can't both be given the same id
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('crew-id'))`);
    const [invite] = await tx
      .select({ id: crewInvite.id, name: crewInvite.claimedName, title: crewInvite.claimedTitle, city: crewInvite.claimedCity, pass: crewInvite.claimedPass, can: crewInvite.can })
      .from(crewInvite)
      .innerJoin(crew, eq(crew.id, crewInvite.invitedBy))
      .where(claimFor(address, now))
      .orderBy(desc(crewInvite.id))
      .limit(1)
      .for("update", { of: crewInvite });
    if (!invite?.name) return;
    const [member] = await tx.select({ id: crew.id }).from(crew).where(sql`lower(${crew.email}) = ${address}`);
    if (member) return;
    const theirs = { name: invite.name, initials: initials(invite.name), email: address, title: invite.title, city: invite.city, pass: invite.pass, can: invite.can };
    // someone already listed without an account, like a person on /people, takes their own row rather than a second one
    const same = (column: typeof crew.name | typeof crew.siteName) => sql`lower(${column}) = ${theirs.name.toLowerCase()}`;
    const [waiting] = await tx
      .update(crew)
      .set(theirs)
      .where(eq(crew.id, tx.select({ id: crew.id }).from(crew).where(and(isNull(crew.email), isNull(crew.removedAt), eq(crew.role, "member"), or(same(crew.name), same(crew.siteName)))).orderBy(asc(crew.id)).limit(1)))
      .returning({ id: crew.id });
    const base = slug(invite.name.split(" ")[0] ?? "") || "crew";
    let id = waiting?.id ?? base;
    if (!waiting) {
      const taken = new Set((await tx.select({ id: crew.id }).from(crew).where(or(eq(crew.id, base), like(crew.id, `${base}-%`)))).map((r) => r.id));
      for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
      await tx.insert(crew).values({ id, ...theirs, role: "member" });
    }
    await tx.update(crewInvite).set({ usedAt: now, crewId: id }).where(eq(crewInvite.id, invite.id));
    // any other invite they had filled in closes too: left open, it would let them back in after being removed
    await tx
      .update(crewInvite)
      .set({ revokedAt: now })
      .where(and(eq(crewInvite.claimedEmail, address), isNull(crewInvite.usedAt), isNull(crewInvite.revokedAt)));
  });
}

export type MemberPass = { title: string | null; city: string | null; pass: string | null; email: string | null; invitedBy: string | null; joinedAt: Date | null };

/** A crew member's pass, with who invited them and when; the founders have neither. */
export async function passOf(db: Database, crewId: string): Promise<MemberPass | null> {
  const inviter = alias(crew, "inviter");
  const [row] = await db
    .select({ title: crew.title, city: crew.city, pass: crew.pass, email: crew.email, invitedBy: inviter.name, joinedAt: crewInvite.usedAt })
    .from(crew)
    .leftJoin(crewInvite, eq(crewInvite.crewId, crew.id))
    .leftJoin(inviter, eq(inviter.id, crewInvite.invitedBy))
    .where(eq(crew.id, crewId))
    .limit(1);
  return row ?? null;
}

export type Pending = { id: number; title: string | null; invitedBy: string; expiresAt: Date; claimedName: string | null; claimedEmail: string | null };

/** The invites still out, newest first. */
export async function pendingInvites(db: Database, now = new Date()): Promise<Pending[]> {
  return db
    .select({
      id: crewInvite.id,
      title: crewInvite.title,
      invitedBy: crew.name,
      expiresAt: crewInvite.expiresAt,
      claimedName: crewInvite.claimedName,
      claimedEmail: crewInvite.claimedEmail,
    })
    .from(crewInvite)
    .innerJoin(crew, eq(crew.id, crewInvite.invitedBy))
    .where(isOpen(now))
    .orderBy(desc(crewInvite.id));
}
