// A button on a project's own pages (an `Act`, lib/platform/desk.ts) as the write that stores it, for the crew and for the
// client. The pages show the act at once and send the same one here; what comes back is how to take it back, if it can be.
// Who may press each is `crewTakes`; what a client may press is checked in each write.
import { Effect, Schema } from "effect";
import { approveChange, answerChange, sendBackChange, setChangeReady, undoChangeReady } from "@/lib/changes/write";
import type { Ability } from "@/lib/crew/access";
import { Db } from "@/lib/db/db";
import { readProjectChanges } from "@/lib/changes/load";
import { replyToClient, undoReply } from "@/lib/inbox/write";
import { claimPaid, notHereYet } from "@/lib/invoices/claim";
import type { Act } from "@/lib/platform/desk";
import type { Task } from "@/lib/platform/project";
import { acceptProposal } from "@/lib/proposals/write";
import { healths } from "@/lib/work/plan";
import { approvePhase, askApproval, postUpdate, sendBack, sendNeed, undoWork } from "@/lib/work/write";
import { resourceKey, strandIs, taskKey } from "./desk-load";
import { dropTask, finishTask, markFixed, moveTask, planTask, react, sayToCrew, sayWorks, setSiteUrl, setTeam, undoFixed, type StoredTask } from "./desk-write";
import type { Editor } from "./edit";
import { EditRefused } from "./edit";
import { dropLink, keepLink } from "./links";

/* ---- What a page sends ---- */

const Id = Schema.String.check(Schema.isMaxLength(200));
const Iso = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
const Words = Schema.String.check(Schema.isMaxLength(6000));
// only which file it is: the rest of it is stored
const Pieces = Schema.Array(Schema.Struct({ id: Id }));
const PressedAct = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("say"), text: Words, about: Schema.NullOr(Id), pieces: Pieces, broken: Schema.optional(Schema.Boolean), blocking: Schema.optional(Schema.Boolean), again: Schema.optional(Id), to: Schema.optional(Id), back: Schema.optional(Id) }),
  Schema.Struct({ kind: Schema.Literal("answer"), change: Id, yes: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literals(["ready", "right"]), strand: Id }),
  Schema.Struct({ kind: Schema.Literal("need"), task: Id, pieces: Pieces }),
  Schema.Struct({ kind: Schema.Literal("paid"), invoice: Schema.Number, reference: Words }),
  Schema.Struct({ kind: Schema.Literal("unpaid"), invoice: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("fixed"), problem: Id, note: Schema.optional(Words) }),
  Schema.Struct({ kind: Schema.Literal("works"), problem: Id }),
  Schema.Struct({ kind: Schema.Literal("sign"), version: Schema.Number, name: Id, company: Id, path: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("react"), commit: Id, emoji: Id, on: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literal("move"), task: Id, days: Schema.Number }),
  Schema.Struct({ kind: Schema.Literal("team"), team: Schema.Array(Id).check(Schema.isMaxLength(50)) }),
  Schema.Struct({ kind: Schema.Literal("plan"), task: Schema.Struct({ id: Id, who: Id, title: Words, startIso: Iso, endIso: Iso }) }),
  Schema.Struct({ kind: Schema.Literal("unplan"), task: Id }),
  Schema.Struct({ kind: Schema.Literal("done"), task: Id, on: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literal("link"), url: Words }),
  Schema.Struct({ kind: Schema.Literal("update"), phaseId: Id, phase: Words, health: Schema.Literals(healths), body: Words, movedTo: Schema.NullOr(Iso) }),
  Schema.Struct({ kind: Schema.Literal("keep"), resource: Id, label: Words, url: Schema.optional(Words), piece: Schema.optional(Schema.Struct({ id: Id })) }),
  Schema.Struct({ kind: Schema.Literal("unkeep"), resource: Id }),
]);
/** What the page was showing, which a write has to have been right about. */
const Seen = Schema.Struct({
  /** the project's own rev */
  rev: Schema.Number,
  /** the newest message of ours */
  lastReply: Schema.NullOr(Schema.Number),
  /** for a price: the end date agreeing to it would set */
  endsIso: Schema.optional(Schema.NullOr(Schema.String)),
});
export const Press = Schema.Struct({ projectId: Id, act: PressedAct, seen: Seen });
export type Press = typeof Press.Type;
export type Seen = typeof Seen.Type;

