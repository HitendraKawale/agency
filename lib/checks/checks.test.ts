import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { dayLine, incidentsOf, lastDays, lasted, silences, toneOf, uptime, withSilences, type Turn } from "./checks";

const at = (hhmm: string) => new Date(`2026-12-13T${hhmm}:00+05:30`).toISOString();
const turn = (n: number, ok: boolean, hhmm: string, detail: string | null = null): Turn => ({ name: "email", n, ok, atIso: at(hhmm), detail });

describe("incidents", () => {
  test("two failures in a row are one, from the first failure to the next pass; one alone isn't", () => {
    const turns = [turn(1, true, "09:00"), turn(5, false, "09:20", "2 emails gave up"), turn(6, true, "09:25"), turn(9, false, "09:41", "3 emails gave up"), turn(17, true, "10:21"), turn(20, true, "10:36")];
    assert.deepEqual(incidentsOf(turns), [{ check: "email", fromIso: at("09:41"), toIso: at("10:21"), runs: 8, detail: "3 emails gave up" }]);
  });
  test("one still going has no end, counts to the last run and says what is wrong now", () => {
    assert.deepEqual(incidentsOf([turn(1, false, "09:00", "1 email gave up"), turn(4, false, "09:15", "3 emails gave up")]), [{ check: "email", fromIso: at("09:00"), toIso: null, runs: 4, detail: "3 emails gave up" }]);
    assert.deepEqual(incidentsOf([turn(1, true, "09:00"), turn(2, false, "09:05")]), [], "the first failure is not one yet");
  });
  test("nothing recorded since the last run is a silence that is still open", () => {
    const now = new Date(at("12:30"));
    const day = (iso: string) => new Date(`${iso}T09:00:00+05:30`).toISOString();
    assert.deepEqual(silences([], day("2026-12-12"), now), [], "yesterday's run, and today's still to come");
    assert.deepEqual(silences([], day("2026-12-11"), now), [{ check: null, fromIso: day("2026-12-11"), toIso: null, runs: 0, detail: null }], "a day missed");
    assert.deepEqual(silences([], null, now), [], "it has never run");
  });
});

describe("days", () => {
  test("90 of them, ending today in India", () => {
    const days = lastDays([{ iso: "2026-12-12", runs: 24, failed: 1 }], new Date("2026-12-12T19:00:00Z")); // 00:30 on the 13th
    assert.deepEqual([days.length, days[0]?.iso, days.at(-1)?.iso], [90, "2026-09-15", "2026-12-13"]);
    assert.deepEqual(days.slice(-2).map(toneOf), ["some", "none"]);
  });
  test("the database's silence counts as failure, a day's run for each day of it, split at midnight", () => {
    const quiet = [{ fromIso: new Date("2026-12-11T09:00:00+05:30").toISOString(), toIso: at("09:00") }];
    const days = withSilences([{ iso: "2026-12-11", runs: 1, failed: 0 }, { iso: "2026-12-12", runs: 0, failed: 0 }, { iso: "2026-12-13", runs: 1, failed: 0 }], quiet, new Date(at("10:00")));
    assert.deepEqual(days.map((d) => [d.runs, d.failed, d.silent]), [[2, 1, 900], [1, 1, 1440], [1, 0, undefined]], "9 hours of the 13th is less than half a run");
    assert.deepEqual(days.map(toneOf), ["some", "bad", "ok"]);
    assert.equal(dayLine(days[1]!), "12 Dec: nothing recorded for 24 h");
  });
  test("a day whose one run failed is bad", () => {
    assert.equal(toneOf({ iso: "2026-12-13", runs: 1, failed: 1 }), "bad");
  });
});

test("uptime is a count while there is little of it, and never rounds up to 100%", () => {
  assert.equal(uptime(0, 0), "Not yet");
  assert.equal(uptime(12, 1), "11 of 12");
  assert.equal(uptime(26_000, 1), "99.99%");
  assert.equal(uptime(200_000, 1), "99.99%");
  assert.equal(uptime(26_000, 0), "100%");
});

test("how long it lasted", () => {
  assert.deepEqual([lasted(at("09:41"), at("10:21")), lasted(at("09:00"), at("12:10")), lasted(at("09:00"), at("11:00")), lasted("2026-12-10T00:00:00Z", "2026-12-13T00:00:00Z")], ["40 min", "3 h 10 min", "2 h", "3 days"]);
});
