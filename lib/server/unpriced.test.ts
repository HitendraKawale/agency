// What someone who may not see prices gets from the loaders that take them out.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Change } from "@/lib/changes/change";
import type { InboxData, InboxItem } from "@/lib/platform/inbox";
import { unpriced as unpricedChanges } from "./changes";
import { unpriced as unpricedInbox } from "./inbox";

const line = { id: "l1", label: "Gateway at ₹900", basis: "Version 1, Gateway at ₹900: Fees up to Rs 7,771" };
const bare = { id: "l1", label: "Gateway", basis: "Version 1, Gateway: Fees up to" };
const by = { name: "Aryan", initials: "AK" };
const atIso = "2026-12-02T05:30:00.000Z";

describe("without prices", () => {
  it("takes what was typed out of a change, its basis and the signed lines", () => {
    const change: Change = { id: 1, messageId: null, title: "Hindi, 4.5 lakh", body: "For INR 450000", basis: line.basis, pricePaise: 5, days: 3, rev: 0, state: "draft", by, sentAtIso: null, sentIso: null, answered: null, ready: null, doneIso: null, doneAtIso: null, doneBy: null, mailed: null };
    const seen = unpricedChanges({ changes: [change], lines: [line] });
    assert.deepEqual(seen, { changes: [{ ...change, title: "Hindi", body: "For", basis: bare.basis, pricePaise: null }], lines: [bare] });
  });
  it("takes what the crew typed out of the Inbox, and leaves what the client wrote", () => {
    const item: InboxItem = { id: "a", kind: "event", ownerId: null, sender: null, title: "Lumen", line: "Priya accepted Hindi, ₹4.5L", receivedIso: atIso, replyByIso: null, threadId: "a" };
    const wrote = { kind: "message" as const, id: "m", author: by, crew: false, atIso, body: "We have ₹5 lakh", state: "priced" as const };
    const data: InboxData = {
      items: [item, { ...item, id: "b", kind: "message", line: "We have ₹5 lakh" }],
      threads: [{ id: "a", title: "Lumen", label: "Work", basis: [], signed: { lines: [line], ends: null }, entries: [{ ...wrote, verdict: "Change, Hindi, ₹4.5L. Draft, not sent" }, { kind: "event", id: "e", glyph: "accepted", text: "Priya accepted Hindi, Rs 4,50,000", atIso }] }],
      crew: [], nowIso: atIso, live: true,
    };
    const seen = unpricedInbox(data);
    assert.deepEqual(seen.items.map((i) => i.line), ["Priya accepted Hindi", "We have ₹5 lakh"]);
    assert.deepEqual(seen.threads[0]?.signed?.lines, [bare]);
    assert.deepEqual(seen.threads[0]?.entries, [{ ...wrote, verdict: "Change, Hindi. Draft, not sent" }, { kind: "event", id: "e", glyph: "accepted", text: "Priya accepted Hindi", atIso }]);
  });
});
