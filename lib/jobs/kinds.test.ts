import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOfKey, jobName, plainError, whenNext } from "./kinds";

test("a kind nobody has named still reads as words", () => {
  assert.deepEqual(["invoice", "invoice-reminder", "costs_monthly", "projectFavicon", "constructor", ""].map(jobName), ["Send an invoice", "Invoice reminder", "Costs monthly", "Project favicon", "Constructor", "Job"]);
});

test("the day in a key", () => {
  assert.deepEqual(["digest:2026-12-06", "updates:2026-12-08:lumen", "reply:12"].map(dayOfKey), ["2026-12-06", "2026-12-08", null]);
});

test("an error in plain words, and as it was when it isn't known", () => {
  assert.equal(plainError('Resend 503: {"message":"unavailable"}'), "Resend was having trouble (503)");
  assert.equal(plainError("Resend 422: invalid `to` field"), "Resend refused it (422)");
  assert.equal(plainError("Resend 429: slow down"), "Resend was too busy to take it");
  assert.equal(plainError("RESEND_API_KEY is not set"), "There is no key to send email with");
  assert.equal(plainError("lumen has no contact email"), "There is no address to send it to");
  assert.equal(plainError("invoice 4 isn't issued"), "invoice 4 isn't issued");
});

test("when it runs next", () => {
  const now = "2026-12-13T05:00:00Z";
  assert.deepEqual(["2026-12-13T04:59:00Z", "2026-12-13T05:00:10Z", "2026-12-13T05:03:30Z", "2026-12-13T08:00:00Z", "2026-12-20T08:00:00Z"].map((at) => whenNext(at, now)), ["Any moment", "Any moment", "In 15 min", "In 3 h", "20 Dec"]);
  assert.equal(whenNext("2026-12-13T04:50:00Z", "2026-12-13T05:04:00Z"), "In 11 min", "one left over goes on the quarter hour");
  assert.equal(whenNext("2026-12-13T05:02:00Z", "2026-12-13T05:01:10Z", 1), "In 14 min", "one that waits for another try goes on the quarter hour");
});
