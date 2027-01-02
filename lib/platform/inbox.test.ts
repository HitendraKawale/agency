import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inboxFixture } from "./fixtures/inbox";
import { applyToInbox, buildInbox, duration, messageTime, needsMe, rowMeta, rowTime } from "./inbox";

// 11:00 in India on Wednesday 2 Dec 2026, the moment the Doop frame "A1 Inbox" shows.
const NOW = "2026-12-02T05:30:00.000Z";
const data = inboxFixture(NOW);
const byId = (id: string) => data.items.find((i) => i.id === id)!;

describe("buildInbox", () => {
  it("shows my items and the unclaimed one, in the frame's order", () => {
    const groups = buildInbox(data.items, "mine", "aryan");
    assert.deepEqual(
      groups.map((g) => [g.label, g.items.map((i) => i.title)]),
      [
        ["Needs a reply", ["Priya", "Ritika", "Arjun"]],
        ["Nobody has it", ["+91 98450 12xxx"]],
        ["New requests", ["Saanvi Textiles"]],
        ["For your information", ["Moneybee paid INV-25-26/012", "Email bounced"]],
      ],
    );
  });
  it("adds what other crew own under Everyone, and keeps spam out of both", () => {
    const everyone = buildInbox(data.items, "everyone", "aryan").flatMap((g) => g.items);
    assert.ok(everyone.some((i) => i.ownerId === "mayank"));
    assert.ok(!everyone.some((i) => i.spam));
  });
  it("puts spam in its own view only", () => {
    const spam = buildInbox(data.items, "spam", "aryan");
    assert.deepEqual(spam.map((g) => [g.id, g.items.length]), [["spam", 4]]);
  });
  it("moves an item out of Nobody has it once someone takes it", () => {
    const taken = data.items.map((i) => (i.id === "i4" ? { ...i, ownerId: "aryan", replyByIso: NOW } : i));
    const groups = buildInbox(taken, "mine", "aryan");
    assert.ok(!groups.some((g) => g.id === "unclaimed"));
    assert.ok(groups.find((g) => g.id === "reply")?.items.some((i) => i.id === "i4"));
  });
});

describe("answered items", () => {
  it("stay while the cursor is on them, then leave", () => {
    const answered = data.items.map((i) => (i.id === "i1" ? { ...i, answered: true } : i));
    const ids = (keep?: string) => buildInbox(answered, "mine", "aryan", keep).flatMap((g) => g.items.map((i) => i.id));
    assert.ok(ids("i1").includes("i1"));
    assert.ok(!ids("i2").includes("i1"));
    assert.equal(rowMeta({ ...byId("i1"), answered: true }, NOW), "Answered");
  });
});

describe("needsMe", () => {
  it("counts who waits for me and my work due by today, and not news or what ends later", () => {
    const work = ["2026-11-30", "2026-12-02", "2026-12-03"].map((endIso, i) => ({ id: `t${i}`, title: "Work", endIso, projectId: "p", project: "P" }));
    assert.equal(needsMe(data, [], "aryan"), 5);
    assert.equal(needsMe(data, work, "aryan"), 7);
  });
});

describe("clock labels", () => {
  it("reads the frame's figures", () => {
    assert.equal(rowMeta(byId("i1"), NOW), "1h 50m left");
    assert.equal(rowMeta(byId("i4"), NOW), "Waiting 4h");
    assert.equal(rowMeta(byId("i5"), NOW), "Waiting 2h");
    assert.equal(rowMeta(byId("i6"), NOW), "9:12");
    assert.equal(rowMeta(byId("i7"), NOW), "Yesterday");
  });
  it("names the weekday for this week's messages", () => {
    assert.equal(messageTime("2026-12-01T13:55:00.000Z", NOW), "Tue 19:25");
    assert.equal(messageTime("2026-11-20T06:00:00.000Z", NOW), "20 Nov");
    assert.equal(rowTime("2026-11-29T06:00:00.000Z", NOW), "29 Nov");
  });
  it("counts in days from two days on", () => {
    assert.equal(duration(47 * 3_600_000), "47h");
    assert.equal(duration(6 * 86_400_000 + 5_000_000), "6d");
  });
  it("never shows a negative duration", () => {
    assert.equal(duration(-5_000), "0m");
  });
});

describe("applyToInbox", () => {
  const author = { name: "Aryan", initials: "AK" };
  const write = { itemId: "i1", entryId: "local-1", body: "Yes", author, atIso: NOW } as const;
  const entries = (d: typeof data) => d.threads.find((t) => t.id === byId("i1").threadId)?.entries ?? [];
  it("a reply answers its item and a note doesn't", () => {
    const replied = applyToInbox(data, { kind: "reply", ...write, state: "sending" });
    assert.equal(replied.items.find((i) => i.id === "i1")?.answered, true);
    const noted = applyToInbox(data, { kind: "note", ...write, state: "sending" });
    assert.ok(!noted.items.find((i) => i.id === "i1")?.answered);
    assert.equal(entries(noted).at(-1)?.kind, "note");
  });
  it("applying the same reply again as sent replaces it", () => {
    const twice = applyToInbox(applyToInbox(data, { kind: "reply", ...write, state: "sending" }), { kind: "reply", ...write, state: "sent" });
    assert.equal(entries(twice).length, entries(data).length + 1);
  });
  it("a reply that didn't send is back under Needs a reply, whoever has it", () => {
    const items = data.items.map((i) => (i.id === "i5" ? { ...i, unsent: true } : i));
    assert.ok(buildInbox(items, "mine", "aryan").find((g) => g.id === "reply")?.items.some((i) => i.id === "i5"));
    assert.equal(rowMeta({ ...byId("i5"), unsent: true }, NOW), "Not sent");
  });
});
