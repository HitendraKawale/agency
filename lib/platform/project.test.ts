import assert from "node:assert/strict";
import { test } from "node:test";
import { barsOf, chapters, daysLate, goLive, phaseAt, quiet, stretches, weekday, weeksBetween, type Branch, type Commit, type Task } from "./project";

const task = (id: string, startIso: string, endIso: string): Task => ({ id, who: "a", title: id, startIso, endIso, kind: "work" });

test("a launch waits for the last task, and never comes early", () => {
  assert.equal(goLive("2026-12-16", [task("a", "2026-12-01", "2026-12-09")]), "2026-12-16");
  assert.equal(goLive("2026-12-16", [task("a", "2026-12-01", "2026-12-21")]), "2026-12-22");
  assert.equal(goLive("2026-12-16", []), "2026-12-16");
});

test("weeks start on Monday and cover both ends", () => {
  assert.equal(weekday("2026-12-07"), 0);
  assert.deepEqual(weeksBetween("2026-12-02", "2026-12-14"), ["2026-11-30", "2026-12-07", "2026-12-14"]);
});

test("a task that crosses a weekend is cut at the week, and two at once take two rows", () => {
  const bars = barsOf("2026-12-07", [task("a", "2026-12-04", "2026-12-09"), task("b", "2026-12-08", "2026-12-20"), task("c", "2026-12-10", "2026-12-10")]);
  assert.deepEqual(bars.map((b) => [b.task.id, b.from, b.to, b.row, b.starts, b.ends]), [["a", 0, 2, 0, false, true], ["b", 1, 6, 1, true, false], ["c", 3, 3, 0, true, true]]);
});

const c = (id: string, branch: string, more: Partial<Commit> = {}): Commit => ({ id, text: id, who: "a", whenIso: "2026-12-01", branch, ...more });

test("a branch runs from where it left main to where it came back, or to its newest work", () => {
  const branches: Branch[] = [{ id: "x", label: "x", lane: 1 }, { id: "y", label: "y", lane: 2, state: "waiting" }, { id: "z", label: "z", lane: 1 }];
  const got = stretches([c("5", "y"), c("4", "main", { merges: "x" }), c("3", "x"), c("2", "main", { opens: ["x", "y", "z"] }), c("1", "main")], branches);
  // z left main and nothing happened on it, so there is no line to draw
  assert.deepEqual(got.map((s) => [s.branch.id, s.from, s.to, s.merged]), [["x", 3, 1, true], ["y", 3, 0, false]]);
});

test("every line of the history is in one chapter, in the order it was in", () => {
  const phases = [{ name: "Build", startIso: "2026-11-10", endIso: "2026-11-20" }, { name: "Launch", startIso: "2026-11-25", endIso: "2026-12-10" }];
  const on = (id: string, whenIso: string, more: Partial<Commit> = {}) => c(id, "main", { whenIso, ...more });
  const history = [on("late", "2026-12-20"), on("launch", "2026-11-26"), on("between", "2026-11-22"), on("Approved Build", "2026-11-20", { merges: "b" }), on("build", "2026-11-10"), on("signed", "2026-11-01")];
  const got = chapters(history, phases);
  assert.deepEqual(got.map((x) => [x.name, x.commits.map((y) => y.id)]), [["Launch", ["late", "launch", "between"]], ["Build", ["Approved Build", "build"]], ["Before we started", ["signed"]]]);
  assert.equal(got[1]!.approved?.id, "Approved Build");
  assert.deepEqual(got.flatMap((x) => x.commits), history);
  assert.deepEqual(chapters(history, []).map((x) => x.name), [null]);
  assert.deepEqual(chapters([], phases), []);
});

test("rows stand apart for the days between them, up to a limit", () => {
  assert.deepEqual([quiet("2026-12-02", "2026-12-02"), quiet("2026-12-02", "2026-12-01"), quiet("2026-12-05", "2026-12-01"), quiet("2026-12-31", "2026-10-01")], [0, 0, 21, 64]);
});

test("work is late once its last day has passed, until somebody says it is done", () => {
  const t: Task = { id: "a", who: "x", title: "Slots", startIso: "2026-12-01", endIso: "2026-12-04", kind: "work" };
  assert.deepEqual(["2026-12-04", "2026-12-06"].map((today) => daysLate(t, today)), [0, 2]);
  assert.equal(daysLate({ ...t, doneIso: "2026-12-05" }, "2026-12-06"), 0);
  assert.equal(daysLate({ ...t, kind: "ask" }, "2026-12-06"), 0, "what a client owes us isn't our work being late");
  const phases = [{ endIso: "2026-12-03" }, { endIso: "2026-12-10" }];
  assert.deepEqual(["2026-12-03", "2026-12-04", "2026-12-20"].map((endIso) => phaseAt({ ...t, endIso }, phases)), [0, 1, 1]);
});
