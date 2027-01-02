// Settings, Crew: who is in it, when they last signed in, and the invites still out. Postgres when there is one; the
// fixtures' crew and no invites otherwise.
import { and, eq, isNull, max, sql } from "drizzle-orm";
import { Effect } from "effect";
import { githubApp } from "@/lib/auth/server";
import { isAdmin, type Access } from "@/lib/crew/access";
import { sitePageOf } from "@/lib/crew/profile";
import type { SitePage } from "@/lib/crew/site-page";
import { people } from "@/content/people";
import { pendingInvites } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { authAccount, authPasskey, authSession, authUser, crew, project } from "@/lib/db/schema";
import { crew as fixtureCrew } from "@/lib/platform/fixtures/pipeline";
import { istDate } from "@/lib/platform/format";
import { hasDatabase, run } from "./runtime";

export type Member = { id: string; name: string; initials: string; title: string | null; city: string | null; pass: string | null; email: string | null; /** null when they have no session: never, or signed out */ lastSeenIso: string | null; hasSignedIn: boolean; /** open projects they have */ projects: number; /** what /people says about them */ page: SitePage } & Access;
export type Invite = { id: number; title: string | null; invitedBy: string; expiresIso: string; claimedName: string | null; claimedEmail: string | null };
export type CrewSettings = { members: Member[]; invites: Invite[]; live: boolean };

/** How someone signs in, for their own Settings. */
export type MySignIn = { email: string; github: boolean; app: boolean; passkeys: { id: string; name: string | null; addedOn: string }[]; /** our GitHub app is set up */ githubReady: boolean };

export async function mySignIn(crewId: string): Promise<MySignIn | null> {
  if (!hasDatabase()) return null;
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        const [mine] = await db
          .select({ user: authUser.id, email: authUser.email, app: authUser.twoFactorEnabled, github: authAccount.id })
          .from(crew)
          .innerJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`))
          .leftJoin(authAccount, and(eq(authAccount.userId, authUser.id), eq(authAccount.providerId, "github")))
          .where(eq(crew.id, crewId))
          .limit(1);
        if (!mine) return null;
        const passkeys = await db.select({ id: authPasskey.id, name: authPasskey.name, at: authPasskey.createdAt }).from(authPasskey).where(eq(authPasskey.userId, mine.user)).orderBy(authPasskey.createdAt);
        return { email: mine.email, app: mine.app, github: mine.github !== null, githubReady: githubApp() !== undefined, passkeys: passkeys.map(({ at, ...p }) => ({ ...p, addedOn: istDate(at) })) };
      });
    }),
  );
}

const fixturePage = (c: { id: string; name: string }): SitePage => {
  const p = people.crew.people.find((x) => x.id === c.id);
  return p ? { name: p.name, role: p.role, group: p.group, links: Object.fromEntries(p.links.map((l) => [l.label, l.href])), portrait: p.picture.src, listed: true } : { name: c.name, role: "", group: null, links: {}, portrait: null, listed: false };
};

/** The crew as `me` may see it: everyone is listed for everyone, the invites only for an admin. */
export async function crewSettings(me: Access): Promise<CrewSettings> {
  if (!hasDatabase()) return { members: fixtureCrew.map((c) => ({ ...c, page: fixturePage(c), role: "admin" as const, can: [], projects: 0, title: null, city: null, pass: null, email: null, lastSeenIso: null, hasSignedIn: false })), invites: [], live: false };
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        const [members, invites] = await Promise.all([
          db
            .select({ id: crew.id, name: crew.name, initials: crew.initials, title: crew.title, city: crew.city, pass: crew.pass, email: crew.email, role: crew.role, can: crew.can, siteName: crew.siteName, siteRole: crew.siteRole, siteGroup: crew.siteGroup, siteLinks: crew.siteLinks, portrait: crew.portrait, listedAt: crew.listedAt, projects: sql<number>`(select count(*)::int from ${project} where ${project.ownerId} = ${crew.id} and ${project.closedAt} is null)`, seen: max(authSession.updatedAt), user: max(authUser.id) })
            .from(crew)
            .leftJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`))
            .leftJoin(authSession, eq(authSession.userId, authUser.id))
            .where(isNull(crew.removedAt))
            .groupBy(crew.id)
            .orderBy(crew.name),
          isAdmin(me) ? pendingInvites(db) : [],
        ]);
        return {
          members: members.map(({ seen, user, siteName, siteRole, siteGroup, siteLinks, portrait, listedAt, ...m }) => ({ ...m, page: sitePageOf({ name: m.name, title: m.title, siteName, siteRole, siteGroup, siteLinks, portrait, listedAt }), lastSeenIso: seen?.toISOString() ?? null, hasSignedIn: user !== null })),
          invites: invites.map(({ expiresAt, ...i }) => ({ ...i, expiresIso: expiresAt.toISOString() })),
          live: true,
        };
      });
    }),
  );
}
