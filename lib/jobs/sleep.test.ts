import assert from "node:assert/strict";
import { test } from "node:test";
import { needsDatabase } from "./sleep";

const at = (hhmm: string, day = "2026-12-29") => Date.parse(`${day}T${hhmm}:00+05:30`);

test("without a note the tick asks the database", () => {
  assert.equal(needsDatabase(null, at("14:15")), true);
});

test("a job that has come due wakes it, one still to come doesn't", () => {
  assert.equal(needsDatabase({ ranAt: at("14:00"), nextAt: at("14:10") }, at("14:15")), true);
  assert.equal(needsDatabase({ ranAt: at("14:00"), nextAt: at("14:20") }, at("14:15")), false);
  assert.equal(needsDatabase({ ranAt: at("14:00"), nextAt: null }, at("14:45")), false);
});

test("every hour on the hour in India, and 10:30, wake it with nothing due", () => {
  assert.equal(needsDatabase({ ranAt: at("14:00"), nextAt: null }, at("15:00")), true);
  // a tick a moment early still has the hour come by the next one
  assert.equal(needsDatabase({ ranAt: at("08:59"), nextAt: null }, at("09:15")), true);
  assert.equal(needsDatabase({ ranAt: at("10:00"), nextAt: null }, at("10:15")), false);
  assert.equal(needsDatabase({ ranAt: at("10:00"), nextAt: null }, at("10:30")), true);
  assert.equal(needsDatabase({ ranAt: at("10:30"), nextAt: null }, at("10:45")), false);
  assert.equal(needsDatabase({ ranAt: at("23:30", "2026-12-28"), nextAt: null }, at("00:00")), true, "midnight is an hour");
});
