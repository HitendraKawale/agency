// Running the agency on a real Postgres: what the tick measures and keeps, a database that refuses writes, jobs that
// died and what an admin does about them, and the numbers on Analytics. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { connect, createServer, type Socket } from "node:net";
import { after, before, describe, test } from "node:test";
import { desc, eq, sql } from "drizzle-orm";
import { Effect, Layer, ManagedRuntime } from "effect";
import { loadDeals } from "@/lib/analytics/load";
import { moneyOf, tally } from "@/lib/analytics/numbers";
import { answerChange, saveChange } from "@/lib/changes/write";
import { loadChecks } from "@/lib/checks/load";
import { Db, type Database } from "@/lib/db/db";
import { audit, checkRun, crew, outbox, project, request } from "@/lib/db/schema";
import { noBilling, noBusiness } from "@/lib/invoices/details";
import { loadInvoices, loadProjectInvoices } from "@/lib/invoices/load";
import { issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import { setSpam } from "@/lib/inbox/write";
import { loadJobs } from "@/lib/jobs/board";
import { dismissJobs, restoreJobs, sendJobsAgain } from "@/lib/jobs/dead";
import { Mailer } from "@/lib/jobs/mail";
import { drain, enqueue } from "@/lib/jobs/outbox";
import { handlers, tick } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
/** 6 Dec 2026 at hh:mm in India, before the 09:00 digest. */
const ist = (hhmm: string, day = "2026-12-06") => new Date(`${day}T${hhmm}:00+05:30`);

describe("the system on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const runs = async () => (await db.select().from(checkRun).orderBy(checkRun.id)).map((r) => [r.name, r.ok]);

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
  });
  after(async () => {
    await h?.stop();
  });

  test("the tick measures each check once a day in India and drops what is older than 90 days", async () => {
    await db.insert(checkRun).values({ name: "database", ok: true, ms: 3, at: ist("01:00", "2026-08-30") });
    assert.deepEqual(await h.run(tick(ist("01:00", "2026-12-01"))), { done: 0, retried: 0, dead: 0 });
    assert.deepEqual(await runs(), [["database", true], ["outbox", true], ["email", true]], "the old row is gone, and no Worker is set up here");
    await h.run(tick(ist("08:30", "2026-12-01")));
    assert.equal((await runs()).length, 3, "later the same day there is nothing to measure");
    await Promise.all([h.run(tick(ist("00:00", "2026-12-02"))), h.run(tick(ist("00:00", "2026-12-02")))]);
    assert.equal((await runs()).length, 6, "a new day measures again, and two ticks at once measure once");
  });

  test("a job nobody runs and emails that die on two days running are found, become an incident, and end", async () => {
    await enqueue(db, { kind: "reply", key: "reply:0", payload: { messageId: 0 }, runAfter: ist("00:30", "2026-12-03") });
    await h.run(saveRequest("visit-check-0001", { name: "Meera Iyer", email: "meera@saanvi.in", company: "Saanvi", details: "A portal" }, { origin: "", country: "IN", lines: {} }, { at: ist("00:36", "2026-12-03") }));
    // 01:00 finds the late job and then runs it; the digests Resend refuses are enqueued by hand, before their hour
    await h.run(tick(ist("01:00", "2026-12-03")));
    h.answers.push(422);
    await enqueue(db, { kind: "digest", key: "digest:2026-12-04", runAfter: ist("01:01", "2026-12-03") });
    assert.equal((await h.run(tick(ist("01:01", "2026-12-03")))).dead, 1);
    await h.run(tick(ist("00:10", "2026-12-04")));
    // the next one dies just after midnight, before anything has measured the 5th
    h.answers.push(422);
    await enqueue(db, { kind: "digest", key: "digest:2026-12-05", runAfter: ist("00:05", "2026-12-05") });
    assert.equal((await h.run(drain(handlers, { now: () => ist("00:05", "2026-12-05") }))).dead, 1);
    await h.run(tick(ist("00:10", "2026-12-05")));

    const seen = await h.run(loadChecks(ist("06:00", "2026-12-05")));
    const email = seen.checks.find((c) => c.check === "email");
    assert.deepEqual([email?.ok, email?.detail, email?.runs, email?.failed], [false, "1 email gave up in the last day", 5, 2]);
    assert.deepEqual(seen.incidents.map((i) => [i.check, i.runs, i.toIso]), [["email", 2, null]], "the outbox failed once, which is no incident");
    assert.equal(seen.checks.find((c) => c.check === "outbox")?.failed, 1);

    // someone deals with both, and the next day's run passes though the 5th's digest died less than a day before it
    const dead = (await h.run(loadJobs({ admin: true, priced: true, now: ist("06:02", "2026-12-05") }))).jobs.filter((j) => j.group === "dead");
    assert.equal(dead.length, 2);
    await h.run(dismissJobs({ ids: dead.map((j) => j.id), by: aryan, now: ist("06:02", "2026-12-05") }));
    await h.run(tick(ist("00:00")));
    const later = await h.run(loadChecks(ist("00:01")));
    assert.deepEqual([later.checks.find((c) => c.check === "email")?.ok, later.incidents[0]?.toIso], [true, ist("00:00").toISOString()]);
  });

  test("a day and a half with no ticks shows as a silence, and counts against the database", async () => {
    // only read: a tick after 09:00 would send the digest, which the tests below don't expect
    const seen = await h.run(loadChecks(ist("13:00", "2026-12-07")));
    const silence = seen.incidents.find((i) => i.check === null);
    assert.deepEqual([silence?.fromIso, silence?.toIso], [ist("00:00").toISOString(), null]);
    const database = seen.checks.find((c) => c.check === "database");
    assert.deepEqual([database?.failed, database?.days.at(-2)?.silent, database?.days.at(-1)?.silent], [2, 1440, 780]);
  });

  test("a dead job says why to an admin only; it can be dismissed, brought back and sent again, once each, and never goes from the table", async () => {
    const data = await h.run(loadJobs({ admin: true, priced: true, now: ist("08:32") }));
    const job = data.jobs.find((j) => j.group === "dismissed");
    assert.deepEqual([job?.name, job?.about, job?.reason, data.totals.dead], ["Send the requests digest", "5 Dec", "Resend refused it (422)", 0]);
    const theirs = (await h.run(loadJobs({ admin: false, priced: false, now: ist("08:32") }))).jobs.find((j) => j.id === job?.id);
    assert.deepEqual([theirs?.reason, theirs?.error, theirs?.details], [null, null, null]);

    const one = { ids: [job!.id], by: aryan };
    assert.equal(await failure(dismissJobs({ ...one, now: ist("08:33") })), "EditRefused", "already dismissed");
    assert.deepEqual(await h.run(restoreJobs({ ...one, now: ist("08:33") })), { kind: "done", count: 1 });
    assert.equal((await h.run(loadJobs({ admin: true, priced: true, now: ist("08:34") }))).totals.dead, 1);

    const both = await Promise.all([failure(sendJobsAgain({ ...one, now: ist("08:35") })), failure(sendJobsAgain({ ...one, now: ist("08:35") }))]);
    assert.deepEqual(both.sort(), ["EditRefused", "ok"], "two presses send it once");
    const before = h.sent.length;
    assert.equal((await h.run(tick(ist("08:35")))).done, 1);
    assert.equal(h.sent.length, before + 1);
    assert.equal((await h.run(loadJobs({ admin: true, priced: true, now: ist("08:36") }))).jobs.find((j) => j.id === job?.id)?.group, "done");
    const trail = await db.select({ action: audit.action, after: audit.after }).from(audit).where(sql`${audit.after} ->> 'jobId' = ${String(job?.id)}`).orderBy(desc(audit.id));
    assert.deepEqual(trail.map((a) => a.action), ["job sent again", "job restored", "job dismissed"]);
    assert.equal((await db.select().from(outbox).where(eq(outbox.id, job!.id))).length, 1);
  });

  test("one that is dismissed, sent again and dies again is dead again", async () => {
    await enqueue(db, { kind: "nobody-runs-this", key: "nobody:1", runAfter: ist("08:40") });
    await h.run(tick(ist("08:40")));
    const find = async (now: Date) => (await h.run(loadJobs({ admin: true, priced: true, now }))).jobs.find((j) => j.name === "Nobody runs this");
    const job = await find(ist("08:41"));
    assert.deepEqual([job?.group, job?.reason], ["dead", "Nothing here knows how to run it"]);
    await h.run(dismissJobs({ ids: [job!.id], by: aryan, now: ist("08:41") }));
    assert.equal((await find(ist("08:42")))?.group, "dismissed");
    await h.run(sendJobsAgain({ ids: [job!.id], by: aryan, now: ist("08:42") }));
    await h.run(tick(ist("08:43")));
    assert.equal((await find(ist("08:44")))?.group, "dead");
  });

  test("analytics counts what a request became, and leaves spam out", async () => {
    const day = (d: number) => new Date(ist("12:00").getTime() + d * 86_400_000);
    const ask = async (n: number, email: string) => (await h.run(saveRequest(`visit-count-000${n}`, { name: "Dr. Priya Shetty", email, company: `Lumen ${n}`, details: "Patients book by phone" }, { origin: "", country: "IN", lines: {} }, { at: day(0) }))).projectId;
    const projectId = await ask(1, "priya@lumen.test");
    const spam = await ask(2, "x@spam.test");
    const [r] = await db.select({ id: request.id }).from(request).where(eq(request.projectId, spam));
    const start = tally(await h.run(loadDeals()), new Map());
    await h.run(setSpam({ requestId: r!.id, spam: true, by: aryan }));

    await h.run(startDraft({ projectId, by: aryan, now: day(1) }));
    const draft = await h.run(loadProposal(projectId));
    const content = { ...draft!.draft!, title: "Booking site", intro: "Half the calls are people asking for a slot.", phases: [{ id: "build", name: "Build", startIso: "2026-12-20", endIso: "2027-02-16", note: "", lines: [{ id: "a", title: "Booking site", note: "", pricePaise: 5_00_000_00 }] }], validUntilIso: "2026-12-30" };
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: draft!.draftRev, content, by: aryan }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now: day(2) }));
    await h.run(acceptProposal({ projectId, email: "priya@lumen.test", version: 1, plan: "fixed", signerName: "Dr. Priya Shetty", company: "Lumen", poNumber: "", signature: "M10 20 L30 40", now: day(5) }));
    const books = async () => (await h.run(loadProjectInvoices(projectId, day(6))))!;
    await h.run(saveBusiness({ rev: 0, details: { ...noBusiness, legalName: "Name Surname", address: "12 Example Road", accountName: "NAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank" }, nextSeq: 1, by: aryan }));
    await h.run(saveBilling({ projectId, rev: (await books()).billing.rev, details: { ...noBilling, name: "Lumen", address: "14 Example Road", tdsPct: 10 }, by: aryan }));
    const x = await books();
    const first = x.invoices[0]!;
    await h.run(issueInvoice({ invoiceId: first.id, seen: { rev: first.rev, businessRev: x.business.rev, billingRev: x.billing.rev, number: x.next.invoice }, by: aryan, now: day(6) }));
    const total = first.totalPaise;
    await h.run(recordPayment({ invoiceId: first.id, paid: { receivedPaise: total * 0.4, tdsPaise: total * 0.1, receivedOn: "2026-12-12", method: "NEFT", reference: "" }, receipt: false, owedPaise: total, by: aryan, now: day(6) }));

    const deals = await h.run(loadDeals());
    const t = tally(deals, moneyOf(await h.run(loadInvoices(day(7)))));
    assert.equal(t.requests, start.requests - 1, "the spam one is gone");
    assert.deepEqual([t.proposal, t.signed, t.invoiced, t.paid], [{ count: 1, paise: 5_00_000_00 }, { count: 1, paise: 5_00_000_00 }, { count: 1, paise: total }, { count: 1, paise: total / 2 }]);
    const deal = deals.find((d) => d.projectId === projectId);

    // a change they accepted after signing is signed money too, as it is on the Pipeline; one they turned down isn't
    const { id } = await h.run(saveChange({ projectId, of: null, messageId: null, fields: { title: "Reminders", body: "The day before.", lineId: "a", pricePaise: 90_000_00, days: 0 }, send: true, by: aryan, now: day(8) }));
    await h.run(answerChange({ projectId, email: "priya@lumen.test", id, accept: true, toIso: null, now: day(9) }));
    const other = await h.run(saveChange({ projectId, of: null, messageId: null, fields: { title: "An app", body: "For phones.", lineId: "a", pricePaise: 70_000_00, days: 0 }, send: true, by: aryan, now: day(10) }));
    await h.run(answerChange({ projectId, email: "priya@lumen.test", id: other.id, accept: false, toIso: null, now: day(11) }));
    const [worth] = await db.select({ paise: project.valuePaise }).from(project).where(eq(project.id, projectId));
    assert.deepEqual([(await h.run(loadDeals())).find((d) => d.projectId === projectId)?.signedPaise, worth?.paise], [5_90_000_00, 5_90_000_00]);
    assert.deepEqual([deal?.askedIso, deal?.proposedIso, deal?.signedIso, deal?.source], ["2026-12-06", "2026-12-08", "2026-12-11", "Contact form"]);

    // the invoice's job names its client and number, and the number only for someone who may see prices
    const about = async (priced: boolean) => (await h.run(loadJobs({ admin: false, priced, now: day(6) }))).jobs.find((j) => j.name === "Send an invoice")?.about;
    assert.deepEqual([await about(true), await about(false)], [`Lumen 1, ${x.next.invoice}`, "Lumen 1"]);
  });

  test("a database that goes silent in the middle of the jobs is said within the tick's minute, and nothing is sent twice", { timeout: 70_000 }, async () => {
    const url = new URL((db as Database & { $client: { options: { connectionString?: string } } }).$client.options.connectionString!);
    // a wire to the real database that can be cut without closing it, as a paused one does
    const ends = new Set<Socket>();
    let cut = false;
    const wire = createServer((near) => {
      const far = connect(Number(url.port || 5432), url.hostname);
      for (const [a, b] of [[near, far], [far, near]] as const) {
        ends.add(a);
        a.on("error", () => {});
        a.on("close", () => b.destroy());
        a.on("data", (d) => void (cut || b.write(d)));
      }
    });
    await new Promise<void>((resolve) => wire.listen(0, "127.0.0.1", resolve));
    const address = wire.address();
    const through = new URL(url);
    through.port = String(typeof address === "object" && address ? address.port : 0);
    const cuttable = ManagedRuntime.make(Layer.mergeAll(Db.fromUrl(through.toString()), Layer.succeed(Mailer, Mailer.of({ configured: true, send: () => Effect.sync(() => void (cut = true)) }))));
    try {
      await db.delete(outbox);
      await enqueue(db, { kind: "digest", key: "digest:2026-12-05", runAfter: new Date(Date.now() - 1000) });
      const started = Date.now();
      const result = await cuttable.runPromise(tick(undefined, { budgetMs: 20_000 }));
      // the email went and the database stopped before it could be marked as sent
      assert.deepEqual([cut, result.checks], [true, "the database doesn't answer"]);
      assert.ok(Date.now() - started < 50_000, "before the Worker hangs up, at 55 seconds");
      const [job] = await db.select().from(outbox).where(eq(outbox.key, "digest:2026-12-05"));
      assert.ok(job?.lockedUntil && !job.doneAt, "it is claimed, and goes again under the same key, which Resend takes once");
      // five transactions that find it silent at their first word, which is every place in the pool
      const many = (f: (d: Database, n: number) => Promise<unknown>) =>
        cuttable.runPromise(Effect.gen(function* () {
          return yield* (yield* Db).use((d) => Promise.allSettled([1, 2, 3, 4, 5].map((n) => f(d, n))));
        }));
      cut = false;
      await many((d) => d.execute(sql`select pg_sleep(0.1)`));
      cut = true;
      const failed = await many((d) => d.transaction((tx) => tx.execute(sql`select 1`)));
      assert.ok(failed.every((r) => r.status === "rejected"));
      // the dead connections are gone, so the next query works as soon as the database does
      cut = false;
      await cuttable.runPromise(Effect.gen(function* () {
        yield* (yield* Db).use((d) => Promise.all([1, 2, 3, 4, 5, 6].map(() => d.execute(sql`select 1`))));
      }));
    } finally {
      for (const e of ends) e.destroy();
      wire.close();
      await cuttable.dispose();
    }
  });

  test("a database that answers reads and refuses writes is said by the tick, in its answer, since it can't be stored", async () => {
    const url = (db as Database & { $client: { options: { connectionString?: string } } }).$client.options.connectionString;
    const name = new URL(url!).pathname.slice(1);
    // what Neon did to production: every new connection is read only
    await db.execute(sql.raw(`alter database "${name}" set default_transaction_read_only = on`));
    const readOnly = ManagedRuntime.make(Layer.mergeAll(Db.fromUrl(url!), Mailer.layer));
    const said = { done: 0, retried: 0, dead: 0, checks: "the database answers reads but refuses writes" };
    try {
      assert.deepEqual(await readOnly.runPromise(tick(new Date())), said);
      assert.deepEqual(await readOnly.runPromise(tick(ist("08:41"))), said, "between two runs of the checks as well");
    } finally {
      await readOnly.dispose();
    }
  });

  test("a database that takes the connection and never answers is said by the tick well before the Worker hangs up", { timeout: 40_000 }, async () => {
    const open = new Set<Socket>();
    const mute = createServer((s) => open.add(s.on("error", () => {})));
    await new Promise<void>((resolve) => mute.listen(0, "127.0.0.1", resolve));
    const address = mute.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const silent = ManagedRuntime.make(Layer.mergeAll(Db.fromUrl(`postgres://x:x@127.0.0.1:${port}/x`), Mailer.layer));
    try {
      assert.deepEqual(await silent.runPromise(tick(undefined, { budgetMs: 20_000 })), { done: 0, retried: 0, dead: 0, checks: "the database doesn't answer" });
      // a page asks too, and gets an error rather than waiting for good
      const page = Effect.gen(function* () {
        yield* (yield* Db).use((d) => d.execute(sql`select 1`));
      });
      assert.equal(await silent.runPromise(page.pipe(Effect.as("ok"), Effect.catch((e) => Effect.succeed(e._tag)))), "DbError");
    } finally {
      for (const s of open) s.destroy();
      mute.close();
      await silent.dispose();
    }
  });
});
