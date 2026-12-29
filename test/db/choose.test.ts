// A returning client on a real Postgres: a request from an address we know is emailed a choice (lib/jobs/choose.ts),
// added to one of their projects or named from the link (lib/requests/choose.ts), and refused when the crew already has
// it. Also where a new project's icon comes from at filing. Run: `pnpm test:db`.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import sharp from "sharp";
import { setAutomation } from "@/lib/automations";
import type { Database, Db } from "@/lib/db/db";
import { activity, message, outbox, project, request } from "@/lib/db/schema";
import { makeIcon, setIcon } from "@/lib/icons/store";
import { loadInbox } from "@/lib/inbox/load";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { editProject, type Editor } from "@/lib/projects/edit";
import { addRequestTo, nameRequest, readChoice } from "@/lib/requests/choose";
import { chooseToken } from "@/lib/requests/link";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

process.env.BETTER_AUTH_SECRET = "a secret for the test";
process.env.BETTER_AUTH_URL = "https://blank.test";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const T0 = new Date("2026-12-30T08:30:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe("a returning client chooses where a request goes", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let visits = 0;

  const ask = (name: string, email: string, company: string, details: string, when = T0) =>
    h.run(saveRequest(`visit-choose-${String(++visits).padStart(4, "0")}`, { name, email, company, details }, { origin: "", country: "IN", lines: {} }, { at: when }));
  const send = (now: Date) => h.run(drain({ choose: handlers.choose }, { now: () => now }));
  const jobs = async (kind: string) => (await db.select().from(outbox).where(eq(outbox.kind, kind))).map((j) => j.key);
  const projectOf = async (id: string) => (await db.select().from(project).where(eq(project.id, id)))[0];
  const failure = <A, E extends { _tag: string; reason?: string }>(e: Effect.Effect<A, E, Db | Mailer>) =>
    h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x.reason ?? x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update((await import("@/lib/db/schema")).crew).set({ email: "aryan@blank.test" }).where(eq((await import("@/lib/db/schema")).crew.id, "aryan"));
  });
  after(async () => {
    await h?.stop();
  });

  test("with the switch off nobody is asked; with it on only a client we know is", async () => {
    const first = await ask("Priya Shetty", "priya@lumen.in", "Lumen Clinics", "A booking site for three clinics", at(-86_400));
    await ask("Priya Shetty", "Priya@Lumen.in", "Lumen Clinics", "A patient app", at(-3_600));
    assert.deepEqual(await jobs("choose"), [], "off until an admin turns it on");
    await h.run(setAutomation({ id: "returning", on: true, by: aryan, now: at(-60) }));
    const r = await ask("Priya Shetty", "priya@lumen.in", "Lumen Clinics", "Can we add Hindi to the booking flow? Most patients ask for it.");
    await ask("Ravi Menon", "ravi@tidal.in", "Tidal", "A new site");
    assert.deepEqual(await jobs("choose"), [`choose:${r.id}`]);
    assert.notEqual(r.projectId, first.projectId);
  });

  test("the email offers their open projects with icons and a link each, and the crew sees it was asked", async () => {
    const [r] = await db.select().from(request).where(eq(request.details, "Can we add Hindi to the booking flow? Most patients ask for it."));
    assert.ok(r);
    assert.equal((await send(at(5))).done, 1);
    const mail = h.sent.at(-1);
    assert.equal(mail?.from, "Requests at Blank <requests@blankinterfaces.com>");
    assert.deepEqual(mail?.to, ["priya@lumen.in"]);
    assert.equal(mail?.reply_to, "aryan@blank.test");
    assert.equal(mail?.subject, "Which project is your request for?");
    assert.match(mail?.text ?? "", /Which project is this for\?/i);
    assert.match(mail?.text ?? "", /A booking site for three clinics/);
    assert.match(mail?.text ?? "", /https:\/\/blank\.test\/request\/[^?\s]+\?pick=new/);
    const lines = await db.select().from(activity).where(eq(activity.projectId, r.projectId));
    assert.ok(lines.some((l) => l.text === "We asked Priya which project it's for"));
  });

  test("adding it to a project makes it a message there, in the Inbox, and the new project goes", async () => {
    const [r] = await db.select().from(request).where(eq(request.details, "Can we add Hindi to the booking flow? Most patients ask for it."));
    assert.ok(r);
    const token = chooseToken(r.id, r.email, at(5));
    const choice = await readChoice(db, token, at(60));
    assert.equal(choice.kind, "pick");
    const target = choice.kind === "pick" ? choice.offers.find((o) => o.fact === "A booking site for three clinics") : undefined;
    assert.ok(target);
    assert.equal(choice.kind === "pick" && choice.offers.length, 2, "both earlier projects, not the new one");

    const done = await h.run(addRequestTo({ token, projectId: target.id, now: at(60) }));
    assert.equal(done.kind, "done");
    assert.equal(await projectOf(r.projectId), undefined, "the project it made is gone");
    assert.equal((await db.select().from(request).where(eq(request.id, r.id))).length, 0);
    const [m] = await db.select().from(message).where(eq(message.projectId, target.id));
    assert.deepEqual([m?.kind, m?.clientName, m?.body], ["request", "Priya Shetty", r.details]);
    assert.equal((await projectOf(target.id))?.ball, "us");
    const inbox = await h.run(loadInbox(at(120)));
    assert.ok(inbox.items.some((i) => i.stored?.projectId === target.id), "the project it went to is in the Inbox");
    assert.equal((await readChoice(db, token, at(120))).kind, "spent");
    assert.equal(await failure(addRequestTo({ token, projectId: target.id, now: at(130) })), "You've already answered this one.");
  });

  test("naming it keeps it a project of its own, once", async () => {
    const r = await ask("Priya Shetty", "priya@lumen.in", "Lumen Clinics", "Signage for the new clinic", at(200));
    const token = chooseToken(r.id, "priya@lumen.in", at(205));
    assert.equal(await failure(nameRequest({ token, name: "   ", now: at(210) })), "A name is 1 to 80 characters.");
    await h.run(nameRequest({ token, name: "  Clinic   signage ", now: at(210) }));
    assert.equal((await projectOf(r.projectId))?.name, "Clinic signage");
    assert.ok((await db.select().from(activity).where(eq(activity.projectId, r.projectId))).some((l) => l.text === "Priya named it Clinic signage"));
    assert.equal(await failure(nameRequest({ token, name: "Again", now: at(220) })), "You've already answered this one.");
  });

  test("once the crew has it, it stays where it is; a bad link, another client's project and an old link are refused", async () => {
    const r = await ask("Priya Shetty", "priya@lumen.in", "Lumen Clinics", "Photos for the doctor pages", at(300));
    const token = chooseToken(r.id, "priya@lumen.in", at(305));
    const choice = await readChoice(db, token, at(306));
    const target = choice.kind === "pick" ? choice.offers[0] : undefined;
    assert.ok(target);
    const other = await ask("Ravi Menon", "ravi@tidal.in", "Tidal", "An app", at(300));
    assert.equal(await failure(addRequestTo({ token, projectId: other.projectId, now: at(310) })), "That isn't one of your projects.");
    assert.equal(await failure(addRequestTo({ token: `${token}x`, projectId: target.id, now: at(310) })), "This link has run out. Reply to our email and we'll sort it.");
    assert.equal(await failure(addRequestTo({ token, projectId: target.id, now: at(305 + 8 * 86_400) })), "This link has run out. Reply to our email and we'll sort it.");

    await h.run(editProject({ projectId: r.projectId, rev: 0, change: { kind: "owner", ownerId: "aryan" }, by: aryan, now: at(320) }));
    assert.equal(await failure(addRequestTo({ token, projectId: target.id, now: at(330) })), "We've already picked this one up, so it stays where it is.");
    assert.ok(await projectOf(r.projectId), "still there");
    const after = await readChoice(db, token, at(330));
    assert.equal(after.kind === "pick" && after.offers.length, 0, "naming it is all that is left");
  });

  test("a new project starts with its client's newest icon, else its domain's is fetched; Gmail's never", async () => {
    process.env.BLANK_ICON_FETCH = "on";
    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: "#0f766e" } }).png().toBuffer();
    const made = await makeIcon(png);
    const [lumen] = await db.select().from(project).where(eq(project.name, "Clinic signage"));
    assert.ok(lumen);
    await setIcon(db, lumen.id, made, "lumen.in");
    const again = await ask("Priya Shetty", "priya@lumen.in", "Lumen Clinics", "A newsletter", at(400));
    assert.deepEqual([(await projectOf(again.projectId))?.icon, (await projectOf(again.projectId))?.iconSource], [made.hash, "lumen.in"]);
    assert.ok(!(await jobs("icon")).includes(`icon:${again.projectId}`));
    const fresh = await ask("Asha Rao", "asha@kiln.studio", "Kiln", "A shop", at(400));
    const free = await ask("Dev", "dev@gmail.com", "", "A portfolio", at(400));
    assert.ok((await jobs("icon")).includes(`icon:${fresh.projectId}`));
    assert.ok(!(await jobs("icon")).includes(`icon:${free.projectId}`));
  });
});
