// Pipeline edits on a real Postgres: each change saves, adds its activity line and its audit row; an edit
// made against an old rev is refused with who changed it; a change to what is already so writes nothing.
// Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { asc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { loadPipeline } from "@/lib/db/pipeline";
import { activity, audit, project } from "@/lib/db/schema";
import type { ProjectChange } from "@/lib/projects/change";
import { editProject, type Editor } from "@/lib/projects/edit";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const at = (s: number) => new Date(Date.parse("2026-12-06T10:00:00Z") + s * 1000);

describe("Pipeline edits", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let id: string;

  const edit = (by: Editor, rev: number, change: ProjectChange, s = 0) => h.run(editProject({ projectId: id, rev, change, by, now: at(s) }));
  /** the edit's error tag, or "ok" */
  const outcome = (by: Editor, rev: number, change: ProjectChange) =>
    h.run(
      editProject({ projectId: id, rev, change, by }).pipe(
        Effect.as("ok"),
        Effect.catchTags({ StaleEdit: (e) => Effect.succeed(`stale:${e.by}`), EditRefused: (e) => Effect.succeed(`refused:${e.reason}`) }),
      ),
    );
  const lines = async () => (await (await h.db()).select().from(activity).where(eq(activity.projectId, id)).orderBy(asc(activity.id))).map((a) => a.text);
  const row = async () => (await (await h.db()).select().from(project).where(eq(project.id, id)))[0];
  const shown = async () => (await h.run(loadPipeline("2026-12-06"))).rows.find((r) => r.id === id);

  before(async () => {
    h = await startHarness();
    const saved = await h.run(
      saveRequest("visit-edit-0001", { name: "Meera Iyer", email: "meera@saanvi.in", company: "Saanvi Textiles", details: "A B2B portal" }, { origin: "", country: "IN", lines: {} }),
    );
    id = saved.projectId;
  });
  after(async () => {
    await h?.stop();
  });

  test("taking a project saves the owner, bumps the rev, and writes the activity line and the audit row", async () => {
    assert.deepEqual(await edit(aryan, 0, { kind: "owner", ownerId: "aryan" }), { rev: 1 });
    assert.equal((await row())?.ownerId, "aryan");
    assert.equal((await lines()).at(-1), "Aryan took it");
    const [a] = await (await h.db()).select().from(audit).where(eq(audit.projectId, id));
    assert.equal(a?.crewId, "aryan");
    assert.equal(a?.action, "owner");
    assert.deepEqual([a?.before.ownerId, a?.after.ownerId], [null, "aryan"]);
  });

  test("giving it to someone names them; an unknown crew member is refused", async () => {
    await edit(aryan, 1, { kind: "owner", ownerId: "mayank" });
    assert.equal((await lines()).at(-1), "Aryan gave it to Mayank");
    assert.equal(await outcome(aryan, 2, { kind: "owner", ownerId: "nobody-here" }), "refused:no crew member nobody-here");
  });

  test("whose move, pause, reopen and close show in the Pipeline and read as the crew would say them", async () => {
    await edit(mayank, 2, { kind: "ball", ball: "client" });
    assert.equal((await shown())?.ball, "client");
    await edit(mayank, 3, { kind: "pause" });
    assert.equal((await shown())?.step, "paused");
    await edit(mayank, 4, { kind: "reopen" });
    assert.equal((await shown())?.step, "request");
    await edit(mayank, 5, { kind: "close" });
    assert.equal((await shown())?.step, "closed");
    assert.deepEqual((await lines()).slice(-4), ["Mayank marked it waiting on Meera", "Mayank paused it", "Mayank reopened it", "Mayank closed it"]);
    assert.equal((await shown())?.rev, 6);
  });

  test("an edit made against an older rev changes nothing and says who changed it", async () => {
    const before = (await lines()).length;
    assert.equal(await outcome(aryan, 5, { kind: "reopen" }), "stale:Mayank");
    assert.equal((await row())?.closedAt !== null, true);
    assert.equal((await lines()).length, before);
  });

  test("a change to what is already so writes nothing and keeps the rev", async () => {
    const before = (await (await h.db()).select().from(audit)).length;
    assert.deepEqual(await edit(aryan, 6, { kind: "close" }), { rev: 6 });
    assert.equal((await (await h.db()).select().from(audit)).length, before);
  });
});
