// Reading proposals out of Postgres. `loadFacts` is the little that lists need to work out a project's step;
// `readProposal` is the whole record, for the builder (/admin) and, through lib/db/portal.ts, for the client.
import { asc, desc, eq, inArray } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { acceptance, crew, message, outbox, proposal, proposalVersion } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { initials } from "@/lib/requests/save";
import type { Content, Plan } from "./content";
import { turnsSince, validUntil } from "./moment";

/** The outbox key of a version's email. */
export const versionKey = (versionId: number) => `proposal:${versionId}`;

export type ProposalFacts = {
  number: string;
  drafting: boolean;
  /** the newest version sent; `untilIso` is the last day it can be signed, `datedIso` the day it says itself */
  sent: { version: number; datedIso: string; untilIso: string; at: Date } | null;
  /** when the client last asked for changes */
  changesAt: Date | null;
  acceptedAt: Date | null;
};

/** What each of `projectIds` with a proposal has come to by `todayIso`; a project without one isn't in the map. */
export async function loadFacts(db: Pick<Database, "select" | "selectDistinctOn">, projectIds: string[], todayIso: string): Promise<Map<string, ProposalFacts>> {
  if (projectIds.length === 0) return new Map();
  const [proposals, versions, messages, accepted] = await Promise.all([
    db.select({ projectId: proposal.projectId, number: proposal.number, draftAt: proposal.draftAt }).from(proposal).where(inArray(proposal.projectId, projectIds)),
    db
      .selectDistinctOn([proposalVersion.projectId], { projectId: proposalVersion.projectId, version: proposalVersion.version, datedIso: proposalVersion.validUntil, at: proposalVersion.sentAt })
      .from(proposalVersion)
      .where(inArray(proposalVersion.projectId, projectIds))
      .orderBy(proposalVersion.projectId, desc(proposalVersion.version)),
    db.select({ projectId: message.projectId, crewId: message.crewId, kind: message.kind, at: message.at }).from(message).where(inArray(message.projectId, projectIds)).orderBy(asc(message.id)),
    db.select({ projectId: acceptance.projectId, at: acceptance.at }).from(acceptance).where(inArray(acceptance.projectId, projectIds)),
  ]);
  return new Map(
    proposals.map((p) => {
      const mine = messages.filter((m) => m.projectId === p.projectId);
      const said = mine.map((m) => ({ from: m.crewId ? ("crew" as const) : ("client" as const), atIso: m.at.toISOString() }));
      const v = versions.find((x) => x.projectId === p.projectId);
      return [
        p.projectId,
        {
          number: p.number,
          drafting: p.draftAt !== null,
          sent: v ? { ...v, untilIso: validUntil(v.datedIso, turnsSince(said, v.at), todayIso) } : null,
          changesAt: mine.findLast((m) => m.kind === "changes")?.at ?? null,
          acceptedAt: accepted.find((a) => a.projectId === p.projectId)?.at ?? null,
        },
      ];
    }),
  );
}

export type SentVersion = {
  id: number;
  version: number;
  content: Content;
  validUntilIso: string;
  /** what its email said above the facts */
  note: string;
  sentAtIso: string;
  by: { name: string; initials: string };
  email: "sending" | "sent" | "failed";
};

export type Signed = {
  version: number;
  plan: Plan;
  pricePaise: number;
  signerName: string;
  company: string;
  poNumber: string | null;
  /** SVG path data in a 358 by 148 box */
  signature: string;
  dayIso: string;
};

/** One message between the client and the crew. */
export type Said = { id: number; from: "client" | "crew"; name: string; initials: string; kind: "question" | "changes" | "message" | "request" | null; anchor: string | null; body: string; atIso: string };

export type ProposalRecord = {
  number: string;
  draft: Content | null;
  draftRev: number;
  /** oldest first */
  versions: SentVersion[];
  signed: Signed | null;
};

/** Project `projectId`'s proposal, or null before anyone has started one. */
export async function readProposal(db: Pick<Database, "select">, projectId: string): Promise<ProposalRecord | null> {
  const [p] = await db.select().from(proposal).where(eq(proposal.projectId, projectId));
  if (!p) return null;
  const [versions, [a]] = await Promise.all([
    db
      .select({ v: proposalVersion, name: crew.name, initials: crew.initials })
      .from(proposalVersion)
      .innerJoin(crew, eq(crew.id, proposalVersion.sentBy))
      .where(eq(proposalVersion.projectId, projectId))
      .orderBy(asc(proposalVersion.version)),
    db.select().from(acceptance).where(eq(acceptance.projectId, projectId)),
  ]);
  const jobs = versions.length
    ? await db
        .select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
        .from(outbox)
        .where(
          inArray(
            outbox.key,
            versions.map((x) => versionKey(x.v.id)),
          ),
        )
    : [];
  const emailOf = (id: number) => {
    const job = jobs.find((j) => j.key === versionKey(id));
    return job?.deadAt ? "failed" : job?.doneAt ? "sent" : "sending";
  };
  return {
    number: p.number,
    draft: p.draft,
    draftRev: p.draftRev,
    versions: versions.map(({ v, name, initials }) => ({
      id: v.id,
      version: v.version,
      content: v.content,
      validUntilIso: v.validUntil,
      note: v.note,
      sentAtIso: v.sentAt.toISOString(),
      by: { name, initials },
      email: emailOf(v.id),
    })),
    signed: a
      ? {
          version: versions.find((x) => x.v.id === a.versionId)?.v.version ?? 0,
          plan: a.plan,
          pricePaise: a.pricePaise,
          signerName: a.signerName,
          company: a.company,
          poNumber: a.poNumber,
          signature: a.signature,
          dayIso: istDate(a.at),
        }
      : null,
  };
}

/** Everything the client and the crew have written to each other on a project, oldest first. Crew notes are another table. */
export async function readSaid(db: Pick<Database, "select">, projectId: string): Promise<Said[]> {
  const rows = await db.select({ m: message, name: crew.name, initials: crew.initials }).from(message).leftJoin(crew, eq(crew.id, message.crewId)).where(eq(message.projectId, projectId)).orderBy(asc(message.id));
  return rows.map(({ m, name, initials: letters }) => ({
    id: m.id,
    from: m.crewId ? "crew" : "client",
    name: name ?? m.clientName ?? "",
    initials: letters ?? initials(m.clientName ?? ""),
    kind: m.kind,
    anchor: m.anchor,
    body: m.body,
    atIso: m.at.toISOString(),
  }));
}

export const loadProposal = Effect.fn("loadProposal")(function* (projectId: string) {
  const { use } = yield* Db;
  return yield* use((db) => readProposal(db, projectId));
});
