// The back and forth on a project. Each side's acts are kept in the order they happened (`Deed`), and everything both
// sides see is worked out from them: whose turn it is, the day it goes live, what is owed, the history. Nothing derived
// is stored, so the crew's page and the client's can never disagree. A stored project's acts are its rows
// (lib/projects/desk-load.ts), each with its line of the history already written. Pure.
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import type { ClientOverview } from "@/lib/platform/client";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import type { ClientMoney } from "@/lib/platform/money";
import { goLive, moveTask, type Branch, type Commit, type Problem, type ProjectFacts, type Resource, type SiteFacts, type Update, type Task } from "@/lib/platform/project";
import { paymentAmounts, total } from "@/lib/proposals/content";
import type { ProposalRecord } from "@/lib/proposals/load";
import { unmarked } from "@/lib/platform/words";
import { hearBy } from "@/lib/requests/promise";
import { updateTitle, type Health } from "@/lib/work/plan";

export type Side = "crew" | "client";

/** Something sent with words or without them. `src` is missing when it is too big to keep here. */
export type Piece = { id: string; name: string; kind: "image" | "pdf" | "voice" | "file"; src?: string; seconds?: number; /** 0 to 1, for a voice note's shape */ peaks?: number[] };

/** One act. `by` is the side and `who` the person. */
export type Act =
  | { kind: "say"; text: string; about: string | null; pieces: Piece[]; /** they are telling us something is broken */ broken?: boolean; /** and nobody can use the site */ blocking?: boolean; /** what we said was mended and isn't */ again?: string; /** the message this answers */ to?: string; /** they tried it and it isn't right yet: the strand goes back to us */ back?: string }
  | { kind: "answer"; change: string; yes: boolean }
  /** we built it and they can try it; `right` is their second yes, the one that brings its line home */
  | { kind: "ready"; strand: string }
  | { kind: "right"; strand: string }
  | { kind: "need"; task: string; pieces: Piece[] }
  /** the client says they paid; the crew recording it is what counts */
  | { kind: "paid"; invoice: number; reference: string }
  | { kind: "received"; invoice: number }
  /** a problem they told us about is mended, with what we changed */
  | { kind: "fixed"; problem: string; note?: string }
  /** they tried it, and it is */
  | { kind: "works"; problem: string }
  | { kind: "sign"; version: number; name: string; company: string; path: string }
  | { kind: "react"; commit: string; emoji: string; on: boolean }
  | { kind: "move"; task: string; days: number }
  /** who is on it, whoever leads it first */
  | { kind: "team"; team: string[] }
  /** a stretch of days for one of us: a new one, or what an old one is now */
  | { kind: "plan"; task: Task }
  | { kind: "unplan"; task: string }
  /** a piece of our work is finished, or isn't after all */
  | { kind: "done"; task: string; on: boolean }
  /** we looked, and the payment they told us about isn't here */
  | { kind: "unpaid"; invoice: number }
  /** where the site can be seen */
  | { kind: "link"; url: string }
  /** how it is going, for the client to read */
  | { kind: "update"; phaseId: string; phase: string; health: Health; body: string; movedTo: string | null }
  /** something the work needs to hand, or what an old one is called now; `unkeep` takes it off */
  | { kind: "keep"; resource: string; label: string; url?: string; piece?: Piece }
  | { kind: "unkeep"; resource: string }
  /** a document as it was last saved, on the samples; a stored one saves itself (lib/projects/docs.ts) */
  | { kind: "doc"; doc: number; title: string; body: string; rev: number };
export type Deed = { id: string; by: Side; who: string; iso: string; time: string; /** it is stored, and so is its line of the history */ told?: boolean; /** a stored message that has had its answer */ answered?: boolean } & Act;

export type Change = NonNullable<ClientOverview["forClient"]>["changes"][number] & { answer: "yes" | "no" | null; /** they asked us something about it, and we haven't answered */ asked: boolean };
/**
 * A strand is one piece of work on its way into the project: a line on the timeline. A change starts with a price and takes
 * two yeses, one to the price and one to the result; work that is in the contract takes only the second.
 */
