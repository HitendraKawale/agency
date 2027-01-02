// Deleting a project and erasing it for good (lib/projects/change.ts, lib/projects/erase.ts) on a real Postgres.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { Effect } from "effect";
import type { Database } from "@/lib/db/db";
import { loadDeals } from "@/lib/analytics/load";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject, sharedWith } from "@/lib/db/portal";
import { audit, client, crew, decision, invoice, outbox, project } from "@/lib/db/schema";
import { replyToClient } from "@/lib/inbox/write";
import { editProject, type Editor } from "@/lib/projects/edit";
import { eraseProject } from "@/lib/projects/erase";
import type { ProjectChange } from "@/lib/projects/change";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const now = new Date("2026-09-15T06:00:00Z");

describe("deleting and erasing projects", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let n = 0;
  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@erase.test" }).where(eq(crew.id, "aryan"));
  });
  after(async () => h?.stop());

  const add = async (email = `c${++n}@erase.test`) => (await h.run(addRequest({ request: { name: "Meera Iyer", company: `Erase ${++n}`, email, details: "A site", source: "Call", referrer: "" }, by: aryan, now }))).projectId;
  const edit = async (projectId: string, change: ProjectChange) => {
    const [p] = await db.select().from(project).where(eq(project.id, projectId));
    return h.run(editProject({ projectId, rev: p!.rev, change, by: aryan, now }).pipe(Effect.as("ok"), Effect.catchTags({ StaleEdit: () => Effect.succeed("stale"), EditRefused: (e) => Effect.succeed(e.reason) })));
  };
  const erase = (projectId: string) => h.run(eraseProject({ projectId, by: aryan, now }).pipe(Effect.map((r) => (r.clientErased ? "with its client" : "erased")), Effect.catchTags({ StaleEdit: () => Effect.succeed("stale"), EditRefused: (e) => Effect.succeed(e.reason) })));
  const listed = async (which: "kept" | "deleted") => (await h.run(loadPipeline("2026-09-15", which))).rows.map((r) => r.id);
  const signed = async (email: string) => {
    const id = await add(email);
    await h.run(startDraft({ projectId: id, by: aryan, now }));
    const r = (await h.run(loadProposal(id)))!;
    await h.run(saveDraft({ projectId: id, draftRev: r.draftRev, content: { ...r.draft!, title: "A site", intro: "Hello", phases: [{ id: "a", name: "Build", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [{ id: "l", title: "Site", note: "", pricePaise: 90_000_00 }] }], validUntilIso: "2026-10-01" }, by: aryan, now }));
    await h.run(sendProposal({ projectId: id, draftRev: (await h.run(loadProposal(id)))!.draftRev, note: "First", by: aryan, now }));
    await h.run(acceptProposal({ projectId: id, email, version: 1, plan: "fixed", signerName: "Meera Iyer", company: "Erase Ltd", poNumber: "", signature: "M10 20 L30 40 L50 20", now: new Date(now.getTime() + 60_000) }));
    return id;
  };

  test("a deleted project leaves every list and its client, and comes back closed", async () => {
    const id = await add("gone@erase.test");
    await edit(id, { kind: "share" });
    assert.equal(await edit(id, { kind: "delete" }), "Close it before you delete it.");
    await edit(id, { kind: "close" });
    const counted = (await h.run(loadDeals())).length;
    assert.equal(await edit(id, { kind: "delete" }), "ok");
    assert.ok(!(await listed("kept")).includes(id));
    assert.ok((await listed("deleted")).includes(id));
    assert.equal((await h.run(loadDeals())).length, counted - 1);
    assert.deepEqual(await sharedWith(db, "gone@erase.test"), []);
    assert.equal(await h.run(loadPortalProject(id, { kind: "crew" })), null);
    assert.equal(await edit(id, { kind: "reopen" }), "It's deleted. Restore it first.");
    assert.equal(await edit(id, { kind: "restore" }), "ok");
    const back = (await h.run(loadPipeline("2026-09-15"))).rows.find((r) => r.id === id);
    assert.deepEqual([back?.step, back?.sharedIso, back?.deletedIso], ["closed", null, undefined]);
  });

  test("erasing takes everything about it, signature and waiting emails too, and its client when that was all", async () => {
    const id = await signed("all@erase.test");
    const [{ clientId }] = (await db.select({ clientId: project.clientId }).from(project).where(eq(project.id, id))) as [{ clientId: string }];
    await h.run(replyToClient({ projectId: id, body: "Hello", by: aryan, now } as Parameters<typeof replyToClient>[0]).pipe(Effect.ignore));
    await db.insert(decision).values({ title: "Use Postgres", projectId: id, crewId: "aryan" });
    assert.equal(await erase(id), "Delete it first. It can be erased from Deleted.");
    await edit(id, { kind: "close" });
    await edit(id, { kind: "delete" });
    assert.equal(await erase(id), "with its client");
    assert.equal(await erase(id), "It's been erased already.");
    const columns = (await db.execute(sql`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'project_id'`)).rows as { t: string }[];
    for (const { t } of columns) assert.equal(Number(((await db.execute(sql`select count(*) as n from ${sql.identifier(t)} where project_id = ${id}`)).rows[0] as { n: string }).n), 0, t);
    assert.equal((await db.select().from(client).where(eq(client.id, clientId))).length, 0);
    assert.ok((await db.select().from(decision)).some((d) => d.title === "Use Postgres" && d.projectId === null), "a decision outlives the project it was about");
    assert.ok(!(await db.select().from(outbox)).some((j) => j.doneAt === null && (j.payload.projectId === id || j.kind === "proposal")));
    assert.ok((await db.select().from(audit).where(eq(audit.action, "erase project"))).some((a) => a.before.projectId === id));
  });

  test("a client with another project stays, and so does that project", async () => {
    const [one, two] = [await add("two@erase.test"), await add("two@erase.test")];
    await edit(one, { kind: "close" });
    await edit(one, { kind: "delete" });
    assert.equal(await erase(one), "erased");
    assert.ok((await listed("kept")).includes(two));
  });

  test("an issued invoice keeps its project", async () => {
    const id = await signed("billed@erase.test");
    await edit(id, { kind: "close" });
    await db.execute(sql`update invoice set number = 'INV-T/001', year = 2026, seq = 1, issued_on = '2026-09-15', issued_at = now(), issued_by = 'aryan', total_paise = 1, facts = '{}', pdf = '\\x00' where project_id = ${id}`);
    assert.equal((await db.select().from(invoice).where(eq(invoice.projectId, id))).length, 1);
    assert.equal(await edit(id, { kind: "delete" }), "It has an invoice we issued, so it can be closed but not deleted.");
    // and even one that was deleted before the rule can't be erased
    await db.update(project).set({ deletedAt: now }).where(eq(project.id, id));
    assert.equal(await erase(id), "It has an invoice we issued, so it can be closed but not deleted.");
  });

  test("nothing new points at a project without erase.ts knowing", async () => {
    const found = (await db.execute(sql`select distinct conrelid::regclass::text as t from pg_constraint where contype = 'f' and confrelid = 'project'::regclass order by 1`)).rows.map((r) => (r as { t: string }).t);
    assert.deepEqual(found.toSorted(), ["acceptance", "activity", "attachment", "audit", "change", "cost_line", "decision", "deliverable", "handover", "invoice", "message", "need_received", "note", "payment_claim", "phase_progress", "project_crew", "project_doc", "project_link", "project_person", "proposal", "reaction", "referral_cut", "request", "task", "work_update"].toSorted());
  });
});
