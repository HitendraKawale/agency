import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkWords, linkList, linkOf } from "./site-page";

describe("a link on the People page", () => {
  test("is https, however it was typed", () => {
    assert.equal(linkOf("casti71.com", null), "https://casti71.com");
    assert.equal(linkOf(" http://hitendra.dev/work ", null), "https://hitendra.dev/work");
    assert.equal(linkOf("www.linkedin.com/in/someone", "linkedin.com"), "https://www.linkedin.com/in/someone");
    assert.equal(linkOf("", "x.com"), "");
  });
  test("can't run anything, hide where it goes or be on another site", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "https://x.com@evil.test", "localhost", "@handle", "just words"]) assert.equal(linkOf(bad, null), null, bad);
    for (const bad of ["evil.test/x.com", "https://notx.com/a", "x.com.evil.test"]) assert.equal(linkOf(bad, "x.com"), null, bad);
  });
});

test("what was typed is tidied, or the sentence says what to fix", () => {
  const given = { name: "  Asha\n Rao ", role: "Engineer", group: "Research", links: { GitHub: "github.com/asha", Site: "asha.test", Other: "other.test" } };
  const words = checkWords(given);
  assert.deepEqual(words, { name: "Asha Rao", role: "Engineer", group: "Research", links: { Site: "https://asha.test", GitHub: "https://github.com/asha" } });
  assert.deepEqual(typeof words !== "string" && linkList(words.links).map((l) => l.label), ["Site", "GitHub"]);
  assert.equal(checkWords({ ...given, role: " " }), "The page needs a role.");
  assert.equal(checkWords({ ...given, links: { X: "github.com/asha" } }), "The X link has to be on x.com.");
});