export const stages = ["asked", "priced", "building", "ready", "in", "out"] as const;
export type Stage = (typeof stages)[number];
export type Strand = { id: string; title: string; stage: Stage; change: Change | null; /** whoever of ours last worked on it, which isn't whoever said it was ready */ who: string | null; /** its part of the history, newest first */ commits: Commit[] };

export type Turn =
  | { kind: "sign"; id: string; record: ProposalRecord }
  | { kind: "change"; id: string; change: Change }
  | { kind: "try"; id: string; strand: Strand }
  /** we mended what they told us about, and ask if it works for them */
  | { kind: "check"; id: string; problem: Problem }
  | { kind: "pay"; id: string; invoice: InvoiceRecord }
  | { kind: "need"; id: string; task: Task };
export type Feeling = { emoji: string; who: string[] };
type Said = Extract<Deed, { kind: "say" }>;

export type DeskBase = { facts: ProjectFacts; money: ClientMoney | null; changes: NonNullable<ClientOverview["forClient"]>["changes"]; record: ProposalRecord | null; todayIso: string };
export type Desk = {
  tasks: Task[];
  team: string[];
  /** who answers the client */
  leadId: string | null;
  /** the day agreed with the client, and the day it goes live once every task has had its days */
  agreedIso: string | null;
  liveIso: string | null;
  /** the day agreed stands, whatever our own work does (ProjectFacts.agreed) */
  agreed: boolean;
  branches: Branch[];
  strands: Strand[];
  /** newest first */
  history: Commit[];
  feelings: ReadonlyMap<string, Feeling[]>;
  money: ClientMoney | null;
  /** invoices they say they have paid and we haven't seen yet, with their reference */
  claims: ReadonlyMap<number, string>;
  record: ProposalRecord | null;
  changes: Change[];
  problems: Problem[];
  site: SiteFacts | null;
  /** newest first */
  resources: Resource[];
  /** the newest word on how it is going */
  update: Update | null;
  /** asked for and given */
  given: ReadonlySet<string>;
  /** our work that runs past the day agreed with the client, on a project where it can't move that day */
  late: Task[];
  /** what the client has to do next, what moves the launch first */
  turns: Turn[];
  /** what they asked that nobody has answered, oldest first */
  open: Said[];
  /** everything either side wrote, oldest first */
  said: Said[];
};

export const CONTRACT = "Contract";
/** How a message about one line of it starts. */
export const ABOUT_CONTRACT = `${CONTRACT}, `;
export const aboutLine = (title: string) => `${ABOUT_CONTRACT}${title}`;

/**
 * What was written about a part of the contract, oldest first: what names it, and the answers to that. `abouts` is how a
 * message names the part, by every title it has had, so a line that is renamed keeps its question.
 */
export function talkOn(said: readonly Said[], abouts: readonly string[]): Said[] {
  const about = new Set(abouts);
  const ids = new Set<string>();
  return said.filter((m) => {
    const on = (m.about !== null && about.has(m.about)) || (m.to !== undefined && ids.has(m.to));
    if (on) ids.add(m.id);
    return on;
  });
}
/** What line `id` is called in any version, `title` being what it is called in the one that is read. */
export const titlesOf = (record: Pick<ProposalRecord, "versions">, id: string, title: string) => [...new Set([title, ...record.versions.flatMap((v) => v.content.phases.flatMap((p) => p.lines.filter((l) => l.id === id).map((l) => l.title)))])];

/** How long we ask whether what we mended works. Said nothing, it does. */
const CHECK_DAYS = 7;

/** How far ahead something we need from them becomes their turn. */
const AHEAD = 7;

/** How many days a change adds to the launch. */
export const daysOf = (c: Pick<Change, "goLive">) => daysBetween(c.goLive.fromIso, c.goLive.toIso);
export const daysWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** The day it would go live if they agreed: never before the work is done, so it can be the day it already is. */
export const liveWith = (d: Pick<Desk, "agreedIso" | "tasks" | "agreed">, c: Change) => {
  if (!d.agreedIso) return c.goLive.toIso;
  const iso = addDays(d.agreedIso, daysOf(c));
  return d.agreed ? iso : goLive(iso, d.tasks);
};

