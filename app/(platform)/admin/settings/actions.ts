"use server";

// The crew: inviting people, what each may do, and removing them (all an admin's), and your own card. Each checks who is
// asking, like every /admin write, and lib/crew/people.ts checks the admin again as it writes.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { groups } from "@/content/people";
import { allowed, requireCrew, type SignedIn } from "@/lib/auth/server";
import { abilities, roles } from "@/lib/crew/access";
import { createInvite, revokeInvite } from "@/lib/crew/invites";
import { makePortrait } from "@/lib/crew/portrait";
import { readSitePage, saveSitePage } from "@/lib/crew/profile";
import { checkWords, type SitePage } from "@/lib/crew/site-page";
import { passStyles } from "@/lib/crew/pass";
import { removePerson, resetSignIn, setAccess, setProfile, signOutEverywhere, type PeopleResult } from "@/lib/crew/people";
import { Db, type Database } from "@/lib/db/db";
import { PhotoUnreadable } from "@/lib/people/photo";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, type Saved } from "@/lib/server/saved";
import { refreshSite } from "@/lib/server/site-people";

const Can = Schema.Array(Schema.Literals(abilities));

/** Make an invite and answer with its path, /join/<token>. This is the only time the token is known. */
export async function inviteAction(title: unknown, can: unknown): Promise<{ path: string; expiresIso: string } | null> {
  const me = await allowed("people");
  const given = Schema.decodeUnknownExit(Can)(can);
  if (!me || typeof title !== "string" || given._tag === "Failure" || !hasDatabase()) return null;
  const made = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => createInvite(db, me.id, title, given.value));
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("making an invite failed", e.cause).pipe(Effect.as(null)))),
  );
  revalidatePath("/admin/settings", "layout");
  return made && { path: `/join/${made.token}`, expiresIso: made.expiresAt.toISOString() };
}

export async function revokeAction(id: unknown): Promise<"cancelled" | "closed" | "failed"> {
  if (!(await allowed("people"))) return "failed";
  if (typeof id !== "number" || !Number.isSafeInteger(id) || !hasDatabase()) return "failed";
  const done = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return (yield* use((db) => revokeInvite(db, id))) ? ("cancelled" as const) : ("closed" as const);
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("revoking an invite failed", e.cause).pipe(Effect.as("failed" as const)))),
  );
  revalidatePath("/admin/settings", "layout");
  return done;
}

/** Do `f` on the database and read every page again, since what someone may do changes all of them. */
async function people(f: (db: Database) => Promise<PeopleResult>, refused?: string): Promise<Saved> {
  if (!hasDatabase()) return notSaved();
  const result = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(f);
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("changing the crew failed", e.cause).pipe(Effect.as("failed" as const)))),
  );
  revalidatePath("/admin", "layout");
  return result === "ok" ? { ok: true } : notSaved(result === "refused" ? refused : undefined);
}

const GONE = "Someone changed the crew first. It's up to date now.";
const onPerson = async (id: unknown, f: (db: Database, input: { by: SignedIn; id: string }) => Promise<PeopleResult>): Promise<Saved> => {
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  return typeof id === "string" ? people((db) => f(db, { by, id }), GONE) : notSaved();
};

const AccessOf = { role: Schema.Literals(roles), can: Can };
const NewAccess = Schema.Struct({ id: Schema.String, ...AccessOf, was: Schema.Struct(AccessOf) });

export async function setAccessAction(input: unknown): Promise<Saved> {
  const decoded = Schema.decodeUnknownExit(NewAccess)(input);
  if (decoded._tag === "Failure") return notSaved();
  const { id, role, can, was } = decoded.value;
  return onPerson(id, (db, on) => setAccess(db, { ...on, role, can, was }));
}

export const signOutPersonAction = async (id: unknown): Promise<Saved> => onPerson(id, signOutEverywhere);
export const resetSignInAction = async (id: unknown): Promise<Saved> => onPerson(id, resetSignIn);
export async function removePersonAction(id: unknown): Promise<Saved> {
  const result = await onPerson(id, removePerson);
  // they may have been on /people
  if (result.ok) refreshSite();
  return result;
}

const Profile = Schema.Struct({ name: Schema.String, title: Schema.String, city: Schema.String, pass: Schema.Literals(passStyles) });

/** Your own card, which anyone may change. */
export async function saveProfileAction(input: unknown): Promise<Saved> {
  const me = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Profile)(input);
  return decoded._tag === "Failure" ? notSaved() : people((db) => setProfile(db, me.id, decoded.value), "Your name goes on the card, so it needs one.");
}

const Words = { name: Schema.String, role: Schema.String, group: Schema.NullOr(Schema.String), links: Schema.Record(Schema.String, Schema.String) };
const PageForm = Schema.Struct({ id: Schema.String, ...Words, was: Schema.Struct(Words), listed: Schema.optional(Schema.Boolean) });

/** What /people says about someone, and their picture: `said` is the form as JSON, `photo` a new picture. Yours, or anyone's for an admin (lib/crew/profile.ts checks). */
export async function savePeoplePageAction(form: unknown): Promise<Saved<{ page: SitePage }>> {
  const me = await requireCrew();
  const said = form instanceof FormData ? form.get("said") : null;
  const decoded = typeof said === "string" ? Schema.decodeUnknownExit(Schema.fromJsonString(PageForm))(said) : null;
  if (!(form instanceof FormData) || decoded?._tag !== "Success" || !hasDatabase()) return notSaved();
  const { id, was: before, listed, ...typed } = decoded.value;
  const words = checkWords(typed);
  if (typeof words === "string") return notSaved(words);
  // an untouched page has no role or group yet, so what they started from isn't checked, only compared
  const was = { ...before, group: groups.find((g) => g === before.group) ?? null };
  const file = form.get("photo");
  let picture: Awaited<ReturnType<typeof makePortrait>> | undefined;
  if (file instanceof File && file.size > 0) {
    try {
      picture = await makePortrait(new Uint8Array(await file.arrayBuffer()));
    } catch (e) {
      return notSaved(e instanceof PhotoUnreadable ? e.message : undefined);
    }
  }
  const result = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db): Promise<Saved<{ page: SitePage }>> => {
        const done = await saveSitePage(db, { by: me, id, words, was, listed, picture });
        if (done !== "ok") return notSaved(done.refused);
        const page = await readSitePage(db, id);
        return page ? { ok: true, page } : notSaved();
      });
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("saving a People page failed", e.cause).pipe(Effect.as(notSaved())))),
  );
  // read again after a refusal too, since that means someone else got there first
  revalidatePath("/admin", "layout");
  if (result.ok) refreshSite();
  return result;
}
