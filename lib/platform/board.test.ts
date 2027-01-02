import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyToRow, nextState } from "@/lib/projects/change";
import { boardGroups, dropOn, placeIn, whyNot } from "./board";
import { pipelineFixture } from "./fixtures/pipeline";
import { defaultDisplay, orderRows, steps, type PipelineRow, type Step } from "./pipeline";

const data = pipelineFixture("2026-12-02");
const base = data.rows[0] as PipelineRow;
const on = (step: Step, reached?: PipelineRow["reached"]): PipelineRow => ({ ...base, step, reached });
const kind = (row: PipelineRow, to: Step) => {
  const d = dropOn(row, "step", to);
  return d?.kind === "edit" ? d.change.kind : (d?.kind ?? null);
};

describe("dropOn", () => {
  it("does only what really moves a project there", () => {
    assert.equal(kind(on("request"), "proposal"), "proposal");
    assert.equal(kind(on("accepted"), "active"), "start");
    assert.equal(kind(on("request"), "active"), null);
    assert.equal(kind(on("proposal"), "accepted"), null);
    assert.equal(kind(on("active"), "accepted"), null);
    assert.equal(kind(on("active"), "paused"), "pause");
    assert.equal(kind(on("closed"), "paused"), null);
  });
  it("reopens only onto the step it had reached", () => {
    assert.equal(kind(on("paused", "accepted"), "accepted"), "reopen");
    assert.equal(kind(on("paused", "accepted"), "active"), null);
    assert.equal(kind(on("closed"), "request"), "reopen");
  });
  it("lands every edit in the column it was dropped on, and the server would take it", () => {
    for (const from of steps)
      for (const to of steps) {
        const row = on(from, from === "paused" || from === "closed" ? "revision" : undefined);
        const drop = dropOn(row, "step", to);
        if (drop?.kind !== "edit") continue;
        assert.equal(applyToRow(row, drop.change, data.todayIso).step, to, `${from} to ${to}`);
        const at = new Date(0);
        const state = { ownerId: null, ball: "us", pausedAt: from === "paused" ? at : null, closedAt: from === "closed" ? at : null, sharedAt: null, heldAt: null, deletedAt: null, urgency: "normal" } as const;
        assert.ok(nextState(state, drop.change, at), `${from} to ${to}`);
      }
  });
  it("says why for every column that refuses", () => {
    for (const from of steps)
      for (const to of steps) {
        const row = on(from, from === "paused" || from === "closed" ? "revision" : undefined);
        if (from !== to && !dropOn(row, "step", to)) assert.ok(whyNot(row, "step", to), `${from} to ${to}`);
      }
  });
  it("hands a project over when the columns are people", () => {
    assert.deepEqual(dropOn({ ...base, ownerId: "a" }, "owner", "b"), { kind: "edit", change: { kind: "owner", ownerId: "b" } });
    assert.deepEqual(dropOn({ ...base, ownerId: "a" }, "owner", ""), { kind: "edit", change: { kind: "owner", ownerId: null } });
    assert.equal(dropOn({ ...base, ownerId: null }, "owner", ""), null);
    assert.equal(dropOn(base, "source", "Call"), null);
  });
});

describe("the board", () => {
  it("keeps empty columns, and Closed only when it is shown", () => {
    const keys = boardGroups({ ...data, rows: [] }, "all", defaultDisplay).map((g) => g.key);
    assert.deepEqual(keys, ["request", "proposal", "revision", "accepted", "active", "paused"]);
  });
  it("has somewhere to drop a card so that nobody has it", () => {
    const owned = data.rows.map((r) => ({ ...r, ownerId: data.crew[0]?.id ?? "" }));
    const keys = boardGroups({ ...data, rows: owned }, "all", { ...defaultDisplay, grouping: "owner" }).map((g) => g.key);
    assert.deepEqual(keys, [...data.crew.map((c) => c.id), ""]);
  });
  it("opens the gap where the list's order will put the card", () => {
    const rows = orderRows(data.rows, "deadline");
    rows.forEach((r, i) => assert.equal(placeIn(rows.filter((x) => x !== r), r, "deadline"), i));
  });
});
