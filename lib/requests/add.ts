// New request (C on the Pipeline): a client who called, was referred or wrote to one of us, filed by hand. It
// goes in the way a /contact request does, under the client with the same email or a new one, but whoever adds
// it owns it, and it isn't an Inbox item: that crew member has already spoken to them.
import { Effect, Schema } from "effect";
import { Db } from "@/lib/db/db";
import { activity, audit } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { cut, EMAIL } from "./body";
import { fileProject } from "./save";
import { requestSources, type RequestSource } from "./sources";

/** The form's fields. Company, email and who referred them can be empty. */
export const NewRequest = Schema.Struct({
  name: cut(80),
  company: cut(80),
  email: cut(120),
  details: cut(2000),
  source: Schema.Literals(requestSources),
  referrer: cut(80),
}).check(Schema.makeFilter((r) => (r.name && r.details && (!r.email || EMAIL.test(r.email)) ? undefined : "a name, what they need, and a real email or none")));
export type NewRequest = typeof NewRequest.Type;

const how: Record<RequestSource, string> = { Call: "added it after a call", Referral: "added it", Email: "added it from an email" };

/** File `input` as a project owned by `by`. */
export const addRequest = Effect.fn("addRequest")(function* (input: { request: NewRequest; by: Editor; now?: Date }) {
  const { request: r, by } = input;
  const at = input.now ?? new Date();
  const referrer = r.source === "Referral" && r.referrer ? r.referrer : undefined;
  const { use } = yield* Db;
  return yield* use((db) =>
    db.transaction(async (tx) => {
      const { projectId } = await fileProject(tx, {
        name: r.name,
        company: r.company,
        email: r.email || null,
        details: r.details,
        source: { label: r.source, referrer },
        ownerId: by.id,
        at,
      });
      await tx.insert(activity).values({ projectId, initials: by.initials, text: `${by.name} ${how[r.source]}${referrer ? `, referred by ${referrer}` : ""}`, at });
      await tx.insert(audit).values({ crewId: by.id, projectId, action: "add", before: {}, after: { source: r.source, ownerId: by.id }, at });
      return { projectId };
    }),
  );
});