/** How to take a press of ours back: the write's own undo, while it has one, or the opposite act. */
export type TakeBack = { kind: "reply"; messageId: number } | { kind: "work"; rev: number } | { kind: "ready"; change: number; rev: number } | { kind: "fixed"; messageId: number } | { kind: "act"; act: Act };
export const TakeBackOf = Schema.Struct({
  projectId: Id,
  undo: Schema.Union([
    Schema.Struct({ kind: Schema.Literals(["reply", "fixed"]), messageId: Schema.Number }),
    Schema.Struct({ kind: Schema.Literal("work"), rev: Schema.Number }),
    Schema.Struct({ kind: Schema.Literal("ready"), change: Schema.Number, rev: Schema.Number }),
  ]),
});
/** `seen` is what this moved, for the next press of a page that hasn't been read again yet. */
export type Pressed = { undo: TakeBack | null; seen?: Partial<Seen> };

/** What each press of the crew's takes. The rest aren't theirs to press here. */
export const crewTakes: Partial<Record<Act["kind"], Ability>> = { say: "clients", update: "clients", ready: "clients", fixed: "clients", react: "clients", link: "clients", unpaid: "money", move: "projects", plan: "projects", unplan: "projects", done: "projects", team: "projects", keep: "projects", unkeep: "projects" };

const numbered = (prefix: string) => (key: string): number | null => (key.startsWith(prefix) && /^\d{1,9}$/.test(key.slice(prefix.length)) ? Number(key.slice(prefix.length)) : null);
/** The stored row behind each kind of id the pages carry (./desk-load.ts). */
const messageId = numbered("m");
const taskId = numbered("task:");
const lineId = numbered("a");
const linkId = numbered("link:");
const no = (reason: string) => Effect.fail(new EditRefused({ reason }));
const ids = (pieces: readonly { id: string }[]) => pieces.map((p) => p.id);

const taskOf = (t: StoredTask): Task => ({ id: taskKey(t.id), who: t.crewId, title: t.title, startIso: t.startIso, endIso: t.endIso, kind: "work" });
const back = (act: Act): Pressed => ({ undo: { kind: "act", act } });
const nothing: Pressed = { undo: null };

/** A crew member's press. Ask for `crewTakes` first. */
export const pressCrew = Effect.fn("pressCrew")(function* ({ projectId, act, seen, by, now = new Date() }: Press & { by: Editor; now?: Date }) {
  const mine = { projectId, by, now };
  switch (act.kind) {
    case "say": {
      const to = act.to === undefined ? "none" : messageId(act.to);
      if (to === null) return yield* no(`${act.to} isn't a message`);
      const said = yield* replyToClient({ ...mine, body: act.text, after: seen.lastReply, answers: to, about: act.about, files: ids(act.pieces) });
      return { undo: { kind: "reply", messageId: said.messageId }, seen: { lastReply: said.messageId, rev: said.rev } } satisfies Pressed;
    }
    case "ready": {
      const strand = strandIs(act.strand);
      if (strand?.kind === "phase") {
        const { rev } = yield* askApproval({ ...mine, rev: seen.rev, phaseId: strand.id });
        return { undo: { kind: "work", rev }, seen: { rev } } satisfies Pressed;
      }
      if (strand?.kind !== "change") return yield* no(`${act.strand} isn't a change or a phase`);
      const { use } = yield* Db;
      const c = (yield* use((db) => readProjectChanges(db, projectId))).find((x) => x.id === strand.id);
      if (!c) return yield* no(`${projectId} has no change ${strand.id}`);
      const done = yield* setChangeReady({ id: c.id, rev: c.rev, by, now });
      return { undo: { kind: "ready", change: c.id, rev: done.rev } } satisfies Pressed;
    }
    case "fixed": {
      const id = messageId(act.problem);
      if (id === null) return yield* no(`${act.problem} isn't a message`);
      yield* markFixed({ ...mine, messageId: id, note: act.note ?? "" });
      return { undo: { kind: "fixed", messageId: id } } satisfies Pressed;
    }
    case "react": {
      const line = lineId(act.commit);
      if (line === null) return yield* no(`${act.commit} isn't a stored line`);
      yield* react({ projectId, line, emoji: act.emoji, on: act.on, from: { crewId: by.id }, now });
      return nothing;
    }
    case "link":
      return back({ kind: "link", url: (yield* setSiteUrl({ ...mine, url: act.url })).was });
    case "unpaid":
      yield* notHereYet({ ...mine, invoiceId: act.invoice });
      return nothing;
    case "team": {
      const { was, rev } = yield* setTeam({ ...mine, team: act.team });
      return { ...back({ kind: "team", team: was }), seen: { rev } };
    }
    case "plan": {
      const { task: t } = act;
      const done = yield* planTask({ ...mine, id: taskId(t.id), fields: { crewId: t.who, title: t.title, startIso: t.startIso, endIso: t.endIso } });
      return back(done.was ? { kind: "plan", task: taskOf(done.was) } : { kind: "unplan", task: taskKey(done.id) });
    }
    case "move": {
      const id = taskId(act.task);
      if (id === null) return yield* no(`${act.task} isn't a task of ours`);
      yield* moveTask({ ...mine, id, days: act.days });
      return back({ kind: "move", task: act.task, days: -act.days });
    }
    case "unplan": {
      const id = taskId(act.task);
      if (id === null) return yield* no(`${act.task} isn't a task of ours`);
      return back({ kind: "plan", task: taskOf((yield* dropTask({ ...mine, id })).was) });
    }
    case "update": {
      const { phaseId, health, body, movedTo } = act;
      const { rev } = yield* postUpdate({ ...mine, rev: seen.rev, phaseId, health, body, movedTo });
      return { undo: { kind: "work", rev }, seen: { rev } } satisfies Pressed;
    }
    case "done": {
      const id = taskId(act.task);
      if (id === null) return yield* no(`${act.task} isn't a task of ours`);
      return (yield* finishTask({ ...mine, id, on: act.on })).changed ? back({ ...act, on: !act.on }) : nothing;
    }
    case "keep": {
      const done = yield* keepLink({ ...mine, id: linkId(act.resource), label: act.label, url: act.url ?? null, fileId: act.piece?.id ?? null });
      if (done.was === "same") return nothing;
      return back(done.was === null ? { kind: "unkeep", resource: resourceKey(done.id) } : { kind: "keep", resource: resourceKey(done.id), label: done.was.label });
    }
    case "unkeep": {
      const id = linkId(act.resource);
      if (id === null) return yield* no(`${act.resource} isn't a resource`);
      const { label, url } = yield* dropLink({ ...mine, id });
      return back({ kind: "keep", resource: act.resource, label, ...(url !== undefined && { url }) });
    }
    default:
      return yield* no(`${act.kind} isn't the crew's to press`);
  }
});

