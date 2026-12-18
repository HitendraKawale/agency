// What a client may see in /c, out of Postgres. A client is their contact email: they see the projects the crew
// has shared (`project.shared_at`) whose client has that email, and nothing else. Sharing is per project because
// anyone can file a /contact request under a client's address (lib/requests/save.ts attaches it to that client),
// and such a request must not appear in the real client's view.
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { istDate } from "@/lib/platform/format";
import type { Step } from "@/lib/platform/pipeline";
import { Db, type Database } from "./db";
import { stepOf } from "./pipeline";
import { client, project, request } from "./schema";

const sameEmail = (email: string) => sql`lower(${client.contactEmail}) = ${email.trim().toLowerCase()}`;

/** The projects shared with the client whose contact is `email`, newest share first, with the contact's name. */
export async function sharedWith(db: Database, email: string): Promise<{ projectId: string; contactName: string }[]> {
  return db
    .select({ projectId: project.id, contactName: client.contactName })
    .from(project)
    .innerJoin(client, eq(client.id, project.clientId))
    .where(and(sameEmail(email), isNotNull(project.sharedAt)))
    .orderBy(desc(project.sharedAt));
}

/** Who is asking: the crew sees any project's /c, as its client would; a client only their shared ones. */
export type PortalViewer = { kind: "crew" } | { kind: "client"; email: string };

export type PortalProject = {
  id: string;
  name: string;
  summary: string;
  step: Step;
  /** who has the next move */
  ball: "us" | "client";
  contactName: string;
  /** null while the crew hasn't shared it (only the crew sees it then) */
  sharedIso: string | null;
  /** what they sent from /contact, oldest first */
  requests: { name: string; details: string; atIso: string }[];
};

/** Project `id` as `viewer` may see it in /c, or null when it doesn't exist or isn't theirs to see. */
export const loadPortalProject = Effect.fn("loadPortalProject")(function* (id: string, viewer: PortalViewer) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<PortalProject | null> => {
    const [row] = await db
      .select({ p: project, contactName: client.contactName, contactEmail: client.contactEmail })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .where(eq(project.id, id));
    if (!row) return null;
    const { p } = row;
    if (viewer.kind === "client" && !(p.sharedAt && row.contactEmail?.trim().toLowerCase() === viewer.email.trim().toLowerCase())) return null;
    const sent = await db.select().from(request).where(eq(request.projectId, id)).orderBy(asc(request.at));
    return {
      id: p.id,
      name: p.name,
      summary: p.summary,
      step: stepOf(p),
      ball: p.ball,
      contactName: row.contactName,
      sharedIso: p.sharedAt ? istDate(p.sharedAt) : null,
      requests: sent.map((r) => ({ name: r.name, details: r.details, atIso: istDate(r.at) })),
    };
  });
});
