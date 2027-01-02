import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBy, eveningOf } from "./promise";

const on = (ist: string) => answerBy(new Date(`${ist}:00+05:30`));

test("the answer is due the next working day in India", () => {
  assert.equal(on("2026-12-02T09:12"), "2026-12-03", "Wednesday, by Thursday");
  assert.equal(on("2026-12-02T23:59"), "2026-12-03", "late on Wednesday is still Wednesday");
  assert.equal(on("2026-12-03T00:01"), "2026-12-04", "and a minute past midnight is Thursday");
  for (const day of ["2026-12-04T22:00", "2026-12-05T10:00", "2026-12-06T10:00"]) assert.equal(on(day), "2026-12-07", `${day}, by Monday`);
});

test("it is said by its weekday", () => {
  assert.equal(eveningOf("2026-12-03"), "Thursday evening");
  assert.equal(eveningOf("2026-12-07"), "Monday evening");
});
