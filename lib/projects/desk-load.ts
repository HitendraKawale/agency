// A stored project as its own pages read it, the crew's (/admin/projects/<id>) and its client's (/c/<id>): one loader for
// both, which turns rows into what `settle` (lib/platform/desk.ts) takes. What was done is already a line of the history, so
// each act comes out `told`.
//
// For the client, `settled` leaves out what the crew can still take back, and a line of the history is let in only when it is
// about something they can see. Everything else stays out, so a new kind of line is the crew's until it is added to `SHOWN`.
import { and, asc, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { Effect } from "effect";
import { endMove } from "@/lib/changes/change";
import { readProjectChanges } from "@/lib/changes/load";
import { withoutTypedAmounts } from "@/lib/crew/access";
import { portraitPath } from "@/lib/crew/site-page";
import { Db, type Database } from "@/lib/db/db";
import { acceptance, activity, attachment, audit, client, crew, message, needReceived, paymentClaim, person, phaseProgress, project, projectCrew, projectDoc, projectLink, projectPerson, proposalVersion, reaction, request, task } from "@/lib/db/schema";
import { photoPath } from "@/lib/people/photo";
import { aboutLine, CONTRACT, newsOf, sentLine, type Deed, type DeskBase, type Feeling } from "@/lib/platform/desk";
import { addDays, istDate } from "@/lib/platform/format";
import { unmarked } from "@/lib/platform/words";
import type { Branch, Commit, Person, ProjectFacts, Task } from "@/lib/platform/project";
import { initials } from "@/lib/requests/save";
import { readProjectWork } from "@/lib/work/load";
import { notRight, type Work } from "@/lib/work/plan";
import { answersElsewhere, handed, unansweredIn } from "./answered";
import { pieceOf } from "./files";

type Reader = Pick<Database, "select">;

/** The crew's acts a client may read about: each is something they have on a page of theirs. */
const SHOWN = new Set([
  "reply",
  "send proposal",
  "start work",
  "post update",
  "ask approval",
  "record approval",
  "need received",
  "need not received",
  "issue invoice",
  "credit note",
  "payment",
  "file",
  "send handover",
  "live date",
  "fixed",
  "payment not here",
]);
/** These too, when it is a change they can see: one taken back within its 10 seconds never reached them. */
const ON_CHANGE = new Set(["send change", "withdraw change", "change ready", "change done", "change not done"]);

export type Viewer = { kind: "crew"; /** may see prices */ priced: boolean } | { kind: "client"; /** nothing of ours after this can be theirs yet */ settled: Date; /** who is signed in, when it is one of them and not the crew looking */ email?: string };
/** An act before its moment is known. */
type Bare<D> = D extends unknown ? Omit<D, "iso" | "time" | "told"> : never;
export type StoredDesk = {
  facts: ProjectFacts;
  changes: DeskBase["changes"];
  deeds: Deed[];
  work: Work | null;
  /** the newest message of ours, which a reply has to have seen (lib/inbox/write.ts) */
  lastReply: number | null;
  /** which of `facts.people` is looking, for a client; the contact when it is the crew */
  me: string;
};

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const firstLine = (text: string) => unmarked(text.trim().split("\n")[0] ?? "");
export const phaseStrand = (phaseId: string) => `phase:${phaseId}`;
export const changeStrand = (changeId: number) => `change:${changeId}`;
export const taskKey = (taskId: number) => `task:${taskId}`;
export const resourceKey = (linkId: number) => `link:${linkId}`;
export const messageKey = (messageId: number) => `m${messageId}`;

/** The day it goes live once its last phase has ended, `ends` being where each does. */
const liveAfter = (ends: readonly (string | null)[]) => {
  const last = ends.filter((d) => d !== null).sort().at(-1);
  return last ? addDays(last, 1) : null;
};

/** Project `id` for `viewer`, or null when there is none. Who may ask is the caller's to check. */
export async function readDesk(db: Reader, id: string, viewer: Viewer, now: Date): Promise<StoredDesk | null> {
  const settled = viewer.kind === "client" ? viewer.settled : undefined;
  const early = (at: Date | null) => at !== null && settled !== undefined && at > settled;
  const words = viewer.kind === "crew" && !viewer.priced ? withoutTypedAmounts : (text: string) => text;
  const todayIso = istDate(now);
  const [row] = await db.select({ p: project, c: client }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, id));
  if (!row) return null;
  const { p, c } = row;

  const [work, allChanges, said, lines, acts, progress, versions, tasks, team, crewRows, added, claims, sent, felt, gave, asks, signatures, links, docs] = await Promise.all([
    readProjectWork(db, id, settled),
    readProjectChanges(db, id, settled),
    db.select().from(message).where(eq(message.projectId, id)).orderBy(asc(message.id)),
    db.select().from(activity).where(eq(activity.projectId, id)).orderBy(asc(activity.id)),
    db.select({ at: audit.at, action: audit.action, after: audit.after }).from(audit).where(eq(audit.projectId, id)),
    db.select().from(phaseProgress).where(eq(phaseProgress.projectId, id)),
    db.select({ id: proposalVersion.id, version: proposalVersion.version, at: proposalVersion.sentAt }).from(proposalVersion).where(eq(proposalVersion.projectId, id)).orderBy(desc(proposalVersion.version)),
    db.select().from(task).where(eq(task.projectId, id)).orderBy(asc(task.startOn), asc(task.id)),
    db.select({ id: projectCrew.crewId }).from(projectCrew).innerJoin(crew, and(eq(crew.id, projectCrew.crewId), isNull(crew.removedAt))).where(eq(projectCrew.projectId, id)).orderBy(asc(projectCrew.at), asc(projectCrew.crewId)),
    db.select({ id: crew.id, name: crew.name, initials: crew.initials, portrait: crew.portrait, face: crew.face, removedAt: crew.removedAt }).from(crew).orderBy(asc(crew.name)),
    db.select({ name: projectPerson.name, email: projectPerson.email }).from(projectPerson).where(eq(projectPerson.projectId, id)).orderBy(asc(projectPerson.addedAt)),
    db.select().from(paymentClaim).where(and(eq(paymentClaim.projectId, id), isNull(paymentClaim.checkedAt))).orderBy(asc(paymentClaim.id)),
    // never its bytes
    db
      .select({ id: attachment.id, messageId: attachment.messageId, needId: attachment.needId, name: attachment.name, kind: attachment.kind, seconds: attachment.seconds, peaks: attachment.peaks })
      .from(attachment)
      .where(and(eq(attachment.projectId, id), or(isNotNull(attachment.messageId), isNotNull(attachment.needId))))
      .orderBy(asc(attachment.at), asc(attachment.id)),
    db.select().from(reaction).where(eq(reaction.projectId, id)).orderBy(asc(reaction.at)),
    db.select().from(needReceived).where(eq(needReceived.projectId, id)),
    db.select({ name: request.name, at: request.at }).from(request).where(eq(request.projectId, id)),
    db.select({ versionId: acceptance.versionId, at: acceptance.at }).from(acceptance).where(eq(acceptance.projectId, id)),
    // the crew's alone, so a client's page never reads them
    viewer.kind === "client"
      ? []
      : db
          .select({ id: projectLink.id, label: projectLink.label, url: projectLink.url, by: projectLink.createdBy, at: projectLink.at, file: { id: attachment.id, name: attachment.name, kind: attachment.kind, seconds: attachment.seconds, peaks: attachment.peaks }, messageId: attachment.messageId })
          .from(projectLink)
          .leftJoin(attachment, eq(attachment.id, projectLink.attachmentId))
          .where(and(eq(projectLink.projectId, id), isNull(projectLink.removedAt)))
          .orderBy(desc(projectLink.at), desc(projectLink.id)),
    viewer.kind === "client"
      ? []
      : db
          .select({ id: projectDoc.id, title: projectDoc.title, by: projectDoc.updatedBy, at: projectDoc.updatedAt })
          .from(projectDoc)
          .where(and(eq(projectDoc.projectId, id), isNull(projectDoc.removedAt)))
          .orderBy(desc(projectDoc.updatedAt), desc(projectDoc.id)),
  ]);

  /* ---- Who ---- */

  const ours = crewRows.map((m): Person => ({ id: m.id, name: m.name, initials: m.initials, photo: portraitPath(m.portrait) ?? undefined, face: m.face ?? undefined, role: m.removedAt ? "Has left" : "Crew", ...(m.removedAt && { off: true }) }));
  const addresses = [c.contactEmail, ...added.map((a) => a.email)].flatMap((e) => (e ? [e.trim().toLowerCase()] : []));
  const photos = addresses.length ? await db.select({ email: person.email, photo: person.photo }).from(person).where(and(or(...addresses.map((a) => eq(person.email, a))), isNotNull(person.photo))) : [];
  const photoOf = (email: string | null) => {
    const path = photoPath(photos.find((x) => x.email === email?.trim().toLowerCase())?.photo);
    return path ? { photo: path } : {};
  };
  // the project's own name is how the pages know which of them is its contact
  const contact: Person = { id: "client", name: c.contactName, initials: initials(c.contactName), role: p.name, ...photoOf(c.contactEmail) };
  const theirs: Person[] = [contact];
  /** someone of the client's by the name they went by, who may have been renamed or taken off since */
  const clientNamed = (name: string, email: string | null = null): Person => {
    const known = theirs.find((x) => x.name === name);
    if (known) return known;
    const one: Person = { id: `client:${name}`, name, initials: initials(name), role: c.name === p.name ? "" : c.name, ...photoOf(email) };
    theirs.push(one);
    return one;
  };
  for (const a of added) clientNamed(a.name, a.email);
  const mine = viewer.kind === "client" ? added.find((a) => a.email.trim().toLowerCase() === viewer.email?.toLowerCase()) : undefined;
  const me = viewer.kind === "client" && viewer.email?.toLowerCase() !== c.contactEmail?.trim().toLowerCase() && mine ? clientNamed(mine.name) : contact;
  const others: Person[] = [{ id: "blank", name: "Blank", initials: "B", role: "Automatic", off: true }];
  /** automations sign as B or BI; anyone else we can't place keeps their initials */
  const author = (letters: string): string => {
    const known = ours.find((m) => m.initials === letters && m.role === "Crew") ?? ours.find((m) => m.initials === letters) ?? theirs.find((x) => x.initials === letters);
    if (known) return known.id;
    if (letters === "B" || letters === "BI") return "blank";
    if (!others.some((o) => o.id === `by-${letters}`)) others.push({ id: `by-${letters}`, name: letters, initials: letters, role: "", off: true });
    return `by-${letters}`;
  };
  const lead = ours.find((m) => m.id === p.ownerId && m.role === "Crew")?.id;
  const on = [...(lead ? [lead] : []), ...team.map((t) => t.id).filter((t) => t !== lead)];

  /* ---- What was sent with what ---- */

  const withMessage = (messageId: number) => sent.filter((a) => a.messageId === messageId).map(pieceOf);
  const withNeed = (needId: string) => sent.filter((a) => a.needId === needId).map(pieceOf);

  /* ---- The strands ---- */

  const shown = allChanges.filter((x) => x.state !== "draft" && x.state !== "withdrawn");
  const begun = (work?.phases ?? []).filter((x) => x.state !== "next");
  const branches: Branch[] = [
    ...begun.map((x): Branch => ({ id: phaseStrand(x.id), label: x.name, lane: 1, state: x.state === "done" ? undefined : x.askedAtIso ? "waiting" : "active" })),
    // where it has got to is worked out from its acts, so each of them counts as open here
    ...shown.map((x): Branch => ({ id: changeStrand(x.id), label: words(x.title), lane: 2, state: "waiting" })),
  ];
  /** what a message is about, as the pages name it */
  const aboutOf = (m: (typeof said)[number]): string | null => {
    if (m.crewId) return m.anchor;
    if (m.kind === "question" || m.kind === "changes") return m.anchor ? aboutLine(m.anchor) : CONTRACT;
    const phase = (work?.phases ?? []).find((x) => m.anchor === notRight(x.name) || m.anchor?.startsWith(`${x.name}, update of `));
    const back = shown.find((x) => m.anchor === notRight(x.title));
    return phase?.name ?? back?.title ?? m.anchor;
  };
  const strandOf = (about: string | null) => {
    const onChange = shown.find((x) => x.title === about);
    const onPhase = begun.find((x) => x.name === about);
    return onChange ? changeStrand(onChange.id) : onPhase ? phaseStrand(onPhase.id) : undefined;
  };

  /* ---- The history ---- */

  type Mark = Partial<Commit> & { /** the client did it */ theirs?: boolean };
  const marks = new Map<number, Mark>();
  /** Say more about the line written at `at`. Waking a quiet project writes a second line then, so it is the first that counts. */
  const mark = (at: Date | string | null | undefined, letters: string | null, more: Mark) => {
    if (!at) return;
    const time = new Date(at).getTime();
    const line = lines.find((l) => l.at.getTime() === time && (letters === null || l.initials === letters));
    if (!line) return;
    const was = marks.get(line.id);
    marks.set(line.id, { ...was, ...more, opens: [...(was?.opens ?? []), ...(more.opens ?? [])] });
  };
  for (const m of said) {
    const by = m.crewId ? (ours.find((x) => x.id === m.crewId) ?? null) : clientNamed(m.clientName ?? c.contactName);
    const about = aboutOf(m);
    const pieces = withMessage(m.id);
    const body = words(m.body).trim();
    const text = firstLine(body) || sentLine(pieces);
    mark(m.at, by?.initials ?? null, { says: messageKey(m.id), text, detail: unmarked(body) !== text && body ? body : text.length > 70 ? text : undefined, pieces, who: by?.id, theirs: !m.crewId, ...(about && { about: words(about), branch: strandOf(about) }) });
  }
  for (const x of progress) {
    const phase = begun.find((b) => b.id === x.phaseId);
    if (!phase) continue;
    mark(x.startedAt, null, { opens: [phaseStrand(x.phaseId)] });
    if (phase.approved) mark(x.approvedAt, null, { merges: phaseStrand(x.phaseId), moment: true, theirs: !x.approvedCrew, ...(!x.approvedCrew && { who: clientNamed(x.approvedBy ?? c.contactName).id }) });
    if (phase.askedAtIso) mark(x.askedAt, null, { branch: phaseStrand(x.phaseId) });
  }
  for (const u of work?.updates ?? []) {
    const phase = begun.find((x) => x.id === u.phaseId);
    const { text, detail } = newsOf({ ...u, body: words(u.body) });
    if (phase) mark(u.atIso, u.initials, { about: phase.name, branch: phaseStrand(phase.id), moment: true, health: u.health, text, detail });
  }
  for (const x of shown) {
    mark(x.sentAtIso, null, { opens: [changeStrand(x.id)] });
    if (x.answered) mark(x.answered.atIso, null, { branch: changeStrand(x.id), moment: true, theirs: true, who: clientNamed(x.answered.by).id });
    if (x.ready) mark(x.ready.atIso, null, { branch: changeStrand(x.id), moment: true });
    if (x.state === "done") mark(x.doneAtIso, null, { merges: changeStrand(x.id), moment: true, ...(x.doneBy && { theirs: true, who: clientNamed(x.doneBy).id }) });
  }
  for (const n of gave) if (!n.crewId) mark(n.at, null, { pieces: withNeed(n.needId), theirs: true });
  for (const r of asks) mark(r.at, initials(r.name), { theirs: true, who: clientNamed(r.name).id });
  /** the paper a line is about, when it is still one of the project's */
  const versionOf = (versionId: unknown): Mark => {
    const v = versions.find((x) => x.id === versionId);
    return v ? { shows: { kind: "version", version: v.version } } : {};
  };
  const invoiceOf = (invoiceId: unknown): Mark => (typeof invoiceId === "number" ? { shows: { kind: "invoice", id: invoiceId } } : {});
  for (const a of acts) {
    if (a.action === "payment") mark(a.at, null, { moment: true, ...invoiceOf(a.after.invoiceId) });
    else if (a.action === "issue invoice") mark(a.at, null, invoiceOf(a.after.invoiceId));
    else if (a.action === "send proposal") mark(a.at, null, versionOf(a.after.versionId));
  }
  for (const s of signatures) mark(s.at, null, { moment: true, ...versionOf(s.versionId) });
  for (const k of claims) mark(k.at, null, invoiceOf(k.invoiceId));

  const actsAt = Map.groupBy(acts, (a) => a.at.getTime());
  const visible = new Set<unknown>(shown.map((x) => x.id));
  // an earlier price they saw and we withdrew is still theirs to read about
  for (const x of allChanges) if (x.state === "withdrawn") visible.add(x.id);
  const clientSigned = new Set(theirs.map((x) => x.initials));
  const crewSigned = new Set([...ours.map((m) => m.initials), "B", "BI"]);
  /** Whether a client may read this line. */
  const letIn = (l: (typeof lines)[number]): boolean => {
    if (marks.get(l.id)?.theirs) return true;
    const mine = actsAt.get(l.at.getTime()) ?? [];
    if (mine.length) return !early(l.at) && mine.some((a) => SHOWN.has(a.action) || (ON_CHANGE.has(a.action) && visible.has(a.after.changeId)));
    return !crewSigned.has(l.initials) && clientSigned.has(l.initials);
  };
  const nameOf = (who: string) => (who.startsWith("client:") ? clientNamed(who.slice("client:".length)).id : who);
  const feltOn = (lineId: number): Feeling[] => {
    const mine = felt.filter((f) => f.activityId === lineId);
    return [...new Set(mine.map((f) => f.emoji))].map((emoji) => ({ emoji, who: mine.filter((f) => f.emoji === emoji).map((f) => nameOf(f.who)) }));
  };
  const history = lines
    .filter((l) => !settled || letIn(l))
    .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id - a.id)
    .map((l): Commit => {
      const { theirs: fromThem, opens, pieces, who, ...m } = marks.get(l.id) ?? {};
      const reactions = feltOn(l.id);
      return {
        id: `a${l.id}`,
        line: l.id,
        text: words(l.text),
        detail: l.quote ? words(l.quote) : undefined,
        whenIso: istDate(l.at),
        time: clock.format(l.at),
        ...m,
        who: who ?? (fromThem ? contact.id : author(l.initials)),
        branch: m.branch ?? "main",
        ...(opens?.length && { opens }),
        ...(pieces?.length && { pieces }),
        ...(reactions.length && { felt: reactions }),
      };
    });

  /* ---- The days ---- */

  const needs = (work?.needs ?? []).map((n): Task => ({ id: n.id, who: contact.id, title: n.label, startIso: n.dateIso ?? todayIso, endIso: n.dateIso ?? todayIso, kind: "ask", give: "files", ...(!n.dateIso && { undated: true }) }));
  const planned = tasks.filter((t) => (!t.removedAt || early(t.removedAt)) && !early(t.createdAt)).map((t): Task => ({ id: taskKey(t.id), who: t.crewId, title: words(t.title), startIso: t.startOn, endIso: t.endOn, kind: "work", ...(t.doneAt && !early(t.doneAt) && { doneIso: istDate(t.doneAt) }) }));
  const phases = work?.phases ?? [];
  const liveIso = p.launchedOn ?? liveAfter(phases.map((x) => x.endIso));

  const changes = shown.map((x): DeskBase["changes"][number] => {
    const ends = x.state === "sent" && work ? endMove(work, x.days) : null;
    const fromIso = liveIso ?? todayIso;
    const toIso = ends && !p.launchedOn ? (liveAfter(phases.map((y) => (y.id === ends.phaseId ? ends.toIso : y.endIso))) ?? fromIso) : fromIso;
    return {
      id: String(x.id),
      branch: changeStrand(x.id),
      title: words(x.title),
      pricePaise: viewer.kind === "crew" && !viewer.priced ? 0 : (x.pricePaise ?? 0),
      goLive: { fromIso, toIso },
      ...(ends && { ends: { phase: ends.phase, fromIso: ends.fromIso, toIso: ends.toIso } }),
      note: { author: x.by.name, initials: x.by.initials, whenIso: x.sentIso ?? todayIso, body: words(x.body) },
      meanwhile: "",
    };
  });

  /* ---- The acts ---- */

  const when = (at: Date) => ({ iso: istDate(at), time: clock.format(at), told: true });
  const visibleSaid = said.filter((m) => !m.crewId || !early(m.at));
  const elsewhere = answersElsewhere({ whole: [...versions.slice(0, 1), ...acts.filter(handed)].flatMap((x) => (early(x.at) ? [] : [x.at])), changes: allChanges, work, approvedAt: new Map(progress.flatMap((x) => (x.approvedAt ? [[x.phaseId, x.approvedAt] as const] : []))) });
  // while the move is theirs nothing is open, as it is in the Inbox
  const open = new Set(p.ball === "client" && !early(p.waitingSince) ? [] : unansweredIn(visibleSaid, elsewhere).map((m) => m.id));

  type Dated = { at: number; deed: Deed };
  const deeds: Dated[] = visibleSaid.map((m) => {
    const by = m.crewId ?? clientNamed(m.clientName ?? c.contactName).id;
    const about = aboutOf(m);
    return { at: m.at.getTime(), deed: { id: messageKey(m.id), by: m.crewId ? "crew" : "client", who: by, ...when(m.at), answered: !open.has(m.id), kind: "say", text: words(m.body), about: about && words(about), pieces: withMessage(m.id), ...(m.broken && { broken: true, ...(m.blocking && { blocking: true }) }) } };
  });
  const push = (at: Date, deed: Bare<Deed>) => deeds.push({ at: at.getTime(), deed: { ...deed, ...when(at) } });
  for (const m of said) if (m.fixedAt && !early(m.fixedAt)) push(m.fixedAt, { id: `fixed-${m.id}`, by: "crew", who: m.fixedBy ?? "blank", kind: "fixed", problem: messageKey(m.id), ...(m.fixNote && { note: words(m.fixNote) }) });
  // saying it is still broken is a message of its own, and closes this one too
  for (const m of said) if (m.checkedAt) push(m.checkedAt, { id: `works-${m.id}`, by: "client", who: contact.id, kind: "works", problem: messageKey(m.id) });
  for (const n of work?.needs ?? []) {
    const at = gave.find((g) => g.needId === n.id)?.at;
    if (n.state !== "open") push(at ?? now, { id: `need-${n.id}`, by: "client", who: contact.id, kind: "need", task: n.id, pieces: withNeed(n.id) });
  }
  for (const x of begun) if (x.askedAtIso) push(new Date(x.askedAtIso), { id: `ready-${x.id}`, by: "crew", who: progress.find((y) => y.phaseId === x.id)?.askedBy ?? "blank", kind: "ready", strand: phaseStrand(x.id) });
  for (const x of shown) {
    if (x.answered) push(new Date(x.answered.atIso), { id: `answer-${x.id}`, by: "client", who: clientNamed(x.answered.by).id, kind: "answer", change: String(x.id), yes: x.state !== "declined" });
    const tried = x.ready;
    if (tried) push(new Date(tried.atIso), { id: `ready-${x.id}`, by: "crew", who: tried.crewId ?? "blank", kind: "ready", strand: changeStrand(x.id) });
    if (x.doneAtIso) {
      const doneAt = new Date(x.doneAtIso);
      // one finished by hand was never theirs to try, and is in all the same
      if (!tried) push(doneAt, { id: `ready-${x.id}`, by: "crew", who: "blank", kind: "ready", strand: changeStrand(x.id) });
      push(doneAt, { id: `right-${x.id}`, by: "client", who: x.doneBy ? clientNamed(x.doneBy).id : contact.id, kind: "right", strand: changeStrand(x.id) });
    }
  }
  for (const k of claims) push(k.at, { id: `paid-${k.id}`, by: "client", who: clientNamed(k.clientName).id, kind: "paid", invoice: k.invoiceId, reference: k.reference });

  /* ---- Whoever is in none of it stays out of the client's copy ---- */

  const named = new Set([...on, ...history.flatMap((h) => [h.who, ...(h.felt ?? []).flatMap((f) => f.who)]), ...planned.map((t) => t.who), ...deeds.map((d) => d.deed.who)]);
  const people = [...ours, ...others, ...theirs].filter((x) => x === contact || x === me || viewer.kind === "crew" || named.has(x.id));
  const stopped = Boolean(p.closedAt ?? p.pausedAt);
  const newest = work?.updates[0];
  return {
    facts: {
      people,
      team: on,
      ...(!lead && { unled: true }),
      stack: [],
      // one that is paused or closed isn't on its way anywhere
      liveIso: stopped && liveIso && liveIso > todayIso ? null : liveIso,
      agreed: true,
      stopped,
      branches,
      history,
      tasks: [...planned, ...needs],
      site: { address: p.siteUrl ?? "", stage: p.launchedOn && p.launchedOn <= todayIso ? "Live" : "Not live yet", days: [], sources: [], problems: [] },
      ...(work?.startedIso && { work: { startedIso: work.startedIso, phases: work.phases.map(({ id, name, state, startIso, endIso }) => ({ id, name, state, startIso, endIso })) } }),
      ...(newest && { update: { health: newest.health, phase: newest.phase, body: words(newest.body), movedTo: newest.movedTo, who: author(newest.initials), iso: newest.dayIso } }),
      ...(viewer.kind === "crew" && { resources: [...docs.map((d) => ({ id: `doc:${d.id}`, label: words(d.title), doc: { id: d.id }, who: d.by, whenIso: istDate(d.at) })), ...links.map((l) => ({ id: resourceKey(l.id), label: words(l.label), ...(l.url && { url: l.url }), ...(l.file && { piece: pieceOf(l.file) }), ...(l.messageId !== null && { sent: true }), who: l.by, whenIso: istDate(l.at) }))] }),
    },
    changes,
    deeds: deeds.sort((a, b) => a.at - b.at).map((d) => d.deed),
    work,
    lastReply: said.findLast((m) => m.crewId)?.id ?? null,
    me: me.id,
  };
}

export const loadDesk = Effect.fn("loadDesk")(function* (id: string, viewer: Viewer, now: Date = new Date()) {
  const { use } = yield* Db;
  return yield* use((db) => readDesk(db, id, viewer, now));
});

/** The change a strand is, or the phase. */
export function strandIs(strand: string): { kind: "change"; id: number } | { kind: "phase"; id: string } | null {
  const [, kind, id] = /^(change|phase):(.+)$/.exec(strand) ?? [];
  if (!kind || !id) return null;
  return kind === "phase" ? { kind, id } : /^\d+$/.test(id) ? { kind: "change", id: Number(id) } : null;
}
