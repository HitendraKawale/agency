import assert from "node:assert/strict";
import { test } from "node:test";
import { blocksOf, inlineOf, unmarked } from "./words";

test("bold, links and lists are read, and everything else stays as it was typed", () => {
  assert.deepEqual(inlineOf("Can we have **two** rewards? See https://a.example/x."), [
    { kind: "text", text: "Can we have " },
    { kind: "bold", text: "two" },
    { kind: "text", text: " rewards? See " },
    { kind: "link", text: "https://a.example/x", href: "https://a.example/x" },
    { kind: "text", text: "." },
  ]);
  assert.deepEqual(blocksOf("Two things:\n- one\n- two\n\n3. then\n4. last\nThanks").map((b) => [b.kind, b.kind === "text" ? b.inline[0]?.text : b.items.length]), [["text", "Two things:"], ["bullets", 2], ["numbers", 2], ["text", "Thanks"]]);
  for (const t of ["2 * 3 * 4", "** not **", "a_b_c", "<b>hi</b>", "- ", "**", "-5 degrees"]) assert.deepEqual(blocksOf(t), [{ kind: "text", inline: [{ kind: "text", text: t }] }], t);
});

test("only a web address is ever a link", () => {
  assert.deepEqual(inlineOf("[press](javascript:alert(1))").filter((p) => p.kind === "link"), []);
  assert.deepEqual(inlineOf("[the doc](https://a.example/d)"), [{ kind: "link", text: "the doc", href: "https://a.example/d" }]);
});

test("a title has no marks", () => {
  assert.equal(unmarked("- Can we have **two** rewards?"), "Can we have two rewards?");
  assert.equal(unmarked("2026 was good"), "2026 was good");
});
