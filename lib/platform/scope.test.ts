import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyScope, itemProgress, nonNegotiables, servicesLeftOut, tailor } from "./scope";

const testing = nonNegotiables.find((n) => n.id === "testing")!;

describe("scope", () => {
  it("ticks the first points off and keeps the project's own words", () => {
    const item = tailor(testing, 3, { 5: "Property tests for the booking rules (fast-check)" });
    assert.deepEqual(itemProgress(item), { done: 3, total: 6, glyph: "active" });
    assert.equal(item.points[5]?.label, "Property tests for the booking rules (fast-check)");
    assert.equal(itemProgress(tailor(testing, 6)).glyph, "done");
    assert.equal(itemProgress(tailor(testing)).glyph, "draft");
  });
  it("starts every project with all the non-negotiables and no services", () => {
    const scope = emptyScope();
    assert.equal(scope.nonNegotiables.length, nonNegotiables.length);
    assert.equal(servicesLeftOut(scope).length, 5);
  });
});
