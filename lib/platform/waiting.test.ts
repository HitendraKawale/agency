import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lumenInvoices } from "./fixtures/invoices";
import { pipelineFixture } from "./fixtures/pipeline";
import type { InboxItem } from "./inbox";
import type { PipelineRow } from "./pipeline";
import { waitingOn } from "./waiting";

const today = "2026-12-02";
const base = pipelineFixture(today).rows[0]!;
const row = (over: Partial<PipelineRow>): PipelineRow => ({ ...base, id: "tidal", contact: { name: "Dr Neha Rao" }, step: "request", ball: "us", proposal: undefined, ...over });
const item = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: "tidal",
  kind: "request",
  ownerId: null,
  sender: { name: "Neha Rao", initials: "NR" },
  title: "Tidal",
  line: "Online booking for two clinics",
  receivedIso: "2026-12-01T04:00:00Z",
  replyByIso: null,
  threadId: "tidal",
  ...over,
});
/** the titles on each side */
const sides = (r: PipelineRow, i?: InboxItem) => {
  const { onUs, onClient } = waitingOn(r, i, [], today);
  return { us: onUs.map((c) => c.title), client: onClient.map((c) => c.title) };
};

describe("waitingOn", () => {
  it("puts an unanswered Inbox item on us, and links to its thread", () => {
    assert.deepEqual(sides(row({}), item()), { us: ["Neha's request"], client: [] });
    assert.deepEqual(sides(row({}), item({ kind: "message", asks: true })), { us: ["Neha's message"], client: [] });
    const [card] = waitingOn(row({}), item(), [], today).onUs;
    assert.equal(card?.body, "Online booking for two clinics");
    assert.deepEqual(card?.action, { label: "Open in Inbox", href: "/admin/inbox?view=everyone&item=tidal" });
  });
  it("keeps an email that didn't send on us, though the project waits on the client", () => {
    assert.deepEqual(sides(row({ ball: "client" }), item({ unsent: true })), { us: ["Email to Neha"], client: [] });
  });
  it("moves to the client once the item is answered", () => {
    assert.deepEqual(sides(row({ ball: "client" }), item({ answered: true })), { us: [], client: ["Neha's reply"] });
  });
  it("follows whose move it is when there is no Inbox item", () => {
    assert.deepEqual(sides(row({})), { us: ["Proposal"], client: [] });
    assert.deepEqual(sides(row({ step: "accepted", proposal: { label: "TD-01, version 1, accepted 1 Dec" } })), { us: ["First phase"], client: [] });
    const sent = row({ step: "proposal", ball: "client", proposal: { label: "TD-01, version 1", validUntilIso: "2026-12-20" } });
    assert.deepEqual(sides(sent), { us: [], client: ["Neha's answer to the proposal"] });
  });
  it("waits on nobody while a project is paused or closed", () => {
    for (const step of ["paused", "closed"] as const) assert.deepEqual(sides(row({ step })), { us: [], client: [] });
  });
  it("puts a draft invoice on us and an unpaid one on the client, even on a closed project", () => {
    const invoices = lumenInvoices(today);
    const { onUs, onClient } = waitingOn(row({ step: "closed" }), undefined, invoices, today);
    assert.deepEqual(onUs.map((c) => c.title), invoices.filter((i) => i.state === "draft").map(() => "Draft invoice"));
    assert.deepEqual(onClient.map((c) => [c.title, c.body]), [["Invoice INV-25-26/014", "₹1,93,520, 2 days late."]]);
  });
  it("puts an invoice whose email didn't send on us as well", () => {
    const failed = lumenInvoices(today).filter((i) => i.state === "overdue").map((i) => ({ ...i, email: "failed" as const }));
    const { onUs, onClient } = waitingOn(row({ step: "closed" }), undefined, failed, today);
    assert.deepEqual(onUs.map((c) => c.title), ["Email with INV-25-26/014"]);
    assert.equal(onClient.length, 1);
  });
});
