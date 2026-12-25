// What a client may see in /c, out of Postgres. A client is their contact email: they see the projects the crew
// has shared (`project.shared_at`) whose client has that email, and nothing else. Sharing is per project because
// anyone can file a /contact request under a client's address (lib/requests/save.ts attaches it to that client),
// and such a request must not appear in the real client's view.
//
// The proposal comes with its versions as sent; the draft only when the crew is looking, for their preview. A
// version or a reply shows to the client once it can no longer be undone. Crew notes are another table, which
// nothing here reads.
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { istDate } from "@/lib/platform/format";
import type { OpenStep, Step } from "@/lib/platform/pipeline";
import type { Content } from "@/lib/proposals/content";
import { loadFacts, readProposal, readSaid, type Said, type SentVersion, type Signed } from "@/lib/proposals/load";
import { canAccept, momentOf, turnsSince, validUntil, type Moment } from "@/lib/proposals/moment";
import { Db, type Database } from "./db";
import { stepOf } from "./pipeline";
import { client, crew, project, request } from "./schema";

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

export type PortalProposal = {
  number: string;
  /** what they have, oldest first; there is always one */
  versions: SentVersion[];
  latest: SentVersion;
  signed: Signed | null;
  moment: Moment;
  /** the day it can be accepted until, with the days they waited on us added */
  untilIso: string;
  canAccept: boolean;
  /** what was said about the latest version since it was sent, oldest first */
  said: Said[];
};

export type PortalProject = {
  id: string;
  clientName: string;
  todayIso: string;
  /** null until a version is sent */
  proposal: PortalProposal | null;
  /** the draft, for the crew's preview only */
  draft: { number: string; version: number; content: Content } | null;
  /** everything they and the crew have written to each other, oldest first */
  said: Said[];
  /** who in the crew has it, for "Mayank sends version 2" */
  ownerName: string | null;
  name: string;
  summary: string;
  step: Step;
  /** the step it had got to, when it is paused or closed */
  reached: OpenStep;
  /** who has the next move */
  ball: "us" | "client";
  contactName: string;
  /** null while the crew hasn't shared it (only the crew sees it then) */
  sharedIso: string | null;
  /** what they sent from /contact, oldest first */
  requests: { name: string; details: string; atIso: string }[];
};

/** Project `id` as `viewer` may see it in /c, or null when it doesn't exist or isn't theirs to see. */
export const loadPortalProject = Effect.fn("loadPortalProject")(function* (id: string, viewer: PortalViewer, now: Date = new Date()) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<PortalProject | null> => {
    const [row] = await db
      .select({ p: project, contactName: client.contactName, contactEmail: client.contactEmail, clientName: client.name, ownerName: crew.name })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(crew, and(eq(crew.id, project.ownerId), isNull(crew.removedAt)))
      .where(eq(project.id, id));
    if (!row) return null;
    const { p } = row;
    if (viewer.kind === "client" && !(p.sharedAt && row.contactEmail?.trim().toLowerCase() === viewer.email.trim().toLowerCase())) return null;
    const [sent, facts, record, messages] = await Promise.all([
      db.select().from(request).where(eq(request.projectId, id)).orderBy(asc(request.at)),
      loadFacts(db, [id], istDate(now)),
      readProposal(db, id),
      readSaid(db, id),
    ]);
    // the crew see what they have just sent; the client once it can't be taken back
    const settledIso = new Date(now.getTime() - (viewer.kind === "client" ? UNDO_MS : 0)).toISOString();
    const said = messages.filter((m) => m.from === "client" || m.atIso <= settledIso);
    const versions = record?.versions.filter((v) => v.sentAtIso <= settledIso) ?? [];
    const latest = versions.at(-1);
    const todayIso = istDate(now);
    const stopped = Boolean(p.closedAt ?? p.pausedAt);

    const proposal = (): PortalProposal | null => {
      if (!record || !latest) return null;
      const since = said.filter((m) => m.atIso > latest.sentAtIso);
      const turns = turnsSince(said, new Date(latest.sentAtIso));
      const state = { accepted: record.signed !== null, stopped, version: latest.version, untilIso: latest.validUntilIso, turns, todayIso };
      return { number: record.number, versions, latest, signed: record.signed, moment: momentOf(state), untilIso: validUntil(latest.validUntilIso, turns, todayIso), canAccept: canAccept(state), said: since };
    };
    return {
      id: p.id,
      name: p.name,
      clientName: row.clientName,
      todayIso,
      proposal: proposal(),
      draft: viewer.kind === "crew" && record?.draft ? { number: record.number, version: (record.versions.at(-1)?.version ?? 0) + 1, content: record.draft } : null,
      said,
      ownerName: row.ownerName,
      summary: p.summary,
      ...stepOf(p, facts.get(id)),
      ball: p.ball,
      contactName: row.contactName,
      sharedIso: p.sharedAt ? istDate(p.sharedAt) : null,
      requests: sent.map((r) => ({ name: r.name, details: r.details, atIso: istDate(r.at) })),
    };
  });
});
