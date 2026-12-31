// What the crew sets about a referrer's credit: the projects and clients they brought, and their cut
// of each. A cut counts from the day it is set, and a link from the day it is made unless the crew counts what was paid
// before too. Every write locks the projects first, in order, and the referrer after, as tagProject does, so none can wait
// for another in a circle.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, client, project, referralCut, referrer } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { readProjects } from "./load";
import { creditOf, isCut, type Credit, type Picked } from "./share";

type Project = typeof project.$inferSelect;
type Referrer = Pick<typeof referrer.$inferSelect, "id" | "name" | "email" | "clientId">;
/** The fields of a project that say whose it is. Kept whole in the audit row, so a change can be put back. */
type Mark = Pick<Project, "referrerId" | "referrer" | "referralScope" | "creditedFrom">;
const markOf = ({ referrerId, referrer, referralScope, creditedFrom }: Mark): Mark => ({ referrerId, referrer, referralScope, creditedFrom });

/** One new or joining referrer at a time, so two people of one name don't get one link, nor two referrers one email. */
export const oneAtATime = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('referrer-id'))`);

/** Lock every project of `clientIds`, in id order. */
export const lockClients = (tx: Tx, clientIds: readonly string[]) => (clientIds.length ? tx.select({ id: project.id }).from(project).where(inArray(project.clientId, [...new Set(clientIds)])).orderBy(asc(project.id)).for("update") : Promise.resolve([]));

/** The name typed when the project was filed, which comes back when nobody is credited. */
async function typedName(tx: Tx, p: Project): Promise<string | null> {
  const [first] = await tx.select({ before: audit.before }).from(audit).where(and(eq(audit.projectId, p.id), eq(audit.action, "refer"))).orderBy(audit.id).limit(1);
  if (!first) return p.referrerId ? null : p.referrer;
  return first.before.referrerId === null && typeof first.before.referrer === "string" ? first.before.referrer : null;
}

/** Write whose `p` is, with its activity line and audit row. The project must be locked. Returns the audit row's id. */
export async function mark(tx: Tx, p: Project, to: Mark, text: string, by: Editor, now: Date): Promise<number> {
  await tx.update(project).set({ ...to, rev: p.rev + 1 }).where(eq(project.id, p.id));
  await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text, at: now });
  const [row] = await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "refer", before: markOf(p), after: to, at: now }).returning({ id: audit.id });
  if (!row) throw new Error("the audit insert returned nothing");
  return row.id;
}

/** Take the credit off `p`: nobody's, and it follows nothing. */
export const unmark = async (tx: Tx, p: Project, was: string, by: Editor, now: Date) => mark(tx, p, { referrerId: null, referrer: await typedName(tx, p), referralScope: "none", creditedFrom: null }, `${by.name} took ${was} off it`, by, now);

const isOwn = (r: Referrer, c: { id: string; contactEmail: string | null }) => c.id === r.clientId || (r.email !== null && r.email.toLowerCase() === c.contactEmail?.toLowerCase());

/** The clients `picks` are about, for `lockClients`. */
export async function clientsOfPicks(tx: Tx, picks: readonly Picked[]): Promise<string[]> {
  const ids = picks.filter((p) => p.kind === "project").map((p) => p.id);
  const rows = ids.length ? await tx.select({ clientId: project.clientId }).from(project).where(inArray(project.id, ids)) : [];
  return [...new Set([...picks.filter((p) => p.kind === "client").map((p) => p.id), ...rows.map((r) => r.clientId)])];
}

/**
 * Credit `picks` to `r`, inside a transaction that has locked those clients and the referrer. Everything that can refuse is
 * checked before the first write. A single project brings only itself; a client brings what they ask for later too.
 */
export async function linkPicks(tx: Tx, r: Referrer, picks: readonly Picked[], past: boolean, by: Editor, now: Date): Promise<{ refused: string } | { auditIds: number[] }> {
  const clientIds = await clientsOfPicks(tx, picks);
  const clients = clientIds.length ? await tx.select({ id: client.id, name: client.name, contactEmail: client.contactEmail }).from(client).where(inArray(client.id, clientIds)) : [];
  const own = clients.find((c) => isOwn(r, c));
  if (own) return { refused: `${own.name} is their own, and nobody refers themselves.` };
  const writes: { p: Project; to: Mark }[] = [];
  const from = past ? null : istDate(now);
  for (const c of clients) {
    const projects = (await readProjects(tx, c.id)).map((x) => x.p);
    const credits = creditOf(projects);
    const free = projects.filter((p) => !credits.has(p.id));
    const picked = new Set(picks.filter((x) => x.kind === "project").map((x) => x.id));
    if (picks.some((x) => x.kind === "client" && x.id === c.id)) {
      const theirs = projects.filter((p) => p.referrerId === r.id);
      const root = free[0] ?? theirs[0];
      if (!root) return { refused: `Someone else is credited for ${c.name}.` };
      // what they ask for next would follow that one, not this
      if (projects.some((p) => p.referrerId && p.referrerId !== r.id && p.referralScope === "client" && p.createdAt >= root.createdAt)) return { refused: `Someone else is credited for what ${c.name} asks for next. Link the projects one by one.` };
      writes.push({ p: root, to: { referrerId: r.id, referrer: r.name, referralScope: "client", creditedFrom: theirs.includes(root) ? root.creditedFrom : from } });
      // the rest follow the oldest one, also those taken off by hand before
      for (const p of free.slice(1)) if (p.referralScope === "none") writes.push({ p, to: { ...markOf(p), referralScope: "client" } });
      continue;
    }
    for (const p of projects.filter((x) => picked.has(x.id))) {
      const whose = credits.get(p.id)?.referrerId;
      if (whose === r.id) continue;
      if (whose) return { refused: `Someone else is credited for ${p.name}.` };
      writes.push({ p, to: { referrerId: r.id, referrer: r.name, referralScope: "project", creditedFrom: from } });
    }
  }
  const auditIds: number[] = [];
  for (const { p, to } of writes) auditIds.push(await mark(tx, p, to, `${by.name} linked it to ${r.name}`, by, now));
  return { auditIds };
}

/** Who every project of these clients is credited to. */
export async function creditsOf(tx: Tx, clientIds: readonly string[]): Promise<Map<string, Credit>> {
  const all = new Map<string, Credit>();
  for (const id of new Set(clientIds)) for (const [projectId, c] of creditOf((await readProjects(tx, id)).map((x) => x.p))) all.set(projectId, c);
  return all;
}

async function lockLive(tx: Tx, id: string) {
  const [r] = await tx.select().from(referrer).where(eq(referrer.id, id)).for("update");
  return r && !r.endedAt ? r : null;
}
const GONE = "They aren't a referrer now.";

export const linkProjects = Effect.fn("linkProjects")(function* (input: { referrerId: string; picks: readonly Picked[]; past: boolean; /** their cut of what is linked, from the start */ pct?: number; by: Editor; now?: Date }) {
  const { referrerId, picks, past, pct, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ auditIds: number[] }>> => {
    if (pct !== undefined && !isCut(pct)) return refused("A cut is a whole percentage from 0 to 100.");
    const clientIds = await clientsOfPicks(tx, picks);
    await lockClients(tx, clientIds);
    const r = await lockLive(tx, referrerId);
    if (!r) return refused(GONE);
    const before = await creditsOf(tx, clientIds);
    const linked = await linkPicks(tx, r, picks, past, by, now);
    if ("refused" in linked) return refused(linked.refused);
    if (pct !== undefined) for (const [projectId, c] of await creditsOf(tx, clientIds)) if (c.referrerId === r.id && before.get(projectId)?.referrerId !== r.id) await putCut(tx, { referrerId: r.id, projectId, pct, fromOn: null }, by, now);
    return { kind: "done", ...linked };
  });
});

/**
 * Take one project off a referrer. When it is the one the client's later projects follow, the next of them takes its
 * place, so those stay theirs.
 */
export const unlinkProject = Effect.fn("unlinkProject")(function* (input: { referrerId: string; projectId: string; by: Editor; now?: Date }) {
  const { referrerId, projectId, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ auditIds: number[] }>> => {
    await lockClients(tx, await clientsOfPicks(tx, [{ kind: "project", id: projectId }]));
    const [r] = await tx.select().from(referrer).where(eq(referrer.id, referrerId)).for("update");
    const [row] = await tx.select().from(project).where(eq(project.id, projectId));
    if (!r || !row) return refused(GONE);
    const projects = (await readProjects(tx, row.clientId)).map((x) => x.p);
    const credits = creditOf(projects);
    if (credits.get(projectId)?.referrerId !== referrerId) return refused("It isn't linked to them any more.");
    const auditIds: number[] = [];
    const next = projects.find((p) => p.id !== projectId && credits.get(p.id)?.rootId === projectId);
    if (next) auditIds.push(await mark(tx, next, { referrerId, referrer: r.name, referralScope: "client", creditedFrom: row.creditedFrom }, `${by.name} linked it to ${r.name}`, by, now));
    auditIds.push(await unmark(tx, row, r.name, by, now));
    return { kind: "done", auditIds };
  });
});

/** Put back what a link, an unlink or a tag changed, newest first. Refused when any of it has changed since. */
export const undoCredit = Effect.fn("undoCredit")(function* (input: { auditIds: readonly number[]; by: Editor; now?: Date }) {
  const { auditIds, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const rows = auditIds.length ? await tx.select().from(audit).where(and(inArray(audit.id, [...auditIds]), eq(audit.action, "refer"), eq(audit.crewId, by.id))).orderBy(asc(audit.projectId)) : [];
    if (rows.length !== auditIds.length || !rows.length) return refused("There's nothing to put back.");
    const back: { p: Project; to: Mark }[] = [];
    for (const row of rows) {
      const [p] = await tx.select().from(project).where(eq(project.id, row.projectId ?? "")).for("update");
      if (!p || !("referralScope" in row.before) || p.referrerId !== row.after.referrerId || p.referralScope !== row.after.referralScope) return refused("It has changed since, so it can't be put back.");
      const to = row.before as Mark;
      if (to.referrerId && !(await tx.select({ id: referrer.id }).from(referrer).where(eq(referrer.id, to.referrerId)).for("key share")).length) return refused(GONE);
      back.push({ p, to: markOf(to) });
    }
    for (const { p, to } of back) await mark(tx, p, to, `${by.name} put back who referred it`, by, now);
    return { kind: "done" };
  });
});

/** Set the cut of one of their projects, from today. */
export const setCut = Effect.fn("setCut")(function* (input: { referrerId: string; projectId: string; pct: number; by: Editor; now?: Date }) {
  const { referrerId, projectId, pct, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (!isCut(pct)) return refused("A cut is a whole percentage from 0 to 100.");
    await lockClients(tx, await clientsOfPicks(tx, [{ kind: "project", id: projectId }]));
    const [r] = await tx.select({ id: referrer.id }).from(referrer).where(eq(referrer.id, referrerId)).for("update");
    const [p] = await tx.select({ clientId: project.clientId }).from(project).where(eq(project.id, projectId));
    if (!r || !p || creditOf((await readProjects(tx, p.clientId)).map((x) => x.p)).get(projectId)?.referrerId !== referrerId) return refused("It isn't linked to them any more.");
    await putCut(tx, { referrerId, projectId, pct, fromOn: istDate(now) }, by, now);
    // `about` and not project_id: the Inbox reads that column to see when the crew last did something on the project
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "set cut", before: {}, after: { referrerId, about: projectId, pct }, at: now });
    return { kind: "done" };
  });
});

/** One row a day for each project: pressing + five times is one change. */
export async function putCut(tx: Tx, cut: { referrerId: string; projectId: string; pct: number; fromOn: string | null }, by: Editor, now: Date) {
  const same = and(eq(referralCut.referrerId, cut.referrerId), eq(referralCut.projectId, cut.projectId), sql`${referralCut.fromOn} is not distinct from ${cut.fromOn}::date`);
  const changed = await tx.update(referralCut).set({ pct: cut.pct, createdBy: by.id, at: now }).where(same).returning({ id: referralCut.id });
  if (!changed.length) await tx.insert(referralCut).values({ ...cut, createdBy: by.id, at: now });
}
