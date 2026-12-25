// What /api/apply accepts: the form's JSON (sent as text/plain), each field trimmed and cut, as /api/contact's is.
// `website` is the hidden field only bots fill in.
import { Effect, Schema } from "effect";
import { cut, EMAIL } from "@/lib/requests/body";

export const ApplyBody = Schema.Struct({
  visit: cut(64),
  website: cut(200),
  name: cut(80),
  email: cut(120),
  role: cut(120),
  links: cut(1000),
  body: cut(2000),
});
export type ApplyBody = typeof ApplyBody.Type;
export type Answers = Omit<ApplyBody, "visit" | "website">;

/** Links can be left out. */
export const isComplete = (a: Answers) => Boolean(a.name && EMAIL.test(a.email) && a.role && a.body);

export const decodeApply = (text: string) => Schema.decodeUnknownEffect(Schema.fromJsonString(ApplyBody))(text).pipe(Effect.option);
