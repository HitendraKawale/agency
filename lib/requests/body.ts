// What /api/contact accepts: the form's JSON body (sent as text/plain), decoded with Schema. Every field
// is trimmed and cut to its length, as the realtime Worker cuts them, so a long paste is shortened rather
// than refused. A missing field is "". `website` is the hidden field only bots fill in.
import { Effect, Schema, SchemaTransformation } from "effect";

/** A trimmed string, cut to `max`; "" when it is missing. */
export const cut = (max: number) =>
  Schema.String.pipe(
    Schema.decodeTo(Schema.String, SchemaTransformation.transform({ decode: (s) => s.trim().slice(0, max), encode: (s) => s })),
    Schema.withDecodingDefault(Effect.succeed("")),
  );

export const ContactBody = Schema.Struct({
  visit: cut(64),
  website: cut(200),
  name: cut(80),
  email: cut(120),
  company: cut(80),
  details: cut(2000),
});
export type ContactBody = typeof ContactBody.Type;

/** A visit id from the form (request-form.tsx); anything else is treated as no visit. */
export const VISIT = /^[A-Za-z0-9_-]{8,64}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The answers a request needs before it is saved: a name, a real-looking email and the project. */
export const Complete = ContactBody.check(
  Schema.makeFilter((b) => (b.name && EMAIL.test(b.email) && b.details ? undefined : "name, email and details are needed")),
);

/** The body out of the raw text, or null when it isn't a JSON object of strings. */
export const decodeBody = (text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(ContactBody))(text).pipe(Effect.option);
