// Settings, Crew: who is in it, when they last signed in, and the invites still out. Postgres when there is one; the
// fixtures' crew and no invites otherwise.
import { and, eq, max, sql } from "drizzle-orm";
import { Effect } from "effect";
import { githubApp } from "@/lib/auth/server";
import { pendingInvites } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { authAccount, authSession, authUser, crew } from "@/lib/db/schema";
import { crew as fixtureCrew } from "@/lib/platform/fixtures/pipeline";
import { hasDatabase, run } from "./runtime";

export type Member = { id: string; name: string; initials: string; title: string | null; city: string | null; pass: string | null; email: string | null; /** null when they have no session: never, or signed out */ lastSeenIso: string | null; hasSignedIn: boolean };
export type Invite = { id: number; title: string | null; invitedBy: string; expiresIso: string; claimedName: string | null; claimedEmail: string | null };
export type CrewSettings = { members: Member[]; invites: Invite[]; live: boolean };

/** How someone signs in, for their own Settings. */
export type MySignIn = { email: string; github: boolean; app: boolean; /** our GitHub app is set up */ githubReady: boolean };

export async function mySignIn(crewId: string): Promise<MySignIn | null> {
  if (!hasDatabase()) return null;
  const [mine] = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) =>
        db
          .select({ email: authUser.email, app: authUser.twoFactorEnabled, github: authAccount.id })
          .from(crew)
          .innerJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`))
          .leftJoin(authAccount, and(eq(authAccount.userId, authUser.id), eq(authAccount.providerId, "github")))
          .where(eq(crew.id, crewId))
          .limit(1),
      );
    }),
  );
  return mine ? { ...mine, github: mine.github !== null, githubReady: githubApp() !== undefined } : null;
}

export async function crewSettings(): Promise<CrewSettings> {
  if (!hasDatabase()) return { members: fixtureCrew.map((c) => ({ ...c, title: null, city: null, pass: null, email: null, lastSeenIso: null, hasSignedIn: false })), invites: [], live: false };
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        const [members, invites] = await Promise.all([
          db
            .select({ id: crew.id, name: crew.name, initials: crew.initials, title: crew.title, city: crew.city, pass: crew.pass, email: crew.email, seen: max(authSession.updatedAt), user: max(authUser.id) })
            .from(crew)
            .leftJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`))
            .leftJoin(authSession, eq(authSession.userId, authUser.id))
            .groupBy(crew.id)
            .orderBy(crew.name),
          pendingInvites(db),
        ]);
        return {
          members: members.map(({ seen, user, ...m }) => ({ ...m, lastSeenIso: seen?.toISOString() ?? null, hasSignedIn: user !== null })),
          invites: invites.map(({ expiresAt, ...i }) => ({ ...i, expiresIso: expiresAt.toISOString() })),
          live: true,
        };
      });
    }),
  );
}
