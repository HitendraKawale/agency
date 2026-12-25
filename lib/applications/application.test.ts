import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupsOf, linksIn, type Application } from "./application";

describe("linksIn", () => {
  it("links http, https and bare domains, and nothing else", () => {
    assert.deepEqual(linksIn("https://www.sam.dev/, github.com/sam\n(http://a.in/x?y=1)."), [
      { label: "sam.dev", href: "https://www.sam.dev/" },
      { label: "github.com/sam", href: "https://github.com/sam" },
      { label: "a.in/x", href: "http://a.in/x?y=1" },
    ]);
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "sam@dev.in", "file:///etc", "Dribbble"]) assert.ok(linksIn(bad).every((l) => l.href === null), bad);
  });
  it("names the host a link really goes to", () => {
    assert.equal(linksIn("https://github.com@evil.example/x")[0]?.label, "evil.example/x");
  });
});

describe("groupsOf", () => {
  const one = (id: number, step: Application["step"], ownerId: string | null = null): Application => ({ id, step, ownerId, name: "", email: "", role: "", links: "", body: "", rev: 0, atIso: "", notes: [], replies: [] });
  it("goes New, Talking, Offer, Closed, newest first, and Mine keeps only mine", () => {
    const all = [one(1, "closed"), one(2, "new"), one(3, "new", "aryan"), one(4, "talking", "aryan")];
    assert.deepEqual(groupsOf(all, "all", "aryan").map((g) => [g.step, g.rows.map((r) => r.id)]), [["new", [3, 2]], ["talking", [4]], ["closed", [1]]]);
    assert.deepEqual(groupsOf(all, "mine", "aryan").map((g) => [g.step, g.rows.map((r) => r.id)]), [["new", [3]], ["talking", [4]]]);
  });
});
