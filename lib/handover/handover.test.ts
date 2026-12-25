import assert from "node:assert/strict";
import { test } from "node:test";
import { lifecycleFromStep, lifecyclePosition } from "@/lib/platform/lifecycle";
import { fileProblem, filesByPhase, handoverProblem, hostOf, webAddress, withHandover } from "./handover";

test("a link has to be an https address without a login in it", () => {
  assert.equal(webAddress(" https://drive.example.com/a b "), null);
  assert.equal(webAddress(" https://github.com/lumen/app "), "https://github.com/lumen/app");
  for (const bad of ["http://a.com", "javascript:alert(1)", "https://me:pw@a.com", "https://localhost", "github.com/x", "", `https://a.com/${"x".repeat(2000)}`]) assert.equal(webAddress(bad), null, bad);
  assert.equal(hostOf("https://www.figma.com/file/1"), "figma.com");
});

test("what stops a handover and a file", () => {
  const fields = { letter: "Thank you", docUrl: "", quote: "", quoteName: "", quoteRole: "" };
  assert.equal(handoverProblem(fields, true), null, "the doc and the quote can be left out");
  assert.equal(handoverProblem({ ...fields, letter: " " }, false), null);
  assert.equal(handoverProblem({ ...fields, letter: " " }, true), "Write the letter.");
  assert.match(handoverProblem({ ...fields, docUrl: "notion.so/x" }, false) ?? "", /https/);
  assert.equal(handoverProblem({ ...fields, quote: "Good" }, true), "Say whose words they are.");
  assert.equal(fileProblem({ label: "", url: "https://a.com" }), "Give it a name.");
});

test("files go under their phases, the latest first, and one whose phase is gone isn't lost", () => {
  const file = (id: number, phaseId: string | null) => ({ id, phaseId, label: `f${id}`, url: "https://a.com" });
  const groups = filesByPhase([file(1, "build"), file(2, null), file(3, "launch"), file(4, "old")], [{ id: "build", name: "Build" }, { id: "launch", name: "Launch" }]);
  assert.deepEqual(groups.map((g) => [g.name, g.files.map((f) => f.id)]), [["The whole project", [2, 4]], ["Launch", [3]], ["Build", [1]]]);
});

test("the tenth step: on once the work is finished, done once it is sent, and left alone before", () => {
  const steps = lifecycleFromStep({ step: "active" });
  const on = { sentIso: null, openedIso: null, finished: false, paused: false };
  assert.equal(lifecyclePosition(withHandover(steps, on, null)), 6);
  assert.equal(lifecyclePosition(withHandover(steps, { ...on, finished: true }, null)), 10);
  assert.equal(lifecyclePosition(withHandover(steps, { ...on, finished: true, paused: true }, null)), 6);
  const sent = withHandover(steps, { ...on, sentIso: "2026-12-18", openedIso: "2026-12-19" }, "Priya");
  assert.equal(lifecyclePosition(sent), null);
  assert.deepEqual([sent[9]?.state, sent[9]?.fact], ["done", "Sent, and Priya opened it 19 Dec"]);
});