const first = (text: string) => unmarked(text.trim().split("\n")[0] ?? "");
const count = (n: number, one: string, many = `${one}s`) => (n === 1 ? `a ${one}` : `${n} ${many}`);

/** "Sent 3 photos and a voice note" */
export function sentLine(pieces: readonly Piece[]): string {
  const of = (kind: Piece["kind"]) => pieces.filter((p) => p.kind === kind).length;
  const parts = [of("image") && count(of("image"), "photo"), of("voice") && count(of("voice"), "voice note"), of("pdf") && count(of("pdf"), "PDF"), of("file") && count(of("file"), "file")].filter((p) => p !== 0);
  return parts.length > 1 ? `Sent ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : `Sent ${parts[0] ?? "nothing"}`;
}

/** As much as a line of news says at once. */
const HEADLINE = 80;
/** An update as a line of news: the day that moved, or the first thing it says when that is short, or else how it is going. `detail` is what the line leaves out. */
export function newsOf(u: Pick<Update, "phase" | "movedTo" | "body" | "health">): { text: string; detail?: string } {
  const said = first(u.body);
  const text = u.movedTo ? `${u.phase} now ends ${shortDate(u.movedTo)}` : said.length <= HEADLINE ? said : updateTitle(u);
  return unmarked(u.body.trim()) === text ? { text } : { text, detail: u.body.trim() };
}

/** What each side asked that the other hasn't answered: an answer names the message, or is a later one about the same thing. What they sent back is answered by having it to try again. */
export const unanswered = (deeds: readonly Deed[], from: Side): Said[] =>
  deeds.filter((d, i): d is Said => d.kind === "say" && d.by === from && !d.answered && !deeds.slice(i + 1).some((e) => (e.kind === "say" && e.by !== from && (e.to === d.id || (d.about !== null && e.about === d.about))) || (e.kind === "ready" && e.strand === d.back) || (e.kind === "fixed" && e.problem === d.id)));

/** Where a strand has got to, from what was done to it. `built` is work that needs no price: it starts being built. */
export function stageOf(id: string, change: Pick<Change, "id" | "title"> | null, deeds: readonly Deed[]): Stage {
  let stage: Stage = change ? "priced" : "building";
  let asked: string | null = null;
  for (const d of deeds) {
    if (d.kind === "answer" && d.change === change?.id) stage = d.yes ? "building" : "out";
    else if (d.kind === "ready" && d.strand === id && stage === "building") stage = "ready";
    else if (d.kind === "right" && d.strand === id && stage === "ready") stage = "in";
    else if (d.kind === "say" && d.back === id && stage === "ready") stage = "building";
    else if (d.kind === "say" && d.by === "client" && d.about === change?.title && !d.answered) asked = d.id;
    else if (d.kind === "say" && d.by === "crew" && asked && (d.to === asked || d.about === change?.title)) asked = null;
  }
  return stage === "priced" && asked ? "asked" : stage;
}

export function settle(base: DeskBase, deeds: readonly Deed[]): Desk {
  const { facts, todayIso } = base;
  const last = <K extends Act["kind"]>(kind: K, is: (d: Extract<Deed, { kind: K }>) => boolean) => deeds.findLast((d): d is Extract<Deed, { kind: K }> => d.kind === kind && is(d as Extract<Deed, { kind: K }>));

  const moved = new Map<string, number>();
  for (const d of deeds) if (d.kind === "move") moved.set(d.task, (moved.get(d.task) ?? 0) + d.days);
  const signing = last("sign", () => true);
  const at = signing && !base.record?.signed ? base.record?.versions.find((v) => v.version === signing.version) : undefined;
  // once it is signed, its phases are the work and it goes live the day after the last, until there is a closer plan
  const plan = !facts.liveIso && at ? at.content.phases.flatMap((p): Task[] => (p.startIso && p.endIso ? [{ id: p.id, who: facts.team[0] ?? "", title: p.name, startIso: p.startIso, endIso: p.endIso, kind: "work" }] : [])) : [];
  // an update of ours that moves the last phase moves the launch with it; a stored one has moved it already
  const shifted = deeds.findLast((d): d is Extract<Deed, { kind: "update" }> => d.kind === "update" && !d.told && d.movedTo !== null && d.phaseId === facts.work?.phases.at(-1)?.id)?.movedTo;
  const planned = (shifted ? addDays(shifted, 1) : null) ?? facts.liveIso ?? (plan.length ? goLive("", plan) : null);
  const drawn = new Map([...facts.tasks, ...plan].map((t) => [t.id, t]));
  for (const d of deeds) {
    if (d.kind === "plan") drawn.set(d.task.id, d.task);
    else if (d.kind === "unplan") drawn.delete(d.task);
    else if (d.kind === "done") {
      const t = drawn.get(d.task);
      if (t) drawn.set(t.id, { ...t, doneIso: d.on ? d.iso : undefined });
    }
  }
  const tasks = [...drawn.values()].map((t) => (moved.get(t.id) ? moveTask(t, moved.get(t.id)!) : t));
  const put = last("team", () => true)?.team;
  const team = put ?? facts.team;
  const leadId = (put || !facts.unled ? team[0] : undefined) ?? null;

  const open = unanswered(deeds, "client");
  const changes = base.changes.map((c): Change => {
    const said = last("answer", (d) => d.change === c.id);
    return { ...c, answer: said ? (said.yes ? "yes" : "no") : null, asked: open.some((o) => o.about === c.title) };
  });
  const yes = changes.filter((c) => c.answer === "yes");
  // each change they agreed to moves the launch by its own days, on top of the others
  const agreedIso = planned && yes.reduce((iso, c) => addDays(iso, daysOf(c)), planned);
  const liveIso = agreedIso && (facts.agreed ? agreedIso : goLive(agreedIso, tasks));
  const late = facts.agreed && agreedIso ? tasks.filter((t) => t.kind === "work" && !t.doneIso && t.endIso >= agreedIso) : [];

  const received = new Set(deeds.flatMap((d) => (d.kind === "received" ? [d.invoice] : [])));
  const books: ClientMoney | null = base.money ?? (at ? { invoices: [], toInvoice: paymentAmounts(at.content).map((amountPaise, i) => ({ title: at.content.payments[i]!.when, label: `${at.content.payments[i]!.share}%`, amountPaise, monthly: false, whenIso: at.content.payments[i]!.aboutIso })), tax: { word: "No GST", why: "" } } : null);
  const money = books && {
    ...books,
    invoices: books.invoices.map((i) => (received.has(i.id) && isUnpaid(i.state) ? { ...i, receivedPaise: i.receivedPaise + owed(i), state: "paid" as const } : i)),
    // one that is stored is in the books already
    toInvoice: [...books.toInvoice, ...yes.filter((c) => !last("answer", (d) => d.change === c.id)?.told).map((c) => ({ title: c.title, label: stageOf(c.branch ?? c.id, c, deeds) === "in" ? "ready to invoice" : "once it is right", amountPaise: c.billedPaise ?? c.pricePaise, monthly: false, whenIso: null }))],
    maintenance: books.maintenance && { ...books.maintenance, startsIso: liveIso ?? books.maintenance.startsIso },
  };
  const claims = new Map<number, string>();
  for (const d of deeds) {
    if (d.kind === "paid" && !received.has(d.invoice) && books?.invoices.some((i) => i.id === d.invoice && isUnpaid(i.state))) claims.set(d.invoice, d.reference);
    else if (d.kind === "unpaid") claims.delete(d.invoice);
  }

  const record: ProposalRecord | null =
    base.record && signing && at
      ? { ...base.record, signed: { version: at.version, plan: "fixed", pricePaise: total(at.content), signerName: signing.name, company: signing.company, poNumber: null, signature: signing.path, dayIso: signing.iso } }
      : base.record;

  const given = new Set(deeds.flatMap((d) => (d.kind === "need" ? [d.task] : [])));
  const history = [...commits(base, deeds, tasks).reverse(), ...facts.history];
  const strands = facts.branches.map((b): Strand => {
    const change = changes.find((c) => (c.branch ?? c.id) === b.id) ?? null;
    const mine = history.filter((c) => c.branch === b.id || c.merges === b.id);
    const title = change?.title ?? b.label;
    return { id: b.id, title, change, stage: b.state ? stageOf(b.id, change, deeds) : "in", who: (mine.find((c) => !c.moment && facts.team.includes(c.who)) ?? mine.find((c) => facts.team.includes(c.who)))?.who ?? null, commits: mine };
  });
  // yellow is theirs to answer, green is ours to do, and what is settled has no colour
  const colour: Record<Stage, Branch["state"]> = { asked: "active", priced: "waiting", building: "active", ready: "waiting", in: undefined, out: undefined };
  const branches = facts.branches.map((b) => ({ ...b, state: colour[strands.find((s) => s.id === b.id)!.stage] }));

  const problems: Problem[] = [
    ...deeds
      .flatMap((d, i): Problem[] => {
        if (d.kind !== "say" || !d.broken) return [];
        const after = deeds.slice(i + 1);
        const fixed = after.find((e): e is Extract<Deed, { kind: "fixed" }> => e.kind === "fixed" && e.problem === d.id);
        // we say it is mended, or they sign off the very thing it was about
        const mended = fixed ?? after.find((e) => e.kind === "need" && e.task === d.about);
        const waiting = !mended && open.some((o) => o.id === d.id);
        return [{ id: d.id, title: first(d.text) || sentLine(d.pieces), where: "", state: mended ? "fixed" : "open", seen: 1, whenIso: d.iso, from: d.who, ...(d.blocking && { blocking: true }), ...(fixed?.note && { note: fixed.note }), ...(fixed && { who: fixed.who }), ...(!mended && !waiting && { answered: true }), ...(waiting && { byIso: hearBy(new Date(`${d.iso}T${d.time}:00+05:30`), Boolean(d.blocking)) }) }];
      })
      .reverse(),
    ...(facts.site?.problems ?? []),
  ];
  /** mended in the last week, and they haven't said whether it works */
  const toCheck = problems.filter((p) => deeds.some((d) => d.kind === "fixed" && d.problem === p.id && daysBetween(d.iso, todayIso) < CHECK_DAYS) && !deeds.some((d) => (d.kind === "works" && d.problem === p.id) || (d.kind === "say" && d.again === p.id)));

  const unpaid = money?.invoices.filter((i) => isUnpaid(i.state) && !claims.has(i.id)) ?? [];
  const site = last("link", () => true);
  const todo: Turn[] = [
    ...(record && !record.signed && record.versions.length > 0 && !open.some((o) => o.about?.startsWith(CONTRACT)) ? [{ kind: "sign" as const, id: "sign", record }] : []),
    ...changes.filter((c) => !c.answer && !c.asked).map((change) => ({ kind: "change" as const, id: change.id, change })),
    ...strands.filter((s) => s.stage === "ready").map((strand) => ({ kind: "try" as const, id: `try-${strand.id}`, strand })),
    ...toCheck.map((problem) => ({ kind: "check" as const, id: `check-${problem.id}`, problem })),
    ...unpaid.map((invoice) => ({ kind: "pay" as const, id: `pay-${invoice.id}`, invoice })),
    ...tasks
      .filter((t) => t.kind === "ask" && !given.has(t.id) && !open.some((o) => o.about === t.title) && t.startIso <= addDays(todayIso, AHEAD))
      .sort((a, b) => a.startIso.localeCompare(b.startIso))
      .map((task) => ({ kind: "need" as const, id: task.id, task })),
  ];

  const posted = last("update", () => true);
  const update = posted ? { health: posted.health, phase: posted.phase, body: posted.body, movedTo: posted.movedTo, who: posted.who, iso: posted.iso } : (facts.update ?? null);
  const kept = new Map((facts.resources ?? []).map((r) => [r.id, r]));
  for (const d of deeds) {
    if (d.kind === "doc") kept.set(`doc:${d.doc}`, { id: `doc:${d.doc}`, label: d.title, doc: { id: d.doc, body: d.body, rev: d.rev }, who: d.who, whenIso: d.iso });
    else if (d.kind === "unkeep") kept.delete(d.resource);
    else if (d.kind === "keep") {
      const was = kept.get(d.resource);
      kept.set(d.resource, was ? { ...was, label: d.label } : { id: d.resource, label: d.label, ...(d.url && { url: d.url }), ...(d.piece && { piece: d.piece }), who: d.who, whenIso: d.iso });
    }
  }
  // the client has a file once it has gone with a message
  const gone = new Set(deeds.flatMap((d) => (d.kind === "say" && d.by === "crew" ? d.pieces.map((p) => p.id) : [])));
  const resources = [...kept.values()].map((r) => (r.piece && gone.has(r.piece.id) ? { ...r, sent: true } : r)).sort((a, b) => b.whenIso.localeCompare(a.whenIso));

  // while it is paused or closed only money is asked for, and whether what we mended since works
  const turns = facts.stopped ? todo.filter((t) => t.kind === "pay" || (t.kind === "check" && facts.cared)) : todo;

  return { tasks, team, leadId, site: facts.site && { ...facts.site, address: site?.url ?? facts.site.address }, late, agreedIso, liveIso, agreed: Boolean(facts.agreed), branches, strands, history, feelings: feelings(facts.history, deeds), money, claims, record, changes, problems, resources, update, given, turns, open, said: deeds.filter((d) => d.kind === "say") };
}

/** Each act as a line of the history, oldest first. Moving the same work twice is one line: where it ended up. */
function commits(base: DeskBase, deeds: readonly Deed[], tasks: readonly Task[]): Commit[] {
  return deeds.flatMap((d, i): Commit[] => {
    if (d.told) return [];
    const line = (text: string, more: Partial<Commit> = {}): Commit[] => [{ id: d.id, text, who: d.who, whenIso: d.iso, time: d.time, branch: "main", ...more }];
    /** the line something belongs on, while that line is still open */
    const branchOf = (about: string | null) => {
      const change = base.changes.find((c) => c.title === about);
      const branch = base.facts.branches.find((b) => b.state && (b.id === (change?.branch ?? change?.id) || b.label === about));
      return branch && !["in", "out"].includes(stageOf(branch.id, change ?? null, deeds.slice(0, i))) ? branch.id : "main";
    };
    const strandTitle = (id: string) => base.changes.find((c) => (c.branch ?? c.id) === id)?.title ?? base.facts.branches.find((b) => b.id === id)?.label ?? id;
    switch (d.kind) {
      case "say": {
        const text = first(d.text);
        return line(text || sentLine(d.pieces), { about: d.about ?? undefined, branch: branchOf(d.about), pieces: d.pieces, detail: unmarked(d.text.trim()) !== text || text.length > 70 ? d.text.trim() : undefined });
      }
      case "answer": {
        const change = base.changes.find((c) => c.id === d.change);
        // only the newest answer counts, so an older one isn't in the history as a yes
        if (!change || deeds.slice(i + 1).some((e) => e.kind === "answer" && e.change === d.change)) return [];
        const branch = branchOf(change.title);
        if (!d.yes) return line(`Said no to ${change.title}`, { branch });
        return line(`Agreed to ${change.title}`, { moment: true, branch, detail: daysOf(change) ? `It adds ${daysWord(daysOf(change))}. We start on it now.` : "We start on it now." });
      }
      case "ready":
        return line(`${strandTitle(d.strand)} is ready to try`, { moment: true, branch: branchOf(strandTitle(d.strand)) });
      case "right": {
        const on = branchOf(strandTitle(d.strand));
        return line(`Said yes to ${strandTitle(d.strand)}`, { moment: true, merges: on === "main" ? undefined : on });
      }
      case "need":
        return line(d.pieces.length ? `${sentLine(d.pieces)} for ${titleOf(tasks, d.task)}` : `Gave ${titleOf(tasks, d.task)}`, { pieces: d.pieces });
      case "paid":
        return line(`Says ${invoiceOf(base, d.invoice)} is paid`, { detail: d.reference ? `Their reference is ${d.reference}.` : undefined, shows: { kind: "invoice", id: d.invoice } });
      case "received":
        return line(`Recorded the payment for ${invoiceOf(base, d.invoice)}`, { moment: true, shows: { kind: "invoice", id: d.invoice } });
      case "sign":
        return line(`Signed the contract, version ${d.version}`, { moment: true, shows: { kind: "version", version: d.version } });
      case "move": {
        const task = tasks.find((t) => t.id === d.task);
        const mine = deeds.filter((e) => e.kind === "move" && e.task === d.task);
        const net = mine.reduce((n, e) => n + (e.kind === "move" ? e.days : 0), 0);
        if (!task || mine.at(-1) !== d || net === 0) return [];
        return line(`Moved ${task.title} to ${shortDate(task.endIso)}`);
      }
      case "fixed": {
        const told = deeds.find((e) => e.id === d.problem);
        return told?.kind === "say" ? line(`Fixed: ${first(told.text) || "what you sent"}`, { detail: d.note || undefined }) : [];
      }
      case "works": {
        const told = deeds.find((e) => e.id === d.problem);
        return told?.kind === "say" ? line(`Says it works now: ${first(told.text) || sentLine(told.pieces)}`) : [];
      }
      case "plan": {
        const was = base.facts.tasks.find((t) => t.id === d.task.id);
        return line(was ? `Changed ${d.task.title}` : `Planned ${d.task.title}, ${shortDate(d.task.startIso)} to ${shortDate(d.task.endIso)}`);
      }
      case "unplan": {
        const was = base.facts.tasks.find((t) => t.id === d.task);
        return was ? line(`Took ${was.title} off the calendar`) : [];
      }
      case "update":
        return line(newsOf(d).text, { moment: true, health: d.health, about: d.phase, detail: newsOf(d).detail });
      case "done":
      case "doc":
      case "react":
      case "team":
      case "unpaid":
      case "link":
      case "keep":
      case "unkeep":
        return [];
    }
  });
}
const titleOf = (tasks: readonly Task[], id: string) => tasks.find((t) => t.id === id)?.title ?? id;
const invoiceOf = (base: DeskBase, id: number) => base.money?.invoices.find((i) => i.id === id)?.title ?? "an invoice";

function feelings(history: readonly Commit[], deeds: readonly Deed[]): Map<string, Feeling[]> {
  const all = new Map(history.flatMap((c) => (c.felt ? [[c.id, c.felt.map((f) => ({ ...f, who: [...f.who] }))] as const] : [])));
  for (const d of deeds) {
    if (d.kind !== "react") continue;
    const on = all.get(d.commit) ?? [];
    const was = on.find((f) => f.emoji === d.emoji) ?? { emoji: d.emoji, who: [] };
    const who = d.on ? [...new Set([...was.who, d.who])] : was.who.filter((w) => w !== d.who);
    const next = on.some((f) => f.emoji === d.emoji) ? on.map((f) => (f.emoji === d.emoji ? { ...f, who } : f)) : [...on, { emoji: d.emoji, who }];
    all.set(d.commit, next.filter((f) => f.who.length > 0));
  }
  return all;
}

/** What a client may be sent of a project's facts: nothing the crew said among themselves. */
export const forTheirEyes = (facts: ProjectFacts): ProjectFacts => ({ ...facts, resources: undefined, history: facts.history.filter((c) => !c.inside) });

export const greeting = (hour: number) => (hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening");
const words = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things"];
/** "Three things need you first." */
export const needLine = (n: number, more = "") => `${words[n] ?? `${n} things`} ${n === 1 || n === 0 ? "needs" : "need"} you${more}.`;
