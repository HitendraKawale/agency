// Decisions on a real Postgres: written down, discussed, edited, decided, replaced by a newer one and opened again, by the
// people who may. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import type { Database, Db } from "@/lib/db/db";
import { activity, crew, project } from "@/lib/db/schema";
import { loadPortalProject } from "@/lib/db/portal";
import { mayChange, readableBy } from "@/lib/decisions/decision";
import { countOpen, loadDecisions } from "@/lib/decisions/load";
import { addDecision, commentOnDecision, decide, editDecision, reopenDecision } from "@/lib/decisions/write";
import type { Mailer } from "@/lib/jobs/mail";
import { editProject, type Editor } from "@/lib/projects/edit";
import { addRequest } from "@/lib/requests/add";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const siddhi: Editor = { id: "siddhi", name: "Siddhi", initials: "SD" };
const T0 = new Date("2026-12-06T04:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const words = (title: string, decided = "") => ({ title, context: "Why it came up", decided, consequences: "" });

describe("decisions on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let projectId = "";

  const all = async () => (await h.run(loadDecisions(at(9_999)))).decisions;
  const one = async (id: number) => {
    const d = (await all()).find((x) => x.id === id);
    assert.ok(d, `no decision ${id}`);
    return d;
  };
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.insert(crew).values({ id: "siddhi", name: "Siddhi", initials: "SD" }).onConflictDoUpdate({ target: crew.id, set: { name: "Siddhi" } });
    await db.update(crew).set({ role: "member" });
    await db.update(crew).set({ role: "admin" }).where(eq(crew.id, "aryan"));
    ({ projectId } = await h.run(addRequest({ request: { name: "Priya", company: "Lumen", email: "priya@lumen.test", referrer: "", source: "Call", details: "Booking" }, by: aryan })));
  });
  after(async () => {
    await h?.stop();
  });

  test("anyone writes one and comments, but only its author or an admin edits and decides", async () => {
    const { id } = await h.run(addDecision({ words: words("  Hold slots   for 10 minutes "), projectId, by: mayank, now: at(1) }));
    await h.run(commentOnDecision({ id, body: "15 on the app?", by: siddhi, now: at(2) }));
    let d = await one(id);
    assert.deepEqual([d.title, d.project?.name, d.state, d.author.name, d.comments.map((c) => [c.author.name, c.body])], ["Hold slots for 10 minutes", "Lumen", "open", "Mayank", [["Siddhi", "15 on the app?"]]]);
    assert.equal(await h.run(countOpen()), 1);

    assert.equal(await failure(editDecision({ id, rev: d.rev, words: words("Hers", "x"), projectId, by: siddhi })), "EditRefused");
    assert.equal(await failure(decide({ id, rev: d.rev, by: siddhi })), "EditRefused");
    assert.equal(await failure(decide({ id, rev: d.rev, by: mayank })), "EditRefused", "it has to say what was decided");
    assert.equal(await failure(addDecision({ words: words(" "), projectId: null, by: mayank })), "EditRefused");
    assert.equal(await failure(addDecision({ words: words("About nothing"), projectId: "no-such", by: mayank })), "EditRefused");

    await h.run(editDecision({ id, rev: d.rev, words: words("Hold slots for 10 minutes", "Ten, everywhere."), projectId, by: aryan, now: at(10) }));
    const stale = await h.run(editDecision({ id, rev: d.rev, words: words("Mine"), projectId, by: mayank, now: at(14) }).pipe(Effect.flip));
    assert.deepEqual(stale._tag === "StaleEdit" && [stale.by, stale.secondsAgo], ["Aryan", 4]);

    d = await one(id);
    await h.run(decide({ id, rev: d.rev, by: mayank, now: at(20) }));
    d = await one(id);
    assert.deepEqual([d.state, d.decidedBy, d.decidedIso], ["decided", "Mayank", at(20).toISOString()]);
    assert.equal(await failure(editDecision({ id, rev: d.rev, words: words("Changed after"), projectId, by: aryan })), "EditRefused", "a decided one stays as it was decided");
    assert.equal(await failure(commentOnDecision({ id, body: "Noted", by: siddhi })), "ok");
  });

  test("a newer one replaces it only once it is decided, and opening that again puts the old one back", async () => {
    const old = (await all())[0];
    assert.ok(old);
    const replaces = { id: old.id, rev: old.rev };
    assert.equal(await failure(addDecision({ words: words("Hers"), projectId, replaces, by: siddhi })), "EditRefused");
    const both = await Promise.all([1, 2].map((n) => failure(addDecision({ words: words(`Hold slots for 15 minutes, take ${n}`, "Fifteen."), projectId, replaces, by: mayank }))));
    assert.deepEqual(both.sort(), ["StaleEdit", "ok"], "two people can't both replace it");
    const newer = (await one(old.id)).newer;
    assert.ok(newer);
    assert.equal((await one(old.id)).state, "decided", "still in force");
    assert.equal(await failure(reopenDecision({ id: old.id, rev: (await one(old.id)).rev, by: aryan })), "EditRefused");

    await h.run(decide({ id: newer.id, rev: 0, by: aryan }));
    assert.equal((await one(old.id)).state, "replaced");
    assert.deepEqual((await one(newer.id)).older.map((o) => o.id), [old.id]);
    await h.run(reopenDecision({ id: newer.id, rev: 1, by: mayank }));
    assert.deepEqual([(await one(newer.id)).state, (await one(newer.id)).decidedIso, (await one(old.id)).state], ["open", null, "decided"]);
  });

  test("it shows in the project's activity for the crew, never to its client, and doesn't change the project", async () => {
    const texts = (await db.select().from(activity).where(eq(activity.projectId, projectId))).map((a) => a.text);
    assert.ok(texts.includes("Mayank decided: Hold slots for 10 minutes"));
    const [p] = await db.select().from(project).where(eq(project.id, projectId));
    assert.ok(p);
    await h.run(editProject({ projectId, rev: p.rev, change: { kind: "share" }, by: aryan }));
    const seen = JSON.stringify(await h.run(loadPortalProject(projectId, { kind: "client", email: "priya@lumen.test" })));
    assert.match(seen, /Lumen/);
    assert.doesNotMatch(seen, /Hold slots|15 on the app/);
  });

  test("a price an admin wrote into a member's decision is taken out for that member, who can't save it back without it", async () => {
    const me = { id: "mayank", role: "member", can: ["projects"] } as const;
    await db.update(crew).set({ can: ["projects"] }).where(eq(crew.id, "mayank"));
    const { id } = await h.run(addDecision({ words: words("Host it for Rs 900", "Yes"), projectId: null, by: mayank }));
    let d = readableBy(await one(id), me);
    assert.deepEqual([d.title, mayChange(d, me)], ["Host it for Rs 900", true], "their own words");

    await h.run(editDecision({ id, rev: d.rev, words: { ...words("Host it", "Yes"), context: "Lumen pays us ₹5,80,000" }, projectId: null, by: aryan }));
    d = readableBy(await one(id), me);
    assert.deepEqual([d.context, mayChange(d, me)], ["Lumen pays us", false]);
    assert.equal(await failure(editDecision({ id, rev: d.rev, words: { title: d.title, context: d.context, decided: d.decided, consequences: "" }, projectId: null, by: mayank })), "EditRefused");
    assert.equal(await failure(decide({ id, rev: d.rev, by: mayank })), "EditRefused");

    await h.run(editDecision({ id, rev: d.rev, words: words("Host it", "Yes"), projectId: null, by: aryan }));
    d = readableBy(await one(id), me);
    assert.equal(mayChange(d, me), true, "nothing is hidden from them now");
    assert.equal(await failure(decide({ id, rev: d.rev, by: mayank })), "ok");
  });

  test("one about the agency has no project", async () => {
    const { id } = await h.run(addDecision({ words: words("Money in integer paise"), projectId: null, by: siddhi }));
    assert.equal((await one(id)).project, null);
  });
});
