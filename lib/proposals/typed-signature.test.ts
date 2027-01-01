import assert from "node:assert/strict";
import { test } from "node:test";
import { rowsToPath } from "./typed-signature";

test("a typed name becomes only moves and lines, a line for each run of ink", () => {
  // ink from 2 to 6 and a speck at 8, in every row
  assert.equal(rowsToPath(10, 2, (x) => (x >= 2 && x < 6) || x === 8, 1), "M2.8 0 L5.2 0 M8.5 0 L8.6 0 M2.8 1 L5.2 1 M8.5 1 L8.6 1");
  assert.equal(rowsToPath(10, 4, () => false, 1), "");
});
