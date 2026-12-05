import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pipelineFixture } from "./fixtures/pipeline";
import { lifecycleFromStep, lifecyclePosition } from "./lifecycle";
import { steps, type Step } from "./pipeline";

const row = pipelineFixture("2026-12-02").rows[0]!;
const at = (step: Step) => lifecycleFromStep({ ...row, step });

describe("lifecycleFromStep", () => {
  it("puts each Pipeline step on its own lifecycle step, with everything before it done", () => {
    const expected: Record<Step, number | null> = { request: 1, proposal: 2, revision: 3, accepted: 4, active: 6, paused: 7, closed: null };
    for (const step of steps) {
      const entries = at(step);
      const position = lifecyclePosition(entries);
      assert.equal(position, expected[step], step);
      const done = position === null ? entries.length : position - 1;
      assert.ok(entries.slice(0, done).every((e) => e.state === "done"), `${step}: steps before it are done`);
      assert.ok(entries.slice(done + 1).every((e) => e.state === "next"), `${step}: steps after it are next`);
    }
  });
  it("shows a paused project paused on step 7, waiting on the client", () => {
    assert.equal(at("paused")[6]?.glyph, "paused");
  });
});
