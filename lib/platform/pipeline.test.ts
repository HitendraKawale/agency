import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pipelineFixture } from "./fixtures/pipeline";
import { addDays, dueLabel, formatRupees } from "./format";
import { buildGroups, defaultDisplay, parseDisplay } from "./pipeline";

// The day the Doop frames were drawn on, so the expected totals match the frame: ₹11,20,000 proposal sent,
// ₹8,40,000 in revision, ₹22,60,000 active.
const data = pipelineFixture("2026-12-02");
const totals = (groups: ReturnType<typeof buildGroups>) => Object.fromEntries(groups.map((g) => [g.key, g.totalPaise]));

describe("formatRupees", () => {
  it("groups in lakhs and crores", () => {
    assert.equal(formatRupees(10_000_000), "₹1,00,000");
    assert.equal(formatRupees(48_000_000), "₹4,80,000");
    assert.equal(formatRupees(1_234_567_800), "₹1,23,45,678");
  });
  it("shows paise only when there are some", () => {
    assert.equal(formatRupees(12_345), "₹123.45");
    assert.equal(formatRupees(-50_000), "-₹500");
  });
  it("refuses a fractional paisa", () => {
    assert.throws(() => formatRupees(10.5), RangeError);
  });
});

describe("dueLabel", () => {
  it("names today and tomorrow, then the date, then how late", () => {
    assert.equal(dueLabel("2026-12-02", "2026-12-02"), "Today");
    assert.equal(dueLabel("2026-12-03", "2026-12-02"), "Tomorrow");
    assert.equal(dueLabel("2026-12-09", "2026-12-02"), "9 Dec");
    assert.equal(dueLabel("2026-11-30", "2026-12-02"), "2d late");
  });
  it("crosses a month end", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });
});

describe("buildGroups", () => {
  it("groups by step with the totals drawn on the frame, and leaves paused and request without one", () => {
    const groups = buildGroups(data, "all", defaultDisplay);
    assert.deepEqual(groups.map((g) => g.key), ["request", "proposal", "revision", "active", "paused"]);
    assert.deepEqual(totals(groups), { request: null, proposal: 112_000_000, revision: 84_000_000, active: 226_000_000, paused: null });
  });
  it("orders each group by next deadline, late first", () => {
    const active = buildGroups(data, "all", defaultDisplay).find((g) => g.key === "active");
    assert.deepEqual(active?.rows.map((r) => r.id), ["lumen-clinics", "relay", "rainpulse"]);
  });
  it("filters to the rows where the next move is ours, and what is late or at risk whoever it waits for", () => {
    const groups = buildGroups(data, "needs-us", defaultDisplay);
    assert.ok(groups.flatMap((g) => g.rows).every((r) => r.ball === "us" || r.health !== undefined));
    assert.ok(groups.some((g) => g.rows.some((r) => r.id === "lumen-clinics")));
  });
  it("shows empty step groups on request, but never Closed while closed projects are hidden", () => {
    const keys = buildGroups(data, "all", { ...defaultDisplay, showEmptyGroups: true }).map((g) => g.key);
    assert.ok(keys.includes("accepted"));
    assert.ok(!keys.includes("closed"));
  });
});

describe("parseDisplay", () => {
  it("falls back to the default for anything it does not recognise", () => {
    assert.deepEqual(parseDisplay(null), defaultDisplay);
    assert.deepEqual(parseDisplay({ grouping: "nonsense", properties: { value: "yes" } }), defaultDisplay);
  });
  it("keeps valid choices", () => {
    const d = parseDisplay({ grouping: "owner", ordering: "value", properties: { activity: true } });
    assert.equal(d.grouping, "owner");
    assert.equal(d.ordering, "value");
    assert.equal(d.properties.activity, true);
    assert.equal(d.properties.favicon, true);
  });
});
