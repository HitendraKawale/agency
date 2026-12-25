import { Effect } from "effect";
import type { SignedIn } from "@/lib/auth/server";
import { passOf } from "@/lib/crew/invites";
import { styleOf, type PassStyle } from "@/lib/crew/pass";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "./runtime";

export type CrewCard = { name: string; title: string | null; city: string | null; style: PassStyle; email: string; invitedBy: string | null; joinedIso: string };

/** The signed-in person's own crew card, for the badge. */
export async function cardOf(me: SignedIn): Promise<CrewCard> {
  const pass = hasDatabase()
    ? await run(
        Effect.gen(function* () {
          const { use } = yield* Db;
          return yield* use((db) => passOf(db, me.id));
        }),
      )
    : null;
  return { name: me.name, title: pass?.title ?? null, city: pass?.city ?? null, style: styleOf(pass?.pass, me.name), email: pass?.email ?? "", invitedBy: pass?.invitedBy ?? null, joinedIso: (pass?.joinedAt ?? new Date()).toISOString() };
}
