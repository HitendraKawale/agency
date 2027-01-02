import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { activityText, applyToRow, changeRefused, nextState, stepActions, type ProjectState } from "./change";
import { pipelineFixture } from "../platform/fixtures/pipeline";

const now = new Date("2026-12-06T10:00:00Z");
const open: ProjectState = { ownerId: null, ball: "us", pausedAt: null, closedAt: null, sharedAt: null, heldAt: null, deletedAt: null, urgency: "normal" };
const hitendra = { id: "hitendra", name: "Hitendra" };

describe("project changes", () => {
  test("a change to what is already so is nothing to write", () => {
    assert.equal(nextState(open, { kind: "owner", ownerId: null }, now), null);
    assert.equal(nextState(open, { kind: "ball", ball: "us" }, now), null);
    assert.equal(nextState(open, { kind: "reopen" }, now), null);
    assert.equal(nextState({ ...open, closedAt: now }, { kind: "pause" }, now), null, "a closed project can't be paused");
  });

  test("reopen clears both dates; close keeps a pause date", () => {
    assert.deepEqual(nextState({ ...open, pausedAt: now, closedAt: now }, { kind: "reopen" }, now), open);
    assert.deepEqual(nextState({ ...open, pausedAt: now }, { kind: "close" }, now), { ...open, pausedAt: now, closedAt: now });
  });

  test("each step offers the actions that make sense there", () => {
    assert.deepEqual(stepActions("request"), ["pause", "close"]);
    assert.deepEqual(stepActions("paused"), ["reopen", "close"]);
    assert.deepEqual(stepActions("closed"), ["reopen"]);
  });

  test("only a closed project can be deleted, and a deleted one can only come back", () => {
    const closed = { ...open, closedAt: now };
    assert.equal(changeRefused(open, { kind: "delete" }), "Close it before you delete it.");
    assert.equal(changeRefused(closed, { kind: "delete" }), null);
    // it leaves its client too, and comes back closed and unshared
    const gone = nextState({ ...closed, sharedAt: now }, { kind: "delete" }, now)!;
    assert.deepEqual(gone, { ...closed, deletedAt: now });
    assert.equal(changeRefused(gone, { kind: "reopen" }), "It's deleted. Restore it first.");
    assert.equal(changeRefused(gone, { kind: "share" }), "It's deleted. Restore it first.");
    assert.equal(changeRefused(gone, { kind: "restore" }), null);
    assert.deepEqual(nextState(gone, { kind: "restore" }, now), closed);
    assert.equal(nextState(closed, { kind: "restore" }, now), null);
  });

  test("activity lines read the way the crew talks", () => {
    assert.equal(activityText({ kind: "owner", ownerId: "hitendra" }, hitendra, { contact: "x" }), "Hitendra took it");
    assert.equal(activityText({ kind: "owner", ownerId: "aryan" }, hitendra, { owner: "Aryan", contact: "x" }), "Hitendra gave it to Aryan");
    assert.equal(activityText({ kind: "ball", ball: "client" }, hitendra, { contact: "Dr. Priya Shetty" }), "Hitendra marked it waiting on Priya");
  });

  test("the instant change moves the row to the step the server will compute", () => {
    const row = pipelineFixture("2026-12-02").rows.find((r) => r.step === "request");
    assert.ok(row);
    const today = "2026-12-02";
    assert.equal(applyToRow(row, { kind: "pause" }, today).step, "paused");
    assert.equal(applyToRow(applyToRow(row, { kind: "close" }, today), { kind: "reopen" }, today).step, "request");
    assert.equal(applyToRow(row, { kind: "owner", ownerId: "mayank" }, today).ownerId, "mayank");
  });

  test("sharing keeps the first share's date; unsharing clears it", () => {
    const shared = nextState(open, { kind: "share" }, now);
    assert.deepEqual(shared, { ...open, sharedAt: now });
    assert.equal(nextState({ ...open, sharedAt: now }, { kind: "share" }, new Date()), null, "sharing again changes nothing");
    assert.deepEqual(nextState({ ...open, sharedAt: now }, { kind: "unshare" }, now), open);
    assert.equal(nextState(open, { kind: "unshare" }, now), null);
    assert.equal(activityText({ kind: "share" }, hitendra, { contact: "Meera Iyer" }), "Hitendra shared it with Meera");
  });
});
