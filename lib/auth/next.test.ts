import assert from "node:assert/strict";
import { test } from "node:test";
import { welcomePath } from "./link";
import { safeNext } from "./next";

test("a path on this site is kept whole", () => {
  for (const p of ["/admin", "/admin/pipeline?peek=lumen", "/c/halden-coffee#top", "/admin/inbox?q=a%2Fb"]) assert.equal(safeNext(p), p);
  assert.equal(safeNext(welcomePath("/admin/inbox?x=1")), "/admin/inbox?x=1");
});

test("anything that a browser would take elsewhere is not", () => {
  const tricks = ["//evil.test", "/\\evil.test", "/\t/evil.test/x", "/\n/evil.test", "/\r\n//evil.test", "\t//evil.test", "https://evil.test", "javascript:alert(1)", "/.//evil.test", "/a/..//evil.test", "", undefined, ["/admin/x", "//evil.test"]];
  for (const t of tricks) assert.equal(safeNext(t), "/admin", JSON.stringify(t));
  for (const t of ["//evil.test", "/\t/evil.test", welcomePath("//evil.test")]) assert.equal(safeNext(welcomePath(t)), "/admin", JSON.stringify(t));
});
