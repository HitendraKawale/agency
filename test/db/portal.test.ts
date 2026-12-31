// Client sign-in and /c on a real Postgres: a client's contact signs in only while one of their projects is
// shared, and sees only the shared ones, so a request someone else files under their address stays out of their
// view. Better Auth runs as the server builds it (lib/auth/auth.ts), with the email captured instead of sent.
// Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { count, eq } from "drizzle-orm";
import { Effect } from "effect";
import { makeAuth, whoIs, type Auth } from "@/lib/auth/auth";
import type { Database } from "@/lib/db/db";
import { loadPortalProject, sharedWith } from "@/lib/db/portal";
import { authUser, client, crew, project } from "@/lib/db/schema";
import type { ProjectChange } from "@/lib/projects/change";
import { editProject, type Editor } from "@/lib/projects/edit";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const BASE = "http://localhost:3000";
const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const meera = "meera@saanvi.in";

describe("client sign-in and /c", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let auth: Auth;
  const links: { email: string; url: string }[] = [];
  let saanvi: string;
  let other: string;

  const ask = (email: string) => auth.api.signInMagicLink({ body: { email, callbackURL: "/c" }, headers: new Headers() });
  const open = (url: string) => auth.handler(new Request(url));
  const change = async (projectId: string, c: ProjectChange) => {
    const [p] = await db.select({ rev: project.rev }).from(project).where(eq(project.id, projectId));
    return h.run(editProject({ projectId, rev: p?.rev ?? 0, change: c, by: aryan }));
  };
  const asMeera = (id: string) => h.run(loadPortalProject(id, { kind: "client", email: "Meera@Saanvi.in" }));
  const request = (visit: string, email: string, company: string, details: string) =>
    h.run(saveRequest(visit, { name: "Meera Iyer", email, company, details }, { origin: "", country: "IN", lines: {} }));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendCode: async () => {}, baseURL: BASE, log: () => {}, sendLink: async (email, url) => void links.push({ email, url }) });
    saanvi = (await request("visit-portal-0001", meera, "Saanvi Textiles", "A B2B portal for our wholesale buyers")).projectId;
    other = (await request("visit-portal-0002", "someone@else.test", "Elsewhere", "A shop")).projectId;
  });
  after(async () => {
    await h?.stop();
  });

  test("before anything is shared, a client's address gets no link", async () => {
    await ask(meera);
    assert.equal(links.length, 0);
    assert.equal(await whoIs(db, meera), null);
  });

  test("sharing a project lets its client sign in, under their contact name", async () => {
    await change(saanvi, { kind: "share" });
    await ask(meera);
    assert.equal(links.at(-1)?.email, meera);
    const res = await open(links.at(-1)?.url ?? "");
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.equal(session?.user.name, "Meera Iyer");
    assert.deepEqual(await whoIs(db, meera), { kind: "client", name: "Meera Iyer", projectIds: [saanvi], referrerId: null });
  });

  test("a client sees their shared project, and not someone else's, shared or not", async () => {
    const mine = await asMeera(saanvi);
    assert.equal(mine?.id, saanvi);
    assert.deepEqual(
      mine?.requests.map((r) => r.details),
      ["A B2B portal for our wholesale buyers"],
    );
    assert.equal(await asMeera(other), null);
    await change(other, { kind: "share" });
    assert.equal(await asMeera(other), null, "shared with its own client, not with Meera");
    assert.equal(await asMeera("no-such-project"), null);
  });

  test("a request someone files under the client's address stays out of their view", async () => {
    const planted = (await request("visit-portal-0003", "MEERA@saanvi.in", "Saanvi Textiles", "Send the invoices to my account instead")).projectId;
    const [p] = await db.select({ clientId: project.clientId }).from(project).where(eq(project.id, planted));
    const [s] = await db.select({ clientId: project.clientId }).from(project).where(eq(project.id, saanvi));
    assert.equal(p?.clientId, s?.clientId, "it is filed under the same client");
    assert.equal(await asMeera(planted), null);
    assert.deepEqual(
      (await sharedWith(db, meera)).map((x) => x.projectId),
      [saanvi],
    );
    // the crew still sees it, as the client would if it were shared
    assert.equal((await h.run(loadPortalProject(planted, { kind: "crew" })))?.id, planted);
  });

  test("unsharing the last shared project locks the client out, link or no link", async () => {
    await ask(meera);
    const pending = links.at(-1)?.url ?? "";
    await change(saanvi, { kind: "unshare" });
    assert.equal(await whoIs(db, meera), null);
    assert.equal(await asMeera(saanvi), null);
    // a fresh address: the link was sent while shared, but no account is made once it isn't
    await db.delete(authUser).where(eq(authUser.email, meera));
    const res = await open(pending);
    assert.equal(res.headers.getSetCookie().length, 0);
    const [users] = await db.select({ n: count() }).from(authUser).where(eq(authUser.email, meera));
    assert.equal(users?.n, 0);
  });

  test("a project whose client has no email can't be shared", async () => {
    const id = (await request("visit-portal-0004", "phone@only.test", "By phone", "Called us instead")).projectId;
    const [s] = await db.select({ clientId: project.clientId }).from(project).where(eq(project.id, id));
    await db.update(client).set({ contactEmail: null }).where(eq(client.id, s?.clientId ?? ""));
    const outcome = await h.run(
      editProject({ projectId: id, rev: 0, change: { kind: "share" }, by: aryan }).pipe(
        Effect.as("ok"),
        Effect.catchTag("EditRefused", (e) => Effect.succeed(e.reason)),
      ),
    );
    assert.match(String(outcome), /no contact email/);
  });

  test("the crew still signs in as crew", async () => {
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    assert.equal((await whoIs(db, "aryan@blank.test"))?.kind, "crew");
  });
});
