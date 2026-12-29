import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { isStyle, passStyles, sceneStyles, styleOf } from "./pass";

describe("crew passes", () => {
  it("keeps a card someone picked, and nothing else", () => {
    for (const s of passStyles) assert.equal(styleOf(s, "Aryan"), s);
    for (const bad of ["", "stack", "toString", null, 3]) assert.equal(isStyle(bad), false);
  });
  it("gives whoever picked the old Heat card the one that replaced it", () => {
    assert.equal(styleOf("heat", "Aryan"), "adam");
    assert.equal(isStyle("heat"), false);
  });
  it("gives a name with no choice the same card every time", () => assert.equal(styleOf(null, "Aryan"), styleOf("nonsense", "Aryan")));
  it("gives a name with no choice one of the cards there were before the scene cards, so a new card changes nobody's", () => {
    for (const name of ["Aryan", "Hitendra Kawale", "Janvi", "Mayank", "Siddhi", "A", "zz"]) assert.ok(!sceneStyles.includes(styleOf(null, name)));
    assert.ok(sceneStyles.every((s) => isStyle(s)));
  });
});

describe("migrations", () => {
  // Drizzle skips, silently, a migration dated before the last one it applied: a branch merged second must regenerate its own
  it("are dated in the order they are listed", () => {
    const { entries } = JSON.parse(readFileSync("lib/db/migrations/meta/_journal.json", "utf8")) as { entries: { when: number }[] };
    const dates = entries.map((e) => e.when);
    assert.deepEqual(dates, dates.toSorted((a, b) => a - b));
  });
});