/** Take one back. The opposite act is another press, so it isn't here. */
export const undoPress = Effect.fn("undoPress")(function* ({ projectId, undo, by, now = new Date() }: typeof TakeBackOf.Type & { by: Editor; now?: Date }) {
  switch (undo.kind) {
    case "reply":
      return yield* undoReply({ messageId: undo.messageId, by, now });
    case "fixed":
      return yield* undoFixed({ projectId, messageId: undo.messageId, by, now });
    case "work":
      return yield* undoWork({ projectId, rev: undo.rev, by, now });
    case "ready":
      return yield* undoChangeReady({ id: undo.change, rev: undo.rev, by, now });
  }
});

/** A press by the client signed in with `email`. None can be taken back: it has reached us. */
export const pressClient = Effect.fn("pressClient")(function* ({ projectId, act, seen, email, now = new Date() }: Press & { email: string; now?: Date }) {
  const theirs = { projectId, email, now };
  switch (act.kind) {
    case "say": {
      const files = ids(act.pieces);
      const again = act.again === undefined ? undefined : messageId(act.again);
      if (again === null) return yield* no(`${act.again} isn't a message`);
      if (act.back === undefined) return yield* sayToCrew({ ...theirs, about: act.about, body: act.text, files, broken: act.broken ?? false, blocking: act.blocking ?? false, ...(again !== undefined && { again }) });
      const strand = strandIs(act.back);
      if (!strand) return yield* no(`${act.back} isn't a change or a phase`);
      return yield* strand.kind === "phase" ? sendBack({ ...theirs, phaseId: strand.id, body: act.text, files }) : sendBackChange({ ...theirs, id: strand.id, body: act.text, files });
    }
    case "works": {
      const id = messageId(act.problem);
      if (id === null) return yield* no(`${act.problem} isn't a message`);
      return yield* sayWorks({ ...theirs, messageId: id });
    }
    case "answer":
      return yield* answerChange({ ...theirs, id: Number(act.change), accept: act.yes, toIso: seen.endsIso ?? null });
    case "right": {
      const strand = strandIs(act.strand);
      if (!strand) return yield* no(`${act.strand} isn't a change or a phase`);
      return yield* strand.kind === "phase" ? approvePhase({ ...theirs, phaseId: strand.id }) : approveChange({ ...theirs, id: strand.id });
    }
    case "need":
      return yield* sendNeed({ ...theirs, needId: act.task, note: "", files: ids(act.pieces) });
    case "paid":
      return yield* claimPaid({ ...theirs, invoiceId: act.invoice, reference: act.reference });
    case "sign":
      return yield* acceptProposal({ ...theirs, version: act.version, plan: "fixed", signerName: act.name, company: act.company, poNumber: "", signature: act.path });
    case "react": {
      const line = lineId(act.commit);
      if (line === null) return yield* no(`${act.commit} isn't a stored line`);
      return yield* react({ projectId, line, emoji: act.emoji, on: act.on, from: { email }, now });
    }
    default:
      return yield* no(`${act.kind} isn't the client's to press`);
  }
});
