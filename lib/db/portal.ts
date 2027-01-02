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
import type { Change } from "@/lib/changes/change";
import { companyDomain } from "@/content/contact";
import { isOn } from "@/lib/automations";
import { iconPath } from "@/lib/icons/store";
import { isSilent } from "@/lib/chase/wake";
import type { Costs } from "@/lib/costs/costs";
import { readCosts } from "@/lib/costs/load";
import { readProjectChanges } from "@/lib/changes/load";
import type { FileLink, Handover } from "@/lib/handover/handover";
import { readFiles, readHandover, readLink, type Link } from "@/lib/handover/load";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { istDate } from "@/lib/platform/format";
import { isOpen, type OpenStep, type Step } from "@/lib/platform/pipeline";
import type { Content } from "@/lib/proposals/content";
import { loadFacts, readProposal, readSaid, type Said, type SentVersion, type Signed } from "@/lib/proposals/load";
import { canAccept, momentOf, turnsSince, validUntil, type Moment } from "@/lib/proposals/moment";
import { readProjectWork } from "@/lib/work/load";
import type { Work } from "@/lib/work/plan";
import { Db, type Database } from "./db";
import { stepOf } from "./pipeline";
import { inCare } from "@/lib/projects/care";
import { addedTo, addedToShared, personOn } from "@/lib/projects/people";
import { client, crew, project, request } from "./schema";

const sameEmail = (email: string) => sql`lower(${client.contactEmail}) = ${email.trim().toLowerCase()}`;

/**
 * The shared projects `email` is on, newest share first, with the name they go by there: the projects of the client whose
 * contact it is, and the ones the contact added them to (lib/projects/people.ts).
 */
export async function sharedWith(db: Database, email: string): Promise<{ projectId: string; contactName: string }[]> {
  const [theirs, added] = await Promise.all([
    db
      .select({ projectId: project.id, contactName: client.contactName, sharedAt: project.sharedAt })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .where(and(sameEmail(email), isNotNull(project.sharedAt)))
      .orderBy(desc(project.sharedAt)),
    addedToShared(db, email),
  ]);
  const all = [...theirs.map((t) => ({ projectId: t.projectId, contactName: t.contactName, at: t.sharedAt?.getTime() ?? 0 })), ...added.map((a) => ({ projectId: a.projectId, contactName: a.name, at: a.sharedAt.getTime() }))];
  const seen = new Set<string>();
  return all
    .sort((a, b) => b.at - a.at)
    .filter((p) => !seen.has(p.projectId) && seen.add(p.projectId))
    .map(({ projectId, contactName }) => ({ projectId, contactName }));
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
  /** the phases, what they owe us and our updates, once they have signed; nothing we can still take back */
  work: Work | null;
  /** the changes we priced, newest first; never a draft */
  changes: Change[];
  /** what it costs to run each month, and whether we email that on the 1st */
  costs: Costs & { emailed: boolean };
  /** the letter and what goes with it, once it is sent */
  handover: (Handover & { link: Link | null }) | null;
  /** what we delivered, in the order it was added */
  files: FileLink[];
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
  /** the day we paused it because they went quiet: they can still answer, and that opens it again. Null for any other pause */
  quietIso: string | null;
  /** it is closed, and they can still write to us (lib/projects/care.ts) */
  cared: boolean;
  /** who has the next move */
  ball: "us" | "client";
  contactName: string;
  /** null while the crew hasn't shared it (only the crew sees it then) */
  sharedIso: string | null;
  /** what they sent from /contact, oldest first */
  requests: { name: string; details: string; atIso: string }[];
  /** its icon's address, null for the neutral tile, and the domain the client can fetch one from (their email's own, not Gmail's) */
  icon: string | null;
  iconDomain: string | null;
  /** how many people the contact added (lib/projects/people.ts) */
  people: number;
};

/** Whether the client can do anything on it: it is open, or only paused until they answer. */
export const takesAnswers = (p: Pick<PortalProject, "step" | "quietIso">) => isOpen(p.step) || p.quietIso !== null;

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
    if (!row || row.p.deletedAt) return null;
    const { p } = row;
    if (viewer.kind === "client" && !(p.sharedAt && (await personOn(db, p.id, viewer.email)))) return null;
    // the crew see what they have just done; the client only once it can't be taken back
    const settled = new Date(now.getTime() - (viewer.kind === "client" ? UNDO_MS : 0));
    const [sent, facts, record, messages, work, changes, costs, emailed, handover, files, link] = await Promise.all([
      db.select().from(request).where(eq(request.projectId, id)).orderBy(asc(request.at)),
      loadFacts(db, [id], istDate(now)),
      readProposal(db, id),
      readSaid(db, id),
      readProjectWork(db, id, viewer.kind === "client" ? settled : undefined),
      readProjectChanges(db, id, settled),
      readCosts(db, id, settled),
      isOn(db, "costs"),
      // a draft isn't on this page, not even for the crew
      readHandover(db, id, istDate(now), settled),
      readFiles(db, id, settled),
      readLink(db, id),
    ]);
    const added = await addedTo(db, id);
    const settledIso = settled.toISOString();
    const said = messages.filter((m) => m.from === "client" || m.atIso <= settledIso);
    const versions = record?.versions.filter((v) => v.sentAtIso <= settledIso) ?? [];
    const latest = versions.at(-1);
    const todayIso = istDate(now);
    const quietIso = p.pausedAt && (await isSilent(db, p)) ? istDate(p.pausedAt) : null;
    const stopped = Boolean(p.closedAt ?? p.pausedAt) && quietIso === null;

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
      work,
      changes,
      costs: { ...costs, emailed },
      handover: handover && { ...handover, link },
      files,
      draft: viewer.kind === "crew" && record?.draft ? { number: record.number, version: (record.versions.at(-1)?.version ?? 0) + 1, content: record.draft } : null,
      said,
      ownerName: row.ownerName,
      summary: p.summary,
      ...stepOf({ ...p, startedAt: work?.startedIso ? p.startedAt : null }, facts.get(id)),
      quietIso,
      cared: await inCare(db, p),
      ball: p.ball,
      contactName: row.contactName,
      sharedIso: p.sharedAt ? istDate(p.sharedAt) : null,
      requests: sent.map((r) => ({ name: r.name, details: r.details, atIso: istDate(r.at) })),
      icon: iconPath(p.icon),
      iconDomain: row.contactEmail ? companyDomain(row.contactEmail) : null,
      people: added.length,
    };
  });
});
