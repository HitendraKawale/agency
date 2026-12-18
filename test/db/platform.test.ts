// M1 on a real Postgres: a /contact request becoming a Pipeline project, and the outbox running the daily
// digest through its retries, dead letters and redrive. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { loadPipeline } from "@/lib/db/pipeline";
import { activity, client, outbox, project, request } from "@/lib/db/schema";
import { MAX_ATTEMPTS, redrive } from "@/lib/jobs/outbox";
import { tick } from "@/lib/jobs/tick";
import { saveRequest, type Sender } from "@/lib/requests/save";
import { startHarness } from "./harness";

const sender: Sender = { origin: "https://www.blankinterfaces.com", country: "IN", lines: { name: "Hi there" } };
const answers = (details: string, more: Partial<{ name: string; email: string; company: string }> = {}) => ({
  name: "Meera Iyer",
  email: "meera@saanvi.in",
  company: "Saanvi Textiles",
  details,
  ...more,
});

/** 6 Dec 2026 at hh:mm in India. */
const ist = (hhmm: string, day = "2026-12-06") => new Date(`${day}T${hhmm}:00+05:30`);

describe("requests and the outbox on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  before(async () => {
    h = await startHarness();
  });
  after(async () => {
    await h?.stop();
  });

  test("a request saves the request, its client, a Pipeline project at Request and the first activity line", async () => {
    const first = await h.run(saveRequest("visit-saanvi-0001", answers("B2B ordering portal for 40 stockists"), sender, { at: ist("08:10") }));
    assert.equal(first.saved, true);
    assert.equal(first.projectId, "saanvi-textiles");

    const db = await h.db();
    const [row] = await db.select().from(request).where(eq(request.id, first.id));
    assert.deepEqual(row?.lines, { name: "Hi there" });
    const [c] = await db.select().from(client).where(eq(client.id, "saanvi-textiles"));
    assert.equal(c?.contactName, "Meera Iyer");
    const [p] = await db.select().from(project).where(eq(project.id, "saanvi-textiles"));
    assert.equal(p?.ownerId, null);
    assert.equal(p?.dueOn, "2026-12-07");
    const lines = await db.select().from(activity).where(eq(activity.projectId, "saanvi-textiles"));
    assert.deepEqual(
      lines.map((a) => [a.initials, a.text]),
      [["MI", "Meera sent a request from the contact form"]],
    );

    const pipeline = await h.run(loadPipeline("2026-12-06"));
    const shown = pipeline.rows.find((r) => r.id === "saanvi-textiles");
    assert.equal(shown?.step, "request");
    assert.equal(shown?.summary, "B2B ordering portal for 40 stockists");
    assert.equal(shown?.source.label, "Contact form");
    assert.equal(pipeline.crew.length, 3);
  });

  test("the same request twice saves once; a different one from the same visit is a second project for the same client", async () => {
    const again = await h.run(saveRequest("visit-saanvi-0001", answers("B2B ordering portal for 40 stockists"), sender));
    assert.equal(again.saved, false);
    const both = await Promise.all([
      h.run(saveRequest("visit-saanvi-0001", answers("And a lookbook site"), sender)),
      h.run(saveRequest("visit-saanvi-0001", answers("And a lookbook site"), sender)),
    ]);
    assert.deepEqual(both.map((r) => r.saved).sort(), [false, true]);

    const db = await h.db();
    const projects = await db.select().from(project).where(eq(project.clientId, "saanvi-textiles"));
    assert.deepEqual(projects.map((p) => p.id).sort(), ["saanvi-textiles", "saanvi-textiles-2"]);
    assert.equal((await db.select().from(client)).length, 1);
  });

  test("a client is found by email whatever its case; a new company with a taken name gets the next id", async () => {
    const same = await h.run(saveRequest("visit-saanvi-0002", answers("Wholesale price list", { email: "MEERA@saanvi.in" }), sender));
    assert.equal(same.projectId, "saanvi-textiles-3");
    const other = await h.run(saveRequest("visit-other-0001", answers("Shop", { email: "x@other.in", name: "Ravi" }), sender));
    const db = await h.db();
    const [p] = await db.select().from(project).where(eq(project.id, other.projectId));
    assert.equal(p?.clientId, "saanvi-textiles-2");
  });

  test("before 09:00 in India the tick sends nothing; at 09:00 the digest goes out once with every new request", async () => {
    assert.deepEqual(await h.run(tick(ist("08:59"))), { done: 0, retried: 0, dead: 0 });
    assert.deepEqual(await h.run(tick(ist("09:00"))), { done: 1, retried: 0, dead: 0 });
    assert.equal(h.sent.length, 1);
    assert.match(h.sent[0]?.subject ?? "", /^4 project requests, /);
    assert.equal(h.sent[0]?.idempotencyKey, "digest:2026-12-06");
    assert.match(h.sent[0]?.text ?? "", /B2B ordering portal for 40 stockists/);

    const db = await h.db();
    assert.ok((await db.select().from(request)).every((r) => r.mailedAt !== null));
    assert.deepEqual(await h.run(tick(ist("09:01"))), { done: 0, retried: 0, dead: 0 });
    assert.equal(h.sent.length, 1);
  });

  test("a digest Resend can't take now is tried again later, and the requests wait for it", async () => {
    await h.run(saveRequest("visit-late-0001", answers("A late one", { email: "late@x.in", name: "Late" }), sender));
    h.answers.push(503);
    assert.deepEqual(await h.run(tick(ist("09:00", "2026-12-07"))), { done: 0, retried: 1, dead: 0 });
    const db = await h.db();
    const [job] = await db.select().from(outbox).where(eq(outbox.key, "digest:2026-12-07"));
    assert.equal(job?.attempts, 1);
    assert.match(job?.lastError ?? "", /Resend 503/);
    assert.equal((await db.select().from(request).where(eq(request.details, "A late one")))[0]?.mailedAt, null);

    // not due yet a minute later: the first retry waits about a minute (48 to 72 s)
    assert.deepEqual(await h.run(tick(ist("09:00", "2026-12-07"))), { done: 0, retried: 0, dead: 0 });
    assert.deepEqual(await h.run(tick(ist("09:02", "2026-12-07"))), { done: 1, retried: 0, dead: 0 });
    assert.match(h.sent.at(-1)?.subject ?? "", /^1 project request, /);
  });

  test("a refused digest is dead at once, stays dead, and `redrive` sends it", async () => {
    await h.run(saveRequest("visit-dead-0001", answers("Refused", { email: "dead@x.in", name: "Dead" }), sender));
    h.answers.push(422);
    assert.deepEqual(await h.run(tick(ist("09:00", "2026-12-08"))), { done: 0, retried: 0, dead: 1 });
    assert.deepEqual(await h.run(tick(ist("10:00", "2026-12-08"))), { done: 0, retried: 0, dead: 0 });

    const db = await h.db();
    const [job] = await db.select().from(outbox).where(eq(outbox.key, "digest:2026-12-08"));
    assert.ok(job?.deadAt);
    assert.equal(await h.run(redrive(job.id)), true);
    assert.equal(await h.run(redrive(job.id)), false, "only a dead job can be redriven");
    // a redrive is due now, so this tick runs on the real clock; after 09:00 in India it also sends today's
    // digest, so check the redriven job itself rather than how many the tick sent
    await h.run(tick(new Date()));
    const [redriven] = await db.select().from(outbox).where(eq(outbox.id, job.id));
    assert.ok(redriven?.doneAt, "the redriven digest is sent");
    assert.ok(h.sent.some((m) => /Refused/.test(m.text)));
  });

  test(`a digest that keeps failing is dead after ${MAX_ATTEMPTS} attempts`, async () => {
    await h.run(saveRequest("visit-flaky-0001", answers("Flaky", { email: "flaky@x.in", name: "Flaky" }), sender));
    h.answers.push(...Array<number>(MAX_ATTEMPTS).fill(500));
    const results = [];
    // each retry waits at most 1.2 × 2^(n-1) minutes, so a tick an hour apart always finds it due
    for (let i = 0; i < MAX_ATTEMPTS; i++) results.push(await h.run(tick(new Date(ist("09:00", "2026-12-09").getTime() + i * 3_600_000))));
    assert.deepEqual(
      results.map((r) => r.dead),
      [0, 0, 0, 0, 1],
    );
    const db = await h.db();
    const [job] = await db.select().from(outbox).where(eq(outbox.key, "digest:2026-12-09"));
    assert.equal(job?.attempts, MAX_ATTEMPTS);
  });

  test("a stored request with fields of its own (the Worker's id) saves only the answers", async () => {
    const stored = { id: 1, at: "2026-11-29T05:40:06.617Z", ...answers("Imported from the Worker", { email: "w@x.in", name: "Wren" }) };
    const r = await h.run(saveRequest("", stored, sender, { idem: "worker:1" }));
    assert.equal(r.saved, true);
    assert.notEqual(r.id, 1);
  });
});
