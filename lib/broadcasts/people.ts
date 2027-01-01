// The people a broadcast can go to, out of Postgres.
//
// A client is on the list once a project of theirs is, or was, shared with them: that is the crew saying who they are, where
// anyone can type an address into /contact. A share taken back within the hour was a slip and doesn't count, and neither
// does spam or a deleted project. A referrer is on it while they still refer, if we have their email.
import { and, asc, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { business, client, referrer, unsubscribe } from "@/lib/db/schema";
import { EMAIL } from "@/lib/requests/body";
import type { Lists, Person } from "./audience";

const person = (as: Person["as"], email: string | null, name: string, of: string | null): Person[] => {
  const address = email?.trim().toLowerCase() ?? "";
  return EMAIL.test(address) ? [{ email: address, name, of: of && of !== name ? of : null, as }] : [];
};

export async function readLists(db: Pick<Database, "select">): Promise<Lists> {
  // written out: in a select from one table Drizzle leaves the table's name off, and `id` in here would be the project's
  const ours = sql`exists (
    select 1 from project p where p.client_id = "client"."id"
    and not exists (select 1 from request r where r.project_id = p.id and r.spam_at is not null)
    and p.deleted_at is null
    and (p.shared_at is not null or exists (
      select 1 from audit a where a.project_id = p.id and a.action = 'unshare'
      and (a.before->>'sharedAt')::timestamptz < a.at - interval '1 hour'
    )))`;
  // one after another: a transaction has a single connection
  const clients = await db.select().from(client).where(and(isNotNull(client.contactEmail), ours)).orderBy(asc(client.name), asc(client.id));
  const referrers = await db.select().from(referrer).where(and(isNotNull(referrer.email), isNull(referrer.endedAt))).orderBy(asc(referrer.name), asc(referrer.id));
  const left = await db.select({ email: unsubscribe.email }).from(unsubscribe);
  return {
    clients: clients.flatMap((c) => person("client", c.contactEmail, c.contactName, c.name)),
    referrers: referrers.flatMap((r) => person("referrer", r.email, r.name, null)),
    left: left.map((l) => l.email),
  };
}

/** Our postal address on one line, as Settings, Business has it, or null. It is at the foot of every broadcast, because mail to a list has to say where it is from. */
export async function postalAddress(db: Pick<Database, "select">): Promise<string | null> {
  const [us] = await db.select({ address: business.address }).from(business);
  return us?.address.split(/\s*\n\s*/).map((line) => line.trim().replace(/,$/, "")).filter(Boolean).join(", ") || null;
}
