// Whose move it is on a stored project, as the Client page's two columns say it. It reads what the Inbox and the
// Pipeline read, so the three agree: an Inbox item that still needs us is on us; without one, the project's `ball`
// says who has the next move and its step says what the move is. That is one card at most, since a project waits on one
// side. Its invoices add their own, whatever the step: a draft is on us until it is issued, and what is unpaid is on them.
import { daysLate, stateGlyph } from "@/lib/invoices/list";
import { nameOf, type InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import type { ClientOverview, WaitingItem } from "./client";
import { firstName, formatRupees, shortDate } from "./format";
import type { InboxItem } from "./inbox";
import { isOpen, type PipelineRow } from "./pipeline";

type Sides = Pick<ClientOverview, "onClient" | "onUs">;

/** `priced` is whether whoever looks may see prices; without them `invoices` is empty too. `item` is the project's Inbox item, if it has one: `inboxData()` leaves out paused and closed projects. */
export function waitingOn(row: PipelineRow, item: InboxItem | undefined, invoices: readonly InvoiceRecord[], todayIso: string, priced = true): Sides {
  const { onUs, onClient } = nextMove(row, item, priced);
  const unpaid = invoices.filter((i) => isUnpaid(i.state));
  return { onUs: [...onUs, ...invoices.flatMap(toSend)], onClient: [...onClient, ...unpaid.map((i) => toPay(i, todayIso))] };
}

const openInvoice = (i: InvoiceRecord) => ({ label: "Open invoice", href: `/admin/invoices/${i.id}` });

function toSend(i: InvoiceRecord): WaitingItem[] {
  const card = { id: `invoice-${i.id}`, action: openInvoice(i) };
  if (i.state === "draft") return [{ ...card, glyph: "draft", title: "Draft invoice", body: `${i.title}, ${formatRupees(i.totalPaise)}. Check it and issue it.` }];
  if (i.email === "failed") return [{ ...card, glyph: "failed", title: `Email with ${nameOf(i)}`, body: "It didn't send." }];
  return [];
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
