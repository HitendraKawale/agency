// The back and forth on a project. Each side's acts are kept in the order they happened (`Deed`), and everything both
// sides see is worked out from them: whose turn it is, the day it goes live, what is owed, the history. Nothing derived
// is stored, so the crew's page and the client's can never disagree. Pure.
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import type { ClientOverview } from "@/lib/platform/client";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import type { ClientMoney } from "@/lib/platform/money";
import { goLive, moveTask, type Branch, type Commit, type Problem, type ProjectFacts, type Task } from "@/lib/platform/project";
import { paymentAmounts, total } from "@/lib/proposals/content";
import type { ProposalRecord } from "@/lib/proposals/load";

export type Side = "crew" | "client";

/** Something sent with words or without them. `src` is missing when it is too big to keep here. */
export type Piece = { id: string; name: string; kind: "image" | "pdf" | "voice" | "file"; src?: string; seconds?: number; /** 0 to 1, for a voice note's shape */ peaks?: number[] };

/** One act. `by` is the side and `who` the person. */
export type Act =
  | { kind: "say"; text: string; about: string | null; pieces: Piece[]; /** they are telling us something is broken */ broken?: boolean; /** the message this answers */ to?: string; /** they tried it and it isn't right yet: the strand goes back to us */ back?: string }
  | { kind: "answer"; change: string; yes: boolean }
  /** we built it and they can try it; `right` is their second yes, the one that brings its line home */
  | { kind: "ready"; strand: string }
  | { kind: "right"; strand: string }
  | { kind: "need"; task: string; pieces: Piece[] }
  /** the client says they paid; the crew recording it is what counts */
  | { kind: "paid"; invoice: number; reference: string }
  | { kind: "received"; invoice: number }
  /** a problem they told us about is mended */
  | { kind: "fixed"; problem: string }
  | { kind: "sign"; version: number; name: string; company: string; path: string }
  | { kind: "react"; commit: string; emoji: string; on: boolean }
  | { kind: "move"; task: string; days: number }
  | { kind: "team"; team: string[] };
export type Deed = { id: string; by: Side; who: string; iso: string; time: string } & Act;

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
  | { kind: "pay"; id: string; invoice: InvoiceRecord }
  | { kind: "need"; id: string; task: Task };
export type Feeling = { emoji: string; who: string[] };
type Said = Extract<Deed, { kind: "say" }>;

export type DeskBase = { facts: ProjectFacts; money: ClientMoney | null; changes: NonNullable<ClientOverview["forClient"]>["changes"]; record: ProposalRecord | null; todayIso: string };
export type Desk = {
  tasks: Task[];
  team: string[];
  /** the day agreed with the client, and the day it goes live once every task has had its days */
  agreedIso: string | null;
  liveIso: string | null;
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
  /** asked for and given */
  given: ReadonlySet<string>;
  /** what the client has to do next, what moves the launch first */
  turns: Turn[];
  /** what they asked that nobody has answered, oldest first */
  open: Said[];
};

export const CONTRACT = "Contract";
export const aboutLine = (title: string) => `${CONTRACT}, ${title}`;

/** How far ahead something we need from them becomes their turn. */
const AHEAD = 7;

/** How many days a change adds to the launch. */
export const daysOf = (c: Pick<Change, "goLive">) => daysBetween(c.goLive.fromIso, c.goLive.toIso);
export const daysWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** The day it would go live if they agreed: never before the work is done, so it can be the day it already is. */
export const liveWith = (d: Pick<Desk, "agreedIso" | "tasks">, c: Change) => (d.agreedIso ? goLive(addDays(d.agreedIso, daysOf(c)), d.tasks) : c.goLive.toIso);

const first = (text: string) => text.trim().split("\n")[0] ?? "";
const count = (n: number, one: string, many = `${one}s`) => (n === 1 ? `a ${one}` : `${n} ${many}`);

