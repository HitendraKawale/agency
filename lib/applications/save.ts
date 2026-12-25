// Saving an application from /apply. The key is the visit and a hash of the answers, as a /contact request's is
// (lib/requests/save.ts), so a double tap or a retried send saves one.
import { createHash } from "node:crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { application } from "@/lib/db/schema";
import { VISIT } from "@/lib/requests/body";
import type { Answers } from "./body";
import { withoutDetails } from "./private";

/** The most one address can send in a day. */
export const A_DAY = 3;

const idemKey = (visit: string, a: Answers) =>
  VISIT.test(visit) ? `${visit}:${createHash("sha256").update(JSON.stringify([a.name, a.email, a.role, a.links, a.body])).digest("hex")}` : null;

export const saveApplication = Effect.fn("saveApplication")(function* (visit: string, answers: Answers, at = new Date()) {
  const { use } = yield* Db;
  const idem = idemKey(visit, answers);
  const email = answers.email.toLowerCase();
  return yield* use((db) =>
    db.transaction(async (tx): Promise<"saved" | "repeat" | "limited"> => {
      // sends from one address wait here for each other, so neither the repeat nor the limit can be raced past
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`application:${email}`}))`);
      if (idem) {
        const [first] = await tx.select({ id: application.id }).from(application).where(eq(application.idem, idem));
        if (first) return "repeat";
      }
      const [today] = await tx
        .select({ n: count() })
        .from(application)
        .where(and(eq(application.email, email), gt(application.at, new Date(at.getTime() - 86_400_000))));
      if ((today?.n ?? 0) >= A_DAY) return "limited";
      const { name, role, links, body } = answers;
      await tx.insert(application).values({ idem, name, email, role, links, body, at });
      return "saved";
    }),
  );
}, withoutDetails);
