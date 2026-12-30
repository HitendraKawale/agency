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

test("with nothing due only 09:00 in India wakes it, once a day", () => {
  assert.equal(needsDatabase({ ranAt: at("09:00", "2026-12-28"), nextAt: null }, at("09:00")), true);
  // a tick a moment early still has 09:00 come by the next one
  assert.equal(needsDatabase({ ranAt: at("08:59"), nextAt: null }, at("09:15")), true);
  assert.equal(needsDatabase({ ranAt: at("09:00"), nextAt: null }, at("09:15")), false);
  for (const hhmm of ["10:00", "10:30", "15:00", "23:45"]) assert.equal(needsDatabase({ ranAt: at("09:00"), nextAt: null }, at(hhmm)), false, hhmm);
  assert.equal(needsDatabase({ ranAt: at("23:30", "2026-12-28"), nextAt: null }, at("00:15")), false, "midnight isn't 09:00");
  assert.equal(needsDatabase({ ranAt: at("00:15"), nextAt: null }, at("09:00")), true);
});
