// POST /sign-in/me: a client or referrer changes their own card, from their first visit (components/platform/sign-in/
// first-visit.tsx) or their home in /c: `name`, `pass` (the card), a `photo` file, or `photo-remove`. Answers { me } or
// { error } with a sentence to show. POST /sign-in/me?welcomed marks the end of their first visit (the handshake).
// Only ever the signed-in person's own row; the crew has a card of its own and changes it in Settings.
import { Effect } from "effect";
import { currentViewer } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { meOf, savePerson, welcome, type PersonChange } from "@/lib/people/person";
import { makePhoto, MAX_PHOTO_BYTES, PhotoUnreadable } from "@/lib/people/photo";
import { hasDatabase, run } from "@/lib/server/runtime";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function changeOf(form: FormData): Promise<PersonChange | string> {
  const change: PersonChange = {};
  const name = form.get("name");
  if (typeof name === "string") change.name = name;
  const pass = form.get("pass");
  if (typeof pass === "string") change.pass = pass;
  const file = form.get("photo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) return "That photo is too big. Try a smaller one.";
    try {
      change.photo = await makePhoto(new Uint8Array(await file.arrayBuffer()));
    } catch (e) {
      return e instanceof PhotoUnreadable ? e.message : "That photo couldn't be read.";
    }
  } else if (form.get("photo-remove") !== null) change.photo = null;
  return change;
}

export async function POST(request: Request) {
  const viewer = await currentViewer();
  if (!hasDatabase() || viewer?.kind !== "client") return json({ error: "Sign in again to change your card." }, 403);
  const welcomed = new URL(request.url).searchParams.has("welcomed");
  const form = welcomed ? null : await request.formData().catch(() => null);
  if (!welcomed && !form) return json({ error: "Nothing was sent." }, 400);
  const change = form ? await changeOf(form) : null;
  if (typeof change === "string") return json({ error: change }, 400);
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        if (welcomed) await welcome(db, viewer.email, viewer.name);
        else if (change) {
          const done = await savePerson(db, viewer.email, change, viewer.name);
          if (!done.ok) return json({ error: done.message }, 400);
        }
        return json({ me: await meOf(db, viewer) });
      });
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed(json({ error: "That didn't save. Try again in a minute." }, 503)))),
  );
}
