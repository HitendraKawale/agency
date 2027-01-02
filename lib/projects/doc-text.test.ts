import assert from "node:assert/strict";
import { test } from "node:test";
import { docFrom } from "./doc-text";

test("pasted text becomes a document with a title when it starts with one", () => {
  assert.deepEqual(docFrom("# How **booking** works\n\nA parent picks a slot."), { title: "How booking works", body: "A parent picks a slot." });
  assert.deepEqual(docFrom("Kickoff notes\nWe met on Monday."), { title: "Kickoff notes", body: "We met on Monday." });
  const long = `${"word ".repeat(40)}\nend`;
  assert.deepEqual(docFrom(long), { title: "", body: long.trim() });
});
