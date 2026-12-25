import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pipelineFixture } from "./fixtures/pipeline";
import { lifecycleFromStep, lifecyclePosition } from "./lifecycle";
import type { OpenStep, Step } from "./pipeline";

const row = pipelineFixture("2026-12-02").rows[0]!;
const at = (step: Step, reached?: OpenStep) => lifecycleFromStep({ ...row, step, reached });
const ticked = (step: Step, reached: OpenStep) => at(step, reached).filter((e) => e.state === "done").length;

describe("lifecycleFromStep", () => {
  it("has ten steps, and the last is the handover in both voices", () => {
    for (const tone of ["crew", "client"] as const) {
      const entries = lifecycleFromStep({ ...row, step: "active" }, tone);
      assert.equal(entries.length, 10);
      assert.deepEqual([entries[9]?.id, entries[9]?.state], ["handover", "next"]);
    }
  });
  it("puts each Pipeline step on its own lifecycle step, with everything before it done", () => {
    const expected: [OpenStep, number][] = [["request", 1], ["proposal", 2], ["revision", 3], ["accepted", 4], ["active", 6]];
    for (const [step, number] of expected) {
      const entries = at(step);
      const position = lifecyclePosition(entries);
      assert.equal(position, number, step);
      const done = number - 1;
      assert.ok(entries.slice(0, done).every((e) => e.state === "done"), `${step}: steps before it are done`);
      assert.ok(entries.slice(done + 1).every((e) => e.state === "next"), `${step}: steps after it are next`);
    }
  });
  it("ticks a closed project only as far as it got", () => {
    assert.equal(ticked("closed", "request"), 1);
    assert.equal(ticked("closed", "accepted"), 4);
    assert.equal(lifecyclePosition(at("closed", "request")), null);
  });
  it("pauses on step 7 once work has started, and on the step it stopped at before that", () => {
    assert.equal(at("paused", "active")[6]?.glyph, "paused");
    assert.equal(at("paused", "request")[0]?.glyph, "paused");
    assert.equal(ticked("paused", "request"), 0);
  });
});
