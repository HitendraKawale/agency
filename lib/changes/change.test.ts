import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lifecycleFromStep } from "@/lib/platform/lifecycle";
import { starter } from "@/lib/proposals/content";
import type { Work, WorkPhase } from "@/lib/work/plan";
import { changeProblem, endMove, fixReply, moveLine, priceMove, signedLines, withChanges, type Change } from "./change";

const change = (over: Partial<Change> = {}): Change => ({ id: 1, messageId: null, title: "Hindi on the booking flow", body: "Both", basis: "Version 1, Booking flow", pricePaise: 42_000_00, days: 4, rev: 0, state: "sent", by: { name: "Mayank", initials: "MK" }, sentAtIso: "2026-12-01T06:00:00Z", sentIso: "2026-12-01", answered: null, ready: null, doneIso: null, doneAtIso: null, doneBy: null, mailed: "sent", ...over });
const phase = (over: Partial<WorkPhase>): WorkPhase => ({ id: "build", name: "Build", lines: [], startIso: "2026-11-01", endIso: "2026-11-29", agreedEndIso: "2026-11-29", state: "now", askedAtIso: null, mailed: null, approved: null, ...over });
const work = (...phases: WorkPhase[]): Work => ({ title: "Site", startedIso: "2026-11-01", phases, needs: [], updates: [] });

describe("a change", () => {
  it("points at a line they signed, with what the line says", () => {
    const content = { ...starter("Site"), phases: [{ id: "b", name: "Build", startIso: null, endIso: null, note: "", lines: [{ id: "x", title: "Booking flow ", note: "English only.", pricePaise: 1 }, { id: "y", title: "Search", note: "", pricePaise: 1 }] }] };
    const lines = signedLines(3, content);
    assert.deepEqual(lines.map((l) => l.basis), ["Version 3, Booking flow: English only", "Version 3, Search"]);
    assert.equal(lines[0] && fixReply(lines[0]), "Fix, no charge, covered by Booking flow.");
  });
  it("needs a line and a price to be kept, and words to be sent", () => {
    const f = { title: "Hindi", body: "", lineId: "x", pricePaise: 100, days: 0 };
    assert.equal(changeProblem(f, false), null);
    assert.equal(changeProblem(f, true), "Write what they get.");
    assert.match(changeProblem({ ...f, pricePaise: 0 }, false) ?? "", /A fix is free/);
    assert.match(changeProblem({ ...f, lineId: null }, false) ?? "", /Pick the line/);
  });
  it("moves the end of the phase that is on, or the last one", () => {
    const last = phase({ id: "launch", name: "Launch", state: "next", endIso: "2026-12-30" });
    const move = endMove(work(phase({}), last), 4);
    assert.equal(move && moveLine(move), "Build would end on 3 Dec, not 29 Nov.");
    assert.equal(endMove(work(phase({ state: "next" }), last), 4)?.toIso, "2027-01-03");
    assert.equal(endMove(work(phase({}), last), 0), null);
  });
  it("adds to what was signed and what was accepted before it, and has no total by the month", () => {
    const c = change();
    const others = [c, change({ id: 2, state: "done", pricePaise: 10_000_00 }), change({ id: 3, state: "declined" }), change({ id: 4 })];
    assert.deepEqual(priceMove({ plan: "fixed", pricePaise: 5_00_000_00 }, others, c), { fromPaise: 5_10_000_00, toPaise: 5_52_000_00 });
    assert.equal(priceMove({ plan: "monthly", pricePaise: 1 }, others, c), null);
  });
  it("shows on step 7, in each side's words, unless the project is paused there", () => {
    const steps = lifecycleFromStep({ step: "active" });
    const seven = (list: Change[], them: string | null) => withChanges(steps, list, them)[6];
    assert.deepEqual([seven([change()], "Priya")?.fact, seven([change()], null)?.glyph], ["Hindi on the booking flow is priced and waits for Priya's answer", "waiting"]);
    assert.equal(seven([change(), change({ id: 2 })], null)?.fact, "2 changes are priced and wait for your answer");
    assert.equal(seven([change({ state: "draft" })], "Priya")?.state, "next");
    const paused = lifecycleFromStep({ step: "paused", reached: "active" });
    assert.equal(withChanges(paused, [change()], "Priya")[6]?.glyph, "paused");
  });
});
