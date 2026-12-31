// What the crew sets about a referrer, and joining by the link, on a real Postgres: cuts and the day they count from, linking
// one project or a whole client, delete, and every way the link can fail. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { makeAuth, whoIs } from "@/lib/auth/auth";
import type { Database, Db } from "@/lib/db/db";
import { authUser, crew, payout, project, referralCut, referrer, referrerLink } from "@/lib/db/schema";
import { noBilling, noBusiness } from "@/lib/invoices/details";
import { loadProjectInvoices } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import { createDraft, issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import { linkProjects, setCut, undoCredit, unlinkProject } from "@/lib/referrals/credit";
import { noReferrer } from "@/lib/referrals/details";
import { acceptJoining, claimJoining, emailJoining, findJoining, JOIN_COOKIE, joiningLink, joinToken, openJoining, stopJoiningEmail } from "@/lib/referrals/join";
import { findReferrer, loadReferrals } from "@/lib/referrals/load";
import { earned, type Picked } from "@/lib/referrals/share";
import { addReferrer, deleteReferrer, editReferrer, endReferrer, startReferrer, tagProject } from "@/lib/referrals/write";
import { addRequest } from "@/lib/requests/add";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const day = (d: number, s = 0) => new Date(Date.UTC(2026, 8, 15, 6) + (d * 86_400 + s) * 1000);
const iso = (d: number) => day(d).toISOString().slice(0, 10);

describe("referrers, their cuts and their joining link", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;
  const outcome = <A, E extends { _tag: string; reason?: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("done"), Effect.catch((x: E) => Effect.succeed(x.reason ?? x._tag))));
  const file = async (company: string, d: number, email = `${company.toLowerCase()}@client.test`, via: string | null = null) =>
    (await h.run(saveRequest(`visit-rr-${String(++seq).padStart(4, "0")}`, { name: "Someone", email, company, details: `Request ${seq}` }, { origin: "", country: "IN", lines: {} }, { referrerId: via, at: day(d) }))).projectId;
  const again = async (company: string, d: number) => (await h.run(addRequest({ request: { name: "Someone", company: "", email: `${company.toLowerCase()}@client.test`, details: `More ${++seq}`, source: "Call", referrer: "" }, by: aryan, now: day(d) }))).projectId;
  const clientOf = async (id: string) => (await db.select().from(project).where(eq(project.id, id)))[0]!.clientId;
  const books = async (id: string, now: Date) => (await h.run(loadProjectInvoices(id, now)))!;
  const paid = async (id: string, rupees: number, d: number) => {
    const now = day(d);
    if ((await books(id, now)).billing.rev === 0) await h.run(saveBilling({ projectId: id, rev: 0, details: { ...noBilling, name: "X", address: "14 Example Road", email: "x@client.test", tdsPct: 0 }, by: aryan, now }));
    const { invoiceId } = await h.run(createDraft({ projectId: id, bills: { lines: [{ description: "Work", amountPaise: rupees * 100 }] }, poNumber: "", by: aryan, now }));
    const x = await books(id, now);
    await h.run(issueInvoice({ invoiceId, seen: { rev: 0, businessRev: x.business.rev, billingRev: x.billing.rev, number: x.next.invoice }, by: aryan, now }));
    const i = (await books(id, now)).invoices.find((v) => v.id === invoiceId)!;
    await h.run(recordPayment({ invoiceId, owedPaise: owed(i), paid: { receivedPaise: owed(i), tdsPaise: 0, receivedOn: iso(d), method: "NEFT", reference: "" }, receipt: false, by: aryan, now }));
  };
  const one = async (id: string, d = 60) => (await h.run(loadReferrals(day(d)))).referrers.find((r) => r.id === id)!;
  const rupees = async (id: string) => earned(await one(id)) / 100;
  const start = (name: string, more: Partial<{ picks: (Picked & { pct: number })[]; past: boolean }> = {}, d = 0) => startReferrer({ name, picks: [], past: false, by: aryan, now: day(d), ...more });
  const link = (referrerId: string, picks: Picked[], d: number, past = false) => linkProjects({ referrerId, picks, past, by: aryan, now: day(d) });

  before(async () => {
    process.env.BETTER_AUTH_SECRET ??= "test-secret-0123456789abcdef0123456789abcdef";
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await h.run(saveBusiness({ rev: 0, details: { ...noBusiness, legalName: "Name", address: "12 Example Road", accountName: "NAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank" }, nextSeq: null, by: aryan }));
  });
  after(async () => {
    await h?.stop();
  });

  test("each project has its own cut, from the day it is set, and 20% until then", async () => {
    const [site, app] = [await file("Cuts", 0), await again("Cuts", 1)];
    const { id } = await h.run(start("Cut Case", { picks: [{ kind: "client", id: await clientOf(site), pct: 10 }] }, 1));
    assert.deepEqual((await one(id)).projects.map((p) => p.pct), [10, 10], "a client's cut is for all they have so far");
    await paid(site, 1000, 5);
    assert.equal(await rupees(id), 100);
    const cut = (projectId: string, pct: number, d: number) => setCut({ referrerId: id, projectId, pct, by: aryan, now: day(d) });
    await h.run(cut(site, 30, 10));
    assert.equal(await rupees(id), 100, "what was earned stays");
    await paid(site, 1000, 11);
    assert.equal(await rupees(id), 400);
    await h.run(cut(app, 0, 10));
    await paid(app, 1000, 12);
    assert.equal(await rupees(id), 400, "nothing on this one");
    const later = await again("Cuts", 13);
    assert.deepEqual((await one(id)).projects.map((p) => [p.id, p.pct]), [[site, 30], [app, 0], [later, 20]]);
    for (const pct of [25, 26, 27]) await h.run(cut(site, pct, 20));
    assert.equal((await db.select().from(referralCut).where(eq(referralCut.projectId, site))).filter((c) => c.fromOn === iso(20)).length, 1, "one row a day");
    for (const pct of [101, -1, 12.5]) assert.match(await outcome(cut(site, pct, 20)), /whole percentage/);
    assert.match(await outcome(cut(await file("Notlinked", 0), 10, 20)), /isn't linked/);
  });

  test("an old project counts from the day it is linked, unless what was paid before is counted too", async () => {
    const [a, b] = [await file("Past", 0), await file("Pasttwo", 0)];
    await paid(a, 1000, 5);
    await paid(b, 1000, 5);
    const { id } = await h.run(start("Past Case", {}, 9));
    await h.run(link(id, [{ kind: "project", id: a }], 10));
    assert.equal(await rupees(id), 0);
    await paid(a, 1000, 10);
    assert.equal(await rupees(id), 200, "the day itself counts");
    await h.run(link(id, [{ kind: "project", id: b }], 11, true));
    assert.equal(await rupees(id), 400);
  });

  test("one project brings only itself; a client brings what they ask for later; nobody's can be taken", async () => {
    const [a, b] = [await file("Scope", 0), await again("Scope", 1)];
    const client = await clientOf(a);
    const [x, y] = [(await h.run(start("Scope One"))).id, (await h.run(start("Scope Two"))).id];
    await h.run(link(x, [{ kind: "project", id: a }], 2));
    assert.deepEqual((await one(x)).projects.map((p) => p.id), [a]);
    assert.match(await outcome(link(y, [{ kind: "project", id: a }], 2)), /Someone else is credited/);
    await h.run(link(y, [{ kind: "client", id: client }], 2));
    const c = await again("Scope", 3);
    assert.deepEqual((await one(y)).projects.map((p) => p.id), [b, c]);
    assert.deepEqual((await one(x)).projects.map((p) => p.id), [a], "still theirs");
    // the first of them goes; the later ones stay
    const { auditIds } = await h.run(unlinkProject({ referrerId: y, projectId: b, by: aryan, now: day(4) }));
    assert.deepEqual((await one(y)).projects.map((p) => p.id), [c]);
    const d = await again("Scope", 5);
    assert.deepEqual((await one(y)).projects.map((p) => p.id), [c, d]);
    await h.run(undoCredit({ auditIds, by: aryan, now: day(5) }));
    assert.deepEqual((await one(y)).projects.map((p) => p.id), [b, c, d]);
    assert.match(await outcome(undoCredit({ auditIds, by: aryan })), /changed since/);
    // one that only follows can be taken off by itself
    await h.run(unlinkProject({ referrerId: y, projectId: c, by: aryan, now: day(6) }));
    assert.deepEqual((await one(y)).projects.map((p) => p.id), [b, d]);
  });

  test("a taken project stops the whole of an add, and leaves nobody behind", async () => {
    const a = await file("Whole", 0);
    await h.run(start("Whole One", { picks: [{ kind: "project", id: a, pct: 35 }] }));
    assert.equal((await one("whole-one")).projects[0]?.pct, 35);
    assert.match(await outcome(start("Whole Two", { picks: [{ kind: "client", id: await clientOf(a), pct: 20 }] })), /Someone else/);
    assert.equal(await one("whole-two"), undefined);
    assert.equal(await outcome(start("  ")), "They need a name.");
  });

  test("deleting someone keeps the projects, frees them, and never gives the name to anyone else", async () => {
    const a = await file("Gone", 0);
    const { id } = await h.run(start("Gone Case", { picks: [{ kind: "client", id: await clientOf(a), pct: 40 }] }));
    await paid(a, 1000, 5);
    await h.run(deleteReferrer({ id, by: aryan, now: day(6) }));
    assert.equal(await one(id), undefined);
    const [p] = await db.select().from(project).where(eq(project.id, a));
    assert.deepEqual([p?.referrerId, p?.referrer, p?.referralScope], [null, null, "none"]);
    assert.equal((await db.select().from(referrerLink).where(eq(referrerLink.referrerId, id))).length, 0);
    const next = await h.run(start("Gone Case", {}, 7));
    assert.equal(next.id, "gone-case-2");
    assert.equal(await h.run(findReferrer(id)), null, "an old link credits nobody");
    assert.equal((await db.select().from(project).where(eq(project.id, await file("Cookie", 8, undefined, id))))[0]?.referrerId, null);
    await db.insert(payout).values({ referrerId: next.id, paise: 100, method: "upi", reference: "", paidOn: iso(8), recordedBy: "aryan" });
    assert.match(await outcome(deleteReferrer({ id: next.id, by: aryan })), /payment to them on record/);
  });

  test("joining: the same link every time, once, and only while they have no email", async () => {
    const { id, linkId } = await h.run(start("Join Case"));
    const token = joinToken(linkId);
    assert.equal((await h.run(joiningLink({ referrerId: id, by: aryan, now: day(1) }))).linkId, linkId, "copying it again is the same one");
    assert.deepEqual(await findJoining(db, token, day(1)), { state: "open", name: "Join Case", by: "Aryan" });
    for (const bad of ["", "1", `${linkId}-aaaaaaaaaaaaaaaaaaaaaa`, `${linkId + 1}-${token.split("-").slice(1).join("-")}`]) assert.equal((await findJoining(db, bad, day(1))).state, "dead");
    assert.equal(await claimJoining(db, token, "nope", day(1)), "email");
    assert.equal(await claimJoining(db, token, "Aryan@Blank.test", day(1)), "taken");
    assert.equal(await claimJoining(db, token, "Join@Case.test", day(1)), "claimed");
    assert.equal(await openJoining(db, null, "join@case.test", day(1)), null, "not without the link in the browser");
    assert.equal(await openJoining(db, token, "other@case.test", day(1)), null);
    assert.equal(await acceptJoining(db, token, "other@case.test", day(1)), "dead");
    assert.equal(await whoIs(db, "join@case.test"), null);
    assert.equal(await acceptJoining(db, token, "join@case.test", day(1)), "joined");
    assert.equal(await acceptJoining(db, token, "join@case.test", day(1)), "joined", "twice is once");
    const who = await whoIs(db, "join@case.test");
    assert.equal(who?.kind === "client" && who.referrerId, id);
    assert.deepEqual(await findJoining(db, token, day(1)), { state: "used", referrerId: id });
    assert.equal(await claimJoining(db, token, "thief@case.test", day(1)), "dead");
    assert.match(await outcome(joiningLink({ referrerId: id, by: aryan })), /joined already/);
  });

  test("the code signs them in as the referrer, only in the browser that opened the link, and never as nobody", async () => {
    const codes = new Map<string, string>();
    const auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendLink: async () => {}, sendCode: async (email, code) => void codes.set(email, code), baseURL: "http://localhost:3000", log: () => {} });
    const headers = (token?: string) => new Headers({ origin: "http://localhost:3000", ...(token && { cookie: `${JOIN_COOKIE}=${token}` }) });
    const post = (path: string, body: object, token?: string) => auth.handler(new Request(`http://localhost:3000/api/auth${path}`, { method: "POST", headers: new Headers([...headers(token), ["content-type", "application/json"]]), body: JSON.stringify(body) }));
    const ask = (email: string, token?: string) => post("/email-otp/send-verification-otp", { email, type: "sign-in" }, token);
    const enter = (email: string, token?: string) => post("/sign-in/email-otp", { email, otp: codes.get(email) ?? "000000" }, token);

    const { id, linkId } = await h.run(start("Code Case", {}, 0));
    await db.update(referrerLink).set({ expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(referrerLink.id, linkId));
    const token = joinToken(linkId);
    assert.equal(await claimJoining(db, token, "code@case.test"), "claimed");
    await ask("code@case.test");
    assert.equal(codes.size, 0, "nothing is sent from another browser");
    assert.equal((await ask("code@case.test", token)).status, 200);
    assert.ok(codes.get("code@case.test"));
    const res = await enter("code@case.test", token);
    assert.equal(res.status, 200);
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    assert.equal((await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.email, "code@case.test");
    const who = await whoIs(db, "code@case.test");
    assert.equal(who?.kind === "client" && who.referrerId, id);

    // the link stops between the code and typing it
    const gone = await h.run(start("Code Gone", {}, 0));
    await db.update(referrerLink).set({ expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(referrerLink.id, gone.linkId));
    await claimJoining(db, joinToken(gone.linkId), "gone@case.test");
    await ask("gone@case.test", joinToken(gone.linkId));
    await h.run(endReferrer({ id: gone.id, ended: true, by: aryan }));
    const refused = await enter("gone@case.test", joinToken(gone.linkId));
    assert.deepEqual([refused.status, ((await refused.clone().json()) as { code?: string }).code], [403, "JOIN_REFUSED"]);
    assert.equal(refused.headers.getSetCookie().some((c) => c.includes("session_token=") && !/session_token=;/.test(c)), false, "no session");
  });

  test("someone who had an account here once isn't signed in as nobody when the link stops", async () => {
    const codes: string[] = [];
    const auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendLink: async () => {}, sendCode: async (_, code) => void codes.push(code), baseURL: "http://localhost:3000", log: () => {} });
    const { id, linkId } = await h.run(start("Known Once", {}, 0));
    await db.update(referrerLink).set({ expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(referrerLink.id, linkId));
    await db.insert(authUser).values({ id: "known-once", name: "Known", email: "known@once.test", emailVerified: true });
    const post = (path: string, body: object) => auth.handler(new Request(`http://localhost:3000/api/auth${path}`, { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json", cookie: `${JOIN_COOKIE}=${joinToken(linkId)}` }, body: JSON.stringify(body) }));
    await claimJoining(db, joinToken(linkId), "known@once.test");
    await post("/email-otp/send-verification-otp", { email: "known@once.test", type: "sign-in" });
    await h.run(endReferrer({ id, ended: true, by: aryan }));
    assert.equal((await post("/sign-in/email-otp", { email: "known@once.test", otp: codes[0] })).status, 403);
  });

  test("credit never slips to someone else: linking around them, deleting, and tagging what is theirs already", async () => {
    const [a, b] = [await file("Slip", 0), await again("Slip", 1)];
    const client = await clientOf(a);
    const [x, y] = [(await h.run(start("Slip One"))).id, (await h.run(start("Slip Two"))).id];
    await h.run(tagProject({ projectId: b, from: null, to: x, by: aryan, now: day(2) }));
    assert.match(await outcome(link(y, [{ kind: "client", id: client }], 3)), /asks for next/);
    await h.run(link(y, [{ kind: "project", id: a }], 3));
    // c follows b, which is x's; the same person picked again on it keeps what it earned
    const c = await again("Slip", 4);
    await paid(c, 1000, 5);
    assert.equal(await rupees(x), 200);
    await h.run(tagProject({ projectId: c, from: null, to: x, by: aryan, now: day(9) }));
    assert.equal(await rupees(x), 200);

    const [d, e] = [await file("Pass", 0), await again("Pass", 1)];
    await h.run(tagProject({ projectId: d, from: null, to: x, by: aryan, now: day(1) }));
    await h.run(tagProject({ projectId: e, from: null, to: y, by: aryan, now: day(2) }));
    const f = await again("Pass", 3);
    await h.run(deleteReferrer({ id: y, by: aryan, now: day(4) }));
    assert.ok(!(await one(x)).projects.some((p) => p.id === e || p.id === f), "nobody's, not the other one's");
  });

  test("a past project is linked with the cut it had", async () => {
    const a = await file("Pastcut", 0);
    await paid(a, 1000, 5);
    const { id } = await h.run(start("Past Cut"));
    await h.run(linkProjects({ referrerId: id, picks: [{ kind: "project", id: a }], past: true, pct: 35, by: aryan, now: day(6) }));
    assert.equal(await rupees(id), 350);
  });

  test("a link stops when it runs out, they are ended, or the crew types an email, and clearing that doesn't bring it back", async () => {
    const make = async (name: string) => h.run(start(name));
    const old = await make("Old Link");
    assert.equal((await findJoining(db, joinToken(old.linkId), day(13))).state, "open");
    assert.equal((await findJoining(db, joinToken(old.linkId), day(15))).state, "dead");
    assert.notEqual((await h.run(joiningLink({ referrerId: old.id, by: aryan, now: day(15) }))).linkId, old.linkId);
    const ended = await make("Ended Link");
    await h.run(endReferrer({ id: ended.id, ended: true, by: aryan, now: day(1) }));
    assert.equal((await findJoining(db, joinToken(ended.linkId), day(1))).state, "dead");
    const typed = await make("Typed Link");
    await claimJoining(db, joinToken(typed.linkId), "thief@typed.test", day(1));
    const none = { ...noReferrer, name: "Typed Link" };
    await h.run(editReferrer({ id: typed.id, from: none, to: { ...none, email: "real@typed.test" }, by: aryan, now: day(1) }));
    assert.equal(await acceptJoining(db, joinToken(typed.linkId), "thief@typed.test", day(1)), "dead");
    await h.run(editReferrer({ id: typed.id, from: { ...none, email: "real@typed.test" }, to: none, by: aryan, now: day(2) }));
    assert.equal(await acceptJoining(db, joinToken(typed.linkId), "thief@typed.test", day(2)), "dead");
  });

  test("two links, one address: the second changes nothing, and the crew sees it", async () => {
    const [a, b] = [await h.run(start("Twin One")), await h.run(start("Twin Two"))];
    for (const x of [a, b]) assert.equal(await claimJoining(db, joinToken(x.linkId), "twin@case.test", day(1)), "claimed");
    const said = await Promise.all([a, b].map((x) => acceptJoining(db, joinToken(x.linkId), "twin@case.test", day(1))));
    assert.deepEqual(said.sort(), ["already", "joined"]);
    assert.equal((await db.select().from(referrer).where(eq(referrer.email, "twin@case.test"))).length, 1);
    const left = (await h.run(loadReferrals(day(1)))).referrers.find((r) => r.name.startsWith("Twin") && !r.email);
    assert.match(left?.link?.clash ?? "", /^Twin/);
  });

  test("someone who turns out to be a client doesn't earn on their own work", async () => {
    const own = await file("Selfown", 0);
    const other = await file("Friendly", 0);
    const { id, linkId } = await h.run(start("Self Own", { picks: [{ kind: "project", id: own, pct: 20 }, { kind: "project", id: other, pct: 20 }] }));
    assert.equal(await claimJoining(db, joinToken(linkId), "selfown@client.test", day(1)), "claimed");
    assert.equal(await acceptJoining(db, joinToken(linkId), "selfown@client.test", day(1)), "joined");
    const r = await one(id);
    assert.deepEqual([r.projects.map((p) => p.id), r.clientId], [[other], await clientOf(own)]);
    assert.match(await outcome(link(id, [{ kind: "project", id: own }], 2)), /nobody refers themselves/);
  });

  test("the emailed link is the same one, goes 10 s later, and Undo or joining first stops it", async () => {
    const { id, linkId } = await h.run(start("Mail Link", {}, 30));
    const mail = (s: number) => emailJoining({ referrerId: id, to: "mail@link.test", by: aryan, now: day(30, s) });
    const got = () => h.sent.filter((m) => m.to[0] === "mail@link.test");
    const { key } = await h.run(mail(0));
    await h.run(stopJoiningEmail(key));
    await h.run(drain(handlers, { now: () => day(30, 20) }));
    assert.equal(got().length, 0);
    await h.run(mail(30));
    await h.run(drain(handlers, { now: () => day(30, 41) }));
    assert.ok(got()[0]?.text.includes(`/refer/${joinToken(linkId)}`));
    await h.run(mail(60));
    await claimJoining(db, joinToken(linkId), "mail@link.test", day(30, 61));
    await acceptJoining(db, joinToken(linkId), "mail@link.test", day(30, 62));
    await h.run(drain(handlers, { now: () => day(30, 80) }));
    assert.equal(got().length, 1);
  });

  test("a referrer the crew added before any of this keeps 20%, with everything counted", async () => {
    const { id } = await h.run(addReferrer({ details: { ...noReferrer, name: "Before This", email: "before@this.test" }, by: aryan, now: day(0) }));
    const a = await file("Beforethis", 1, undefined, id);
    await paid(a, 1000, 5);
    assert.equal(await rupees(id), 200);
  });
});
