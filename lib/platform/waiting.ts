// Whose move it is on a stored project, as the Client page's two columns say it. It reads what the Inbox and the
// Pipeline read, so the three agree: an Inbox item that still needs us is on us; without one, the project's `ball`
// says who has the next move and its step says what the move is. That is one card at most, since a project waits on one
// side. Once work is on, both sides have things to do at once, and the cards come from the work itself (lib/work): a phase to
// finish or to approve, what they owe us, what they say they sent. Its invoices add their own, whatever the step: a draft is on us until it is issued, and what is unpaid is on them.
import { daysLate, stateGlyph } from "@/lib/invoices/list";
import { nameOf, type InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import type { Change } from "@/lib/changes/change";
import { quoteLine, type HandoverFacts } from "@/lib/handover/handover";
import { comingLine, isNear } from "@/lib/chase/clock";
import type { ClientOverview, WaitingItem } from "./client";
import { firstName, formatRupees, istDate, shortDate } from "./format";
import type { InboxItem } from "./inbox";
import { isOpen, type PipelineRow } from "./pipeline";
import { allApproved, askedPhase, currentPhase, needDue, needsNow, nextPhase, type Work } from "@/lib/work/plan";

type Sides = Pick<ClientOverview, "onClient" | "onUs">;

/** `priced` is whether whoever looks may see prices; without them `invoices` is empty too. `item` is the project's Inbox item, if it has one: `inboxData()` leaves out paused and closed projects. */
export function waitingOn(row: PipelineRow, item: InboxItem | undefined, invoices: readonly InvoiceRecord[], todayIso: string, priced = true, work?: Work | null, changes: readonly Change[] = [], handover?: HandoverFacts | null): Sides {
  const { onUs, onClient } = work && isOpen(row.step) ? atWork(row, item, work, todayIso, priced, changes, handover) : nextMove(row, item, priced);
  const unpaid = invoices.filter((i) => isUnpaid(i.state));
  const quiet = comingUp(row, todayIso);
  const [first, ...rest] = onClient;
  // they can be nudged any day; when something is about to happen, that card has the button
  const theirs = first && !first.other && !quiet && row.wait && !row.wait.nudged ? [{ ...first, other: nudge(row) }, ...rest] : onClient;
  return { onUs: [...(quiet ? [quiet] : []), ...onUs, ...unpaid.flatMap((i) => toLookFor(i)), ...invoices.flatMap(toSend)], onClient: [...theirs, ...unpaid.filter((i) => !i.claim).map((i) => toPay(i, todayIso))] };
}

const nudge = (row: PipelineRow) => ({ label: `Nudge ${firstName(row.contact.name)}`, quiet: "nudge" as const });

/** What the clock on a quiet client does next (lib/chase), three days before it does, or the email that didn't go. */
function comingUp(row: PipelineRow, todayIso: string): WaitingItem | null {
  const next = row.wait?.next ?? null;
  if (!row.wait || !isNear(next, todayIso)) return null;
  const name = firstName(row.contact.name);
  const card = { id: `quiet-${row.id}`, title: `Quiet for ${row.wait.days} days`, other: { label: "Stop the clock", quiet: "hold" as const } };
  if (next.state === "failed") return { ...card, glyph: "failed", title: `Email to ${name}`, body: "The warning didn't send. Nothing more happens until it does.", action: { label: "Try again", quiet: "resend" } };
  const line = { ...card, glyph: "waiting" as const, body: comingLine(next, name, todayIso) };
  return row.wait.nudged ? { ...line, body: `${line.body} Nudged today.`, action: card.other, other: undefined } : { ...line, action: nudge(row) };
}

const openInvoice = (i: InvoiceRecord) => ({ label: "Open invoice", href: `/admin/invoices/${i.id}` });

function toSend(i: InvoiceRecord): WaitingItem[] {
  const card = { id: `invoice-${i.id}`, action: openInvoice(i) };
  if (i.state === "draft") return [{ ...card, glyph: "draft", title: "Draft invoice", body: `${i.title}, ${formatRupees(i.totalPaise)}. Check it and issue it.` }];
  if (i.email === "failed") return [{ ...card, glyph: "failed", title: `Email with ${nameOf(i)}`, body: "It didn't send." }];
  return [];
}

/** They say it is paid: ours to look for, and then to record or to say it isn't here. */
function toLookFor(i: InvoiceRecord): WaitingItem[] {
  if (!i.claim) return [];
  return [{ id: `claim-${i.id}`, glyph: "issued", title: `${firstName(i.claim.by)} says ${nameOf(i)} is paid`, body: `Look for ${formatRupees(owed(i))}${i.claim.reference ? `, reference ${i.claim.reference}` : ""}.`, action: openInvoice(i) }];
}

function toPay(i: InvoiceRecord, todayIso: string): WaitingItem {
  const when = i.state === "overdue" ? daysLate(i, todayIso) : `due ${shortDate(i.dueIso ?? todayIso)}`;
  return { id: `pay-${i.id}`, glyph: stateGlyph[i.state], title: `Invoice ${nameOf(i)}`, body: `${formatRupees(owed(i))}, ${when}.`, action: openInvoice(i) };
}

function nextMove(row: PipelineRow, item: InboxItem | undefined, priced: boolean): Sides {
  if (item && !item.answered && !item.spam) return { onUs: [toAnswer(item, row)], onClient: [] };
  if (!isOpen(row.step)) return { onUs: [], onClient: [] };
  return row.ball === "us" ? { onUs: [ourMove(row, priced)], onClient: [] } : { onUs: [], onClient: [theirMove(row, priced)] };
}

/** The work's own cards, once the proposal is signed: whichever of them there are, on both sides. */
function atWork(row: PipelineRow, item: InboxItem | undefined, w: Work, todayIso: string, priced: boolean, changes: readonly Change[], handover: HandoverFacts | null | undefined): Sides {
  const name = firstName(row.contact.name);
  const [now, asked, next] = [currentPhase(w), askedPhase(w), nextPhase(w)];
  const onUs: WaitingItem[] = [];
  const onClient: WaitingItem[] = [];
  // an approval in the Inbox is news, not something to answer
  const toDo = item && !item.answered && !item.spam && item.kind !== "event";
  if (toDo) onUs.push(toAnswer(item, row));
  for (const u of w.updates) if (u.mailed === "failed") onUs.push({ id: `update-${u.id}`, glyph: "failed", title: `Email about ${u.phase}`, body: `The update of ${shortDate(u.dayIso)} didn't send.`, action: { label: "Try again", act: { kind: "resend", what: { updateId: u.id } } } });
  if (asked?.mailed === "failed") onUs.push({ id: `ask-${asked.id}`, glyph: "failed", title: `Email about ${asked.name}`, body: `${name} hasn't been told it is ready to approve. It didn't send.`, action: { label: "Try again", act: { kind: "resend", what: { phaseId: asked.id } } } });
  for (const n of w.needs) {
    if (n.state !== "sent") continue;
    onUs.push({ id: `need-${n.id}`, glyph: "waiting", title: n.label, body: `They say it's sent${n.note ? `: ${n.note}` : "."}`, action: { label: "We have it", act: { kind: "received", needId: n.id } }, other: { label: "Not here", act: { kind: "missing", needId: n.id } } });
  }
  if (!w.startedIso) onUs.push({ id: "start", glyph: "accepted", title: "First phase", body: `${w.phases[0]?.name ?? "It"} can start.`, action: { label: "Start the work", act: { kind: "start" } } });
  else if (now && !asked) {
    onUs.push({
      id: `phase-${now.id}`,
      glyph: "active",
      title: now.name,
      body: `${now.endIso ? `${now.endIso < todayIso ? "Was due" : "Ends"} ${shortDate(now.endIso)}. ` : ""}${next ? `${next.name} starts when ${name} approves it.` : `${name} approves it when it's done.`}`,
      action: { label: `Ask ${name} to approve`, act: { kind: "ask", phaseId: now.id } },
      other: { label: "Already approved", act: { kind: "approved", phaseId: now.id } },
    });
  } else if (allApproved(w) && !handover?.ready) onUs.push({ id: "approved", glyph: "done", title: "Every phase is approved", body: "The work in the proposal is done." });
  const ending = handover ? toHandOver(row, handover, name) : null;
  if (ending) onUs.push(ending);

  if (asked?.askedAtIso) onClient.push({ id: `approve-${asked.id}`, glyph: "waiting", title: `${name}'s approval of ${asked.name}`, body: `Asked ${shortDate(istDate(new Date(asked.askedAtIso)))}.`, action: { label: "Already approved", act: { kind: "approved", phaseId: asked.id } } });
  for (const n of needsNow(w, todayIso)) onClient.push({ id: `need-${n.id}`, glyph: "waiting", title: n.label, body: `${needDue(n, todayIso)}.`, action: { label: "We have it", act: { kind: "received", needId: n.id } } });
  for (const c of changes) {
    const price = c.pricePaise === null ? "" : `${formatRupees(c.pricePaise)}. `;
    const card = { id: `change-${c.id}`, title: c.title };
    if (c.state === "draft") onUs.push({ ...card, glyph: "draft", body: `${price}${name} hasn't seen it yet.`, action: { label: "Open", change: { kind: "open", id: c.id } } });
    else if (c.state === "accepted" && c.ready) {
      if (c.ready.mailed === "failed") onUs.push({ ...card, id: `mail-change-${c.id}`, glyph: "failed", title: `Email about ${c.title}`, body: `${name} hasn't been told it can be tried. It didn't send.`, action: { label: "Try again", change: { kind: "resend", id: c.id } } });
      onClient.push({ ...card, glyph: "waiting", body: `Ready since ${shortDate(istDate(new Date(c.ready.atIso)))}. ${name} hasn't said if it's right.`, action: { label: "It's done", change: { kind: "done", id: c.id } } });
    } else if (c.state === "accepted") onUs.push({ ...card, glyph: "accepted", body: `${price}${name} accepted it ${shortDate(c.answered?.dayIso ?? todayIso)}. Work on it can start.`, action: { label: "It's done", change: { kind: "done", id: c.id } } });
    else if (c.state === "sent") {
      if (c.mailed === "failed") onUs.push({ ...card, id: `mail-change-${c.id}`, glyph: "failed", title: `Email about ${c.title}`, body: `${name} hasn't been told the price. It didn't send.`, action: { label: "Try again", change: { kind: "resend", id: c.id } } });
      onClient.push({ ...card, glyph: "waiting", body: `${price}Sent ${shortDate(c.sentIso ?? todayIso)}. Work on it starts once ${name} accepts.`, action: { label: "Withdraw", change: { kind: "withdraw", id: c.id } } });
    }
  }
  // someone marked it as waiting on them, for something the work doesn't say
  if (row.ball === "client" && !asked && !toDo && onClient.length === 0) onClient.push(theirMove({ ...row, proposal: undefined }, priced));
  // a favour, so it never counts as them holding us up
  const quote = handover?.handover?.quote;
  if (quote?.state === "asked") {
    const failed = quote.mailed === "failed";
    onClient.push({ id: "quote", glyph: failed ? "failed" : "waiting", title: `${name}'s yes to the quote`, body: `${quoteLine(quote, name, true)}.`, ...(!quote.today && { action: { label: failed ? "Try again" : `Remind ${name}`, handover: "remind" } }) });
  }
  return { onUs, onClient };
}

/** The end of it: the letter to write, one whose email failed, or a project that is only left to close. */
function toHandOver(row: PipelineRow, { ready, handover: h }: HandoverFacts, name: string): WaitingItem | null {
  if (!h?.sentIso) return ready ? { id: "handover", glyph: "draft", title: "Handover", body: h ? `${name} hasn't seen it yet.` : `The letter to ${name}, and what goes with it.`, action: { label: h ? "Open" : "Write it", handover: "write" } } : null;
  if (h.mailed === "failed") return { id: "handover", glyph: "failed", title: "Email with the handover", body: `${name} hasn't been told. It didn't send.`, action: { label: "Try again", handover: "resend" } };
  return { id: "handover", glyph: "done", title: "Handed over", body: "Close it once nothing is left to do.", action: { label: "Open in Pipeline", href: `/admin/pipeline?peek=${row.id}` } };
}

function toAnswer(item: InboxItem, row: PipelineRow): WaitingItem {
  const name = firstName(item.sender?.name ?? row.contact.name);
  const card = { id: item.id, action: { label: "Open in Inbox", href: `/admin/inbox?view=everyone&item=${item.id}` } };
  if (item.unsent) return { ...card, glyph: "failed", title: `Email to ${name}`, body: "It didn't send." };
  return { ...card, glyph: item.asks ? "waiting" : "request", title: `${name}'s ${item.asks ? "message" : "request"}`, body: item.line };
}

/** The Proposal tab is all prices, so there is no way to it for someone who may not see them. */
const proposalLink =
  (priced: boolean) =>
  (row: PipelineRow, label = "Open proposal") =>
    priced ? { label, href: `/admin/clients/${row.id}?tab=proposal` } : undefined;

function ourMove(row: PipelineRow, priced: boolean): WaitingItem {
  const openProposal = proposalLink(priced);
  const label = row.proposal?.label;
  if (row.step === "accepted") return { id: row.id, glyph: "accepted", title: "First phase", body: `${label}. Work can start.`, action: openProposal(row) };
  if (row.step !== "request") return { id: row.id, glyph: "proposal", title: "Proposal", body: `${label}. Marked as needing us.`, action: openProposal(row) };
  return label
    ? { id: row.id, glyph: "draft", title: "Proposal", body: `${label}, not sent yet.`, action: openProposal(row) }
    : { id: row.id, glyph: "draft", title: "Proposal", body: "Nothing written yet.", action: openProposal(row, "Write proposal") };
}

function theirMove(row: PipelineRow, priced: boolean): WaitingItem {
  const openProposal = proposalLink(priced);
  const name = firstName(row.contact.name);
  const until = row.proposal?.validUntilIso;
  if (!until) {
    return { id: row.id, glyph: "waiting", title: `${name}'s reply`, body: `Quiet since ${shortDate(row.activityIso)}.`, action: { label: "Open in Pipeline", href: `/admin/pipeline?peek=${row.id}` } };
  }
  return { id: row.id, glyph: "waiting", title: `${name}'s answer to the proposal`, body: `${row.proposal?.label}. Valid until ${shortDate(until)}.`, action: openProposal(row) };
}
