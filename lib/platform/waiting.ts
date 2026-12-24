// Whose move it is on a stored project, as the Client page's two columns say it. It reads what the Inbox and the
// Pipeline read, so the three agree: an Inbox item that still needs us is on us; without one, the project's `ball`
// says who has the next move and its step says what the move is. One card at most, since a project waits on one side.
import type { ClientOverview, WaitingItem } from "./client";
import { firstName, shortDate } from "./format";
import type { InboxItem } from "./inbox";
import { isOpen, type PipelineRow } from "./pipeline";

/** `item` is the project's Inbox item, if it has one: `inboxData()` leaves out paused and closed projects. */
export function waitingOn(row: PipelineRow, item: InboxItem | undefined): Pick<ClientOverview, "onClient" | "onUs"> {
  if (item && !item.answered && !item.spam) return { onUs: [toAnswer(item, row)], onClient: [] };
  if (!isOpen(row.step)) return { onUs: [], onClient: [] };
  return row.ball === "us" ? { onUs: [ourMove(row)], onClient: [] } : { onUs: [], onClient: [theirMove(row)] };
}

function toAnswer(item: InboxItem, row: PipelineRow): WaitingItem {
  const name = firstName(item.sender?.name ?? row.contact.name);
  const card = { id: item.id, action: { label: "Open in Inbox", href: `/admin/inbox?view=everyone&item=${item.id}` } };
  if (item.unsent) return { ...card, glyph: "failed", title: `Email to ${name}`, body: "It didn't send." };
  return { ...card, glyph: item.asks ? "waiting" : "request", title: `${name}'s ${item.asks ? "message" : "request"}`, body: item.line };
}

const openProposal = (row: PipelineRow, label = "Open proposal") => ({ label, href: `/admin/clients/${row.id}?tab=proposal` });

function ourMove(row: PipelineRow): WaitingItem {
  const label = row.proposal?.label;
  if (row.step === "accepted") return { id: row.id, glyph: "accepted", title: "First phase", body: `${label}. Work can start.`, action: openProposal(row) };
  if (row.step !== "request") return { id: row.id, glyph: "proposal", title: "Proposal", body: `${label}. Marked as needing us.`, action: openProposal(row) };
  return label
    ? { id: row.id, glyph: "draft", title: "Proposal", body: `${label}, not sent yet.`, action: openProposal(row) }
    : { id: row.id, glyph: "draft", title: "Proposal", body: "Nothing written yet.", action: openProposal(row, "Write proposal") };
}

function theirMove(row: PipelineRow): WaitingItem {
  const name = firstName(row.contact.name);
  const until = row.proposal?.validUntilIso;
  if (!until) {
    return { id: row.id, glyph: "waiting", title: `${name}'s reply`, body: `Quiet since ${shortDate(row.activityIso)}.`, action: { label: "Open in Pipeline", href: `/admin/pipeline?peek=${row.id}` } };
  }
  return { id: row.id, glyph: "waiting", title: `${name}'s answer to the proposal`, body: `${row.proposal?.label}. Valid until ${shortDate(until)}.`, action: openProposal(row) };
}
