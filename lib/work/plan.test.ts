import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { healthOf, linkIn, timeline, updateProblem, type Work, type WorkPhase, type WorkUpdate } from "./plan";

const phase = (id: string, startIso: string, endIso: string, over: Partial<WorkPhase> = {}): WorkPhase => ({ id, name: id, lines: [], startIso, endIso, agreedEndIso: endIso, state: "next", askedAtIso: null, mailed: null, approved: null, ...over });
const update = (over: Partial<WorkUpdate> = {}): WorkUpdate => ({ id: 1, health: "late", phaseId: "Build", phase: "Build", body: "Behind.", movedTo: null, author: "Aryan", initials: "AK", atIso: "2026-11-10T06:00:00Z", dayIso: "2026-11-10", mailed: null, ...over });
const work = (over: Partial<Work> = {}): Work => ({
  title: "Booking site",
  startedIso: "2026-10-06",
  phases: [phase("Discovery", "2026-10-06", "2026-10-24", { state: "done", approved: { by: "Priya", crew: null, dayIso: "2026-10-23" } }), phase("Build", "2026-10-28", "2026-12-05", { state: "now", agreedEndIso: "2026-11-29" })],
  needs: [],
  updates: [],
  ...over,
});

describe("the work", () => {
  it("is as healthy as the newest update says, until its phase is approved or 14 days pass", () => {
    assert.equal(healthOf(work({ updates: [update()] }), "2026-11-23"), "late");
    assert.equal(healthOf(work({ updates: [update()] }), "2026-11-24"), "stale");
    assert.equal(healthOf(work({ updates: [update({ phaseId: "Discovery" })] }), "2026-11-12"), null);
    assert.equal(healthOf(work({ startedIso: null }), "2026-12-30"), null);
  });
  it("puts each need under the phase it falls in, says who owes it, and says where an end moved from", () => {
    const need = { note: "", dayIso: null };
    const [first, second] = timeline(work({ needs: [{ ...need, id: "a", label: "SMS ID", dateIso: "2026-12-30", state: "open" }, { ...need, id: "b", label: "Photos", dateIso: "2026-10-24", state: "received" }, { ...need, id: "c", label: "Logo", dateIso: "2026-10-25", state: "sent" }] }), null);
    assert.deepEqual(first?.milestones, [{ label: "Photos", dateIso: "2026-10-24", who: "done" }]);
    assert.deepEqual(second?.milestones.map((m) => [m.label, m.who]), [["Logo, sent", "done"], ["SMS ID", "yours"]]);
    assert.deepEqual([first?.note, second?.note], ["Approved 23 Oct", "Now, moved from 29 Nov"]);
  });
  it("needs a new end for At risk and Late, on a phase that isn't approved, from today on", () => {
    const post = (over: object) => updateProblem(work(), { phaseId: "Build", health: "late", body: "Behind.", movedTo: "2026-12-09", ...over }, "2026-12-01");
    assert.equal(post({}), null);
    assert.equal(post({ health: "ontrack", movedTo: null }), null);
    for (const bad of [{ movedTo: null }, { movedTo: "2026-11-30" }, { phaseId: "Discovery" }, { body: " " }, { body: "x".repeat(281) }, { health: "ontrack" }]) assert.ok(post(bad), JSON.stringify(bad));
  });
  it("finds a web link in a note, and nothing else", () => {
    assert.equal(linkIn("Here: https://drive.test/a?b=1, for you."), "https://drive.test/a?b=1");
    assert.equal(linkIn("javascript:alert(1)"), null);
    assert.equal(linkIn("In the shared folder"), null);
  });
});