/** "Sent 3 photos and a voice note" */
export function sentLine(pieces: readonly Piece[]): string {
  const of = (kind: Piece["kind"]) => pieces.filter((p) => p.kind === kind).length;
  const parts = [of("image") && count(of("image"), "photo"), of("voice") && count(of("voice"), "voice note"), of("pdf") && count(of("pdf"), "PDF"), of("file") && count(of("file"), "file")].filter((p) => p !== 0);
  return parts.length > 1 ? `Sent ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : `Sent ${parts[0] ?? "nothing"}`;
}

/** What each side asked that the other hasn't answered: an answer names the message, or is a later one about the same thing. What they sent back is answered by having it to try again. */
export const unanswered = (deeds: readonly Deed[], from: Side): Said[] =>
  deeds.filter((d, i): d is Said => d.kind === "say" && d.by === from && !deeds.slice(i + 1).some((e) => (e.kind === "say" && e.by !== from && (e.to === d.id || (d.about !== null && e.about === d.about))) || (e.kind === "ready" && e.strand === d.back)));

/** Where a strand has got to, from what was done to it. `built` is work that needs no price: it starts being built. */
export function stageOf(id: string, change: Pick<Change, "id" | "title"> | null, deeds: readonly Deed[]): Stage {
  let stage: Stage = change ? "priced" : "building";
  let asked: string | null = null;
  for (const d of deeds) {
    if (d.kind === "answer" && d.change === change?.id) stage = d.yes ? "building" : "out";
    else if (d.kind === "ready" && d.strand === id && stage === "building") stage = "ready";
    else if (d.kind === "right" && d.strand === id && stage === "ready") stage = "in";
    else if (d.kind === "say" && d.back === id && stage === "ready") stage = "building";
    else if (d.kind === "say" && d.by === "client" && d.about === change?.title) asked = d.id;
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
  const planned = facts.liveIso ?? (plan.length ? goLive("", plan) : null);
  const tasks = [...facts.tasks, ...plan].map((t) => (moved.get(t.id) ? moveTask(t, moved.get(t.id)!) : t));
  const team = last("team", () => true)?.team ?? facts.team;

  const open = unanswered(deeds, "client");
  const changes = base.changes.map((c): Change => {
    const said = last("answer", (d) => d.change === c.id);
    return { ...c, answer: said ? (said.yes ? "yes" : "no") : null, asked: open.some((o) => o.about === c.title) };
  });
  const yes = changes.filter((c) => c.answer === "yes");
  // each change they agreed to moves the launch by its own days, on top of the others
  const agreedIso = planned && yes.reduce((iso, c) => addDays(iso, daysOf(c)), planned);
  const liveIso = agreedIso && goLive(agreedIso, tasks);

  const received = new Set(deeds.flatMap((d) => (d.kind === "received" ? [d.invoice] : [])));
  const books: ClientMoney | null = base.money ?? (at ? { invoices: [], toInvoice: paymentAmounts(at.content).map((amountPaise, i) => ({ title: at.content.payments[i]!.when, label: `${at.content.payments[i]!.share}%`, amountPaise, monthly: false, whenIso: at.content.payments[i]!.aboutIso })), tax: { word: "No GST", why: "" } } : null);
  const money = books && {
    ...books,
    invoices: books.invoices.map((i) => (received.has(i.id) && isUnpaid(i.state) ? { ...i, receivedPaise: i.receivedPaise + owed(i), state: "paid" as const } : i)),
    toInvoice: [...books.toInvoice, ...yes.map((c) => ({ title: c.title, label: stageOf(c.branch ?? c.id, c, deeds) === "in" ? "ready to invoice" : "once it is right", amountPaise: c.billedPaise ?? c.pricePaise, monthly: false, whenIso: null }))],
    maintenance: books.maintenance && { ...books.maintenance, startsIso: liveIso ?? books.maintenance.startsIso },
  };
  const claims = new Map(deeds.flatMap((d) => (d.kind === "paid" && !received.has(d.invoice) ? [[d.invoice, d.reference] as const] : [])));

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

  const unpaid = money?.invoices.filter((i) => isUnpaid(i.state) && !claims.has(i.id)) ?? [];
  const turns: Turn[] = [
    ...(record && !record.signed && record.versions.length > 0 && !open.some((o) => o.about?.startsWith(CONTRACT)) ? [{ kind: "sign" as const, id: "sign", record }] : []),
    ...changes.filter((c) => !c.answer && !c.asked).map((change) => ({ kind: "change" as const, id: change.id, change })),
    ...strands.filter((s) => s.stage === "ready").map((strand) => ({ kind: "try" as const, id: `try-${strand.id}`, strand })),
    ...unpaid.map((invoice) => ({ kind: "pay" as const, id: `pay-${invoice.id}`, invoice })),
    ...tasks
      .filter((t) => t.kind === "ask" && !given.has(t.id) && !open.some((o) => o.about === t.title) && t.startIso <= addDays(todayIso, AHEAD))
      .sort((a, b) => a.startIso.localeCompare(b.startIso))
      .map((task) => ({ kind: "need" as const, id: task.id, task })),
  ];

  const problems: Problem[] = [
    ...deeds
      .flatMap((d, i): Problem[] => {
        if (d.kind !== "say" || !d.broken) return [];
        // we say it is mended, or they sign off the very thing it was about
        const mended = deeds.slice(i + 1).some((e) => (e.kind === "fixed" && e.problem === d.id) || (e.kind === "need" && e.task === d.about));
        return [{ id: d.id, title: first(d.text) || sentLine(d.pieces), where: "", state: mended ? "fixed" : "open", seen: 1, whenIso: d.iso, from: d.who }];
      })
      .reverse(),
    ...(facts.site?.problems ?? []),
  ];

  return { tasks, team, agreedIso, liveIso, branches, strands, history, feelings: feelings(facts.history, deeds), money, claims, record, changes, problems, given, turns, open };
}

/** Each act as a line of the history, oldest first. Moving the same work twice is one line: where it ended up. */
function commits(base: DeskBase, deeds: readonly Deed[], tasks: readonly Task[]): Commit[] {
  return deeds.flatMap((d, i): Commit[] => {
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
        return line(text || sentLine(d.pieces), { about: d.about ?? undefined, branch: branchOf(d.about), pieces: d.pieces, detail: d.text.trim() !== text || text.length > 70 ? d.text.trim() : undefined });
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
        return line(`Says ${invoiceOf(base, d.invoice)} is paid`, { detail: d.reference ? `Their reference is ${d.reference}.` : undefined });
      case "received":
        return line(`Recorded the payment for ${invoiceOf(base, d.invoice)}`, { moment: true });
      case "sign":
        return line(`Signed the contract, version ${d.version}`, { moment: true });
      case "move": {
        const task = tasks.find((t) => t.id === d.task);
        const mine = deeds.filter((e) => e.kind === "move" && e.task === d.task);
        const net = mine.reduce((n, e) => n + (e.kind === "move" ? e.days : 0), 0);
        if (!task || mine.at(-1) !== d || net === 0) return [];
        return line(`Moved ${task.title} to ${shortDate(task.endIso)}`);
      }
      case "fixed": {
        const told = deeds.find((e) => e.id === d.problem);
        return told?.kind === "say" ? line(`Fixed: ${first(told.text) || "what you sent"}`) : [];
      }
      case "react":
      case "team":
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
export const forTheirEyes = (facts: ProjectFacts): ProjectFacts => ({ ...facts, history: facts.history.filter((c) => !c.inside) });

export const greeting = (hour: number) => (hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening");
const words = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things"];
/** "Three things need you first." */
export const needLine = (n: number, more = "") => `${words[n] ?? `${n} things`} ${n === 1 || n === 0 ? "needs" : "need"} you${more}.`;
