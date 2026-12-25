// What an admin does to someone in the crew: what they may do, signing them out, clearing how they sign in, removing them.
// Each is one transaction that checks the admin again under a lock, so two admins acting on each other at once can't leave
// the crew without one. Nobody does these to themselves, which also means there is always an admin left.
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { activity, audit, authAccount, authPasskey, authSession, authTwoFactor, authUser, crew, crewInvite, project } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { initials, type Tx } from "@/lib/requests/save";
import { abilities, type Ability, type Access, type Role } from "./access";
import type { PassStyle } from "./pass";

export type PeopleResult = "ok" | "refused";
type Person = typeof crew.$inferSelect;

const lock = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('crew-people'))`);
const current = async (tx: Tx, id: string): Promise<Person | undefined> => (await tx.select().from(crew).where(and(eq(crew.id, id), isNull(crew.removedAt))).for("update"))[0];
const note = (tx: Tx, by: Editor, about: string, action: string, before: Record<string, unknown>, after: Record<string, unknown>, at: Date) =>
  tx.insert(audit).values({ crewId: by.id, projectId: null, action, before, after: { crewId: about, ...after }, at });

/** Run `f` on person `id` when `by` is an admin and it is somebody else. */
async function onOther(db: Database, by: Editor, id: string, f: (tx: Tx, them: Person) => Promise<"refused" | void>): Promise<PeopleResult> {
  if (by.id === id) return "refused";
  return db.transaction(async (tx) => {
    await lock(tx);
    const me = await current(tx, by.id);
    const them = await current(tx, id);
    if (me?.role !== "admin" || !them) return "refused";
    return (await f(tx, them)) ?? "ok";
  });
}

/** Their Better Auth user, if they have ever signed in. */
async function userOf(tx: Tx, them: Person): Promise<string | null> {
  if (!them.email) return null;
  const [u] = await tx.select({ id: authUser.id }).from(authUser).where(sql`lower(${authUser.email}) = ${them.email.toLowerCase()}`);
  return u?.id ?? null;
}

export function setAccess(db: Database, input: { by: Editor; id: string; role: Role; can: readonly Ability[]; /** what the admin was looking at; refused when another admin has changed it since */ was?: Access; now?: Date }): Promise<PeopleResult> {
  const { by, id, role, was, now = new Date() } = input;
  const can = abilities.filter((a) => input.can.includes(a));
  const same = (a: Access, b: Access) => a.role === b.role && abilities.every((x) => a.can.includes(x) === b.can.includes(x));
  return onOther(db, by, id, async (tx, them) => {
    if (same(them, { role, can })) return;
    if (was && !same(them, was)) return "refused";
    await tx.update(crew).set({ role, can }).where(eq(crew.id, id));
    await note(tx, by, id, "change access", { role: them.role, can: them.can }, { role, can }, now);
  });
}

/** Sign them out in every browser. They can sign straight back in. */
export function signOutEverywhere(db: Database, input: { by: Editor; id: string; now?: Date }): Promise<PeopleResult> {
  const { by, id, now = new Date() } = input;
  return onOther(db, by, id, async (tx, them) => {
    const user = await userOf(tx, them);
    if (user) await tx.delete(authSession).where(eq(authSession.userId, user));
    await note(tx, by, id, "sign out everywhere", {}, {}, now);
  });
}

/** For a lost phone: their passkeys, GitHub link and authenticator app go, and every browser is signed out. The emailed code still works. */
export function resetSignIn(db: Database, input: { by: Editor; id: string; now?: Date }): Promise<PeopleResult> {
  const { by, id, now = new Date() } = input;
  return onOther(db, by, id, async (tx, them) => {
    const user = await userOf(tx, them);
    if (user) {
      await tx.delete(authAccount).where(eq(authAccount.userId, user));
      await tx.delete(authPasskey).where(eq(authPasskey.userId, user));
      await tx.delete(authTwoFactor).where(eq(authTwoFactor.userId, user));
      await tx.update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, user));
      await tx.delete(authSession).where(eq(authSession.userId, user));
    }
    await note(tx, by, id, "reset sign-in", {}, {}, now);
  });
}

/**
 * Take them out of the crew, from their next click on. How they signed in is deleted, the invites they sent stop, and
 * their open projects go back to nobody. What they wrote stays under their name.
 */
export function removePerson(db: Database, input: { by: Editor; id: string; now?: Date }): Promise<PeopleResult> {
  const { by, id, now = new Date() } = input;
  return onOther(db, by, id, async (tx, them) => {
    const user = await userOf(tx, them);
    // sessions, passkeys, GitHub and the authenticator app go with it
    if (user) await tx.delete(authUser).where(eq(authUser.id, user));
    await tx.update(crew).set({ removedAt: now, email: null, role: "member", can: [] }).where(eq(crew.id, id));
    await tx.update(crewInvite).set({ revokedAt: now }).where(and(eq(crewInvite.invitedBy, id), isNull(crewInvite.usedAt), isNull(crewInvite.revokedAt)));
    const theirs = await tx.select({ id: project.id }).from(project).where(and(eq(project.ownerId, id), isNull(project.closedAt))).orderBy(asc(project.id)).for("update");
    for (const p of theirs) {
      await tx.update(project).set({ ownerId: null, rev: sql`${project.rev} + 1` }).where(eq(project.id, p.id));
      await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text: `${by.name} removed ${them.name} from the crew, so nobody has it`, at: now });
      await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "owner", before: { ownerId: id }, after: { ownerId: null }, at: now });
    }
    await note(tx, by, id, "remove from the crew", { email: them.email, role: them.role, can: them.can }, { projects: theirs.map((p) => p.id) }, now);
  });
}

export const PROFILE = { name: 40, title: 32, city: 24 } as const;
const tidy = (text: string, most: number) => text.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, most);

/** Someone's own name, line, city and card. */
export async function setProfile(db: Database, id: string, given: { name: string; title: string; city: string; pass: PassStyle }): Promise<PeopleResult> {
  const name = tidy(given.name, PROFILE.name);
  if (!name) return "refused";
  const done = await db
    .update(crew)
    .set({ name, initials: initials(name), title: tidy(given.title, PROFILE.title) || null, city: tidy(given.city, PROFILE.city) || null, pass: given.pass })
    .where(and(eq(crew.id, id), isNull(crew.removedAt)))
    .returning({ id: crew.id });
  return done.length ? "ok" : "refused";
}
