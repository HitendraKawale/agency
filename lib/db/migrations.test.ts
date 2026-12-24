import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import journal from "./migrations/meta/_journal.json" with { type: "json" };

// Drizzle runs only what is stamped later than the last migration a database has. Two branches that each add some
// can merge into an order where production skips the older ones without a word.
test("migrations are stamped in the order they are numbered", () => {
  journal.entries.forEach((entry, i) => {
    const before = journal.entries[i - 1];
    assert.equal(entry.idx, i);
    assert.ok(entry.tag.startsWith(String(i).padStart(4, "0")), entry.tag);
    assert.ok(!before || entry.when > before.when, `${entry.tag} is stamped before ${before?.tag}: give it a later "when"`);
  });
  const files = readdirSync(new URL("./migrations", import.meta.url)).filter((f) => f.endsWith(".sql"));
  assert.deepEqual(files.sort(), journal.entries.map((e) => `${e.tag}.sql`));
});
