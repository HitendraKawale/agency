import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { starter, type Content } from "./content";
import { moveIn, moveLine, putBack } from "./lists";

const line = (id: string) => ({ id, title: id, note: "", pricePaise: 100 });
const content: Content = { ...starter("Site"), phases: starter("Site").phases.map((p, i) => ({ ...p, lines: [[line("a"), line("b")], [], [line("c")]][i] ?? [] })) };
const order = (c: Content) => c.phases.map((p) => p.lines.map((l) => l.id).join(""));

describe("moving lines", () => {
  it("swaps inside a phase, and crosses into the next one at its edge", () => {
    assert.deepEqual(order(moveLine(content, "a", 1)), ["ba", "", "c"]);
    assert.deepEqual(order(moveLine(content, "b", 1)), ["a", "b", "c"]);
    assert.deepEqual(order(moveLine(content, "c", -1)), ["ab", "c", ""]);
  });
  it("stays put at the very top and the very bottom", () => {
    assert.equal(moveLine(content, "a", -1), content);
    assert.equal(moveLine(content, "c", 1), content);
    const list = [{ id: "x" }];
    assert.equal(moveIn(list, "x", 1), list);
  });
});

describe("putting something back", () => {
  it("goes where it was, or last when the list is shorter now, and never twice", () => {
    assert.deepEqual(putBack([line("a"), line("c")], line("b"), 1).map((l) => l.id), ["a", "b", "c"]);
    assert.deepEqual(putBack([line("a")], line("b"), 5).map((l) => l.id), ["a", "b"]);
    assert.deepEqual(putBack([line("a")], line("a"), 0).map((l) => l.id), ["a"]);
  });
});
