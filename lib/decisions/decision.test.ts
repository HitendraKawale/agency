import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupsOf, readableBy, type Decision } from "./decision";

const one = (d: Partial<Decision>): Decision => ({
  id: 1, title: "", context: "", decided: "", consequences: "", project: null, state: "open", rev: 0, author: { id: "aryan", name: "Aryan", initials: "AK" },
  atIso: "", decidedIso: null, decidedBy: null, updatedIso: "2026-12-01", edited: false, comments: [], newer: null, older: [], ...d,
});

describe("groupsOf", () => {
  const all = [
    one({ id: 1, state: "decided", updatedIso: "2026-12-09" }),
    one({ id: 2 }),
    one({ id: 3, project: { id: "z", name: "Zed" }, state: "replaced" }),
    one({ id: 4, project: { id: "a", name: "Acme" } }),
  ];
  it("puts the agency first, then projects by name, and open ones first in each", () => {
    assert.deepEqual(groupsOf(all, "all").map((g) => [g.label, g.rows.map((r) => r.id)]), [["BLANK", [2, 1]], ["Acme", [4]], ["Zed", [3]]]);
    assert.deepEqual(groupsOf(all, "open").map((g) => [g.label, g.rows.map((r) => r.id)]), [["BLANK", [2]], ["Acme", [4]]]);
  });
});

describe("readableBy", () => {
  const d = one({ title: "Host it at ₹4,000 a month", comments: [{ id: 1, author: { id: "mayank", name: "", initials: "" }, body: "I said ₹900", atIso: "" }] });
  it("takes prices out for someone who may not see them, except their own words", () => {
    const seen = readableBy(d, { id: "mayank", role: "member", can: ["projects"] });
    assert.equal(seen.title, "Host it");
    assert.equal(seen.comments[0]?.body, "I said ₹900");
    assert.equal(readableBy(d, { id: "mayank", role: "member", can: ["money"] }).title, d.title);
    assert.equal(readableBy(d, { id: "aryan", role: "member", can: [] }).title, d.title);
  });
  it("takes out prices however they were typed, and an author's too once someone else has edited it", () => {
    const typed = one({ title: "Quote Rs 4,50,000", context: "INR 450000, 4.5 lakh, ₹ 4,50,000, ₹4.5L, ₹450k", edited: true });
    const seen = readableBy(typed, { id: "aryan", role: "member", can: ["projects"] });
    assert.deepEqual([seen.title, seen.context, seen.stripped], ["Quote", "", true]);
  });
});
