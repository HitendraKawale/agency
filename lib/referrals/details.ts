// A referrer as the form sends them; the form and the server check them with the same rules.
import { Schema } from "effect";
import { cut, EMAIL } from "@/lib/requests/body";
import { takesWays } from "./share";

export const MAX_REFERRER_NOTE = 300;

const fields = {
  name: cut(80),
  email: cut(120),
  /** their own client page, when they are a client too */
  clientId: Schema.NullOr(Schema.String),
  takes: Schema.Literals(takesWays),
  /** a UPI ID, or anything else worth knowing when we pay them */
  note: cut(MAX_REFERRER_NOTE),
};
export type ReferrerDetails = Schema.Struct.Type<typeof fields>;

/** What is wrong, for the form to say; null when it can be saved. */
export function wrongReferrer(d: ReferrerDetails): string | null {
  if (!d.name.trim()) return "They need a name.";
  if (d.email.trim() && !EMAIL.test(d.email.trim())) return "That isn't an email address.";
  if (d.takes === "credit" && !d.clientId) return "Credit goes on their own invoices, so pick which client they are.";
  return null;
}

export const ReferrerDetails = Schema.Struct(fields).check(Schema.makeFilter((d) => wrongReferrer(d) ?? undefined));
export const noReferrer: ReferrerDetails = { name: "", email: "", clientId: null, takes: "upi", note: "" };
