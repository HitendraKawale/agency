import type { Metadata } from "next";
import { Effect } from "effect";
import { Welcome } from "@/components/platform/join/join";
import { requireCrew } from "@/lib/auth/server";
import { styleOf } from "@/lib/crew/pass";
import { passOf } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

export const metadata: Metadata = { title: "Welcome" };

// Where the emailed link lands: signed in, crew, and the pass finished.
export default async function WelcomePage() {
  const me = await requireCrew();
  const pass = hasDatabase()
    ? await run(
        Effect.gen(function* () {
          const { use } = yield* Db;
          return yield* use((db) => passOf(db, me.id));
        }),
      )
    : null;
  return <Welcome name={me.name} title={pass?.title ?? null} city={pass?.city ?? null} style={styleOf(pass?.pass, me.name)} email={pass?.email ?? ""} invitedBy={pass?.invitedBy ?? null} joinedIso={(pass?.joinedAt ?? new Date()).toISOString()} />;
}
