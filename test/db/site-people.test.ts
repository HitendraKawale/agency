// The one crew list: how the migration joins /people to the crew rows already there, who may change what the page says,
// and what the page and a project then read. On a real Postgres.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { eq, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import sharp from "sharp";
import { acceptClaim, claimInvite, createInvite } from "@/lib/crew/invites";
import { removePerson } from "@/lib/crew/people";
import { makePortrait } from "@/lib/crew/portrait";
import { readPeople, readSitePage, saveSitePage } from "@/lib/crew/profile";
import type { SitePage, SiteWords } from "@/lib/crew/site-page";
import type { Database } from "@/lib/db/db";
import { createLocalDatabase, dropLocalDatabase, localUrl, startLocal } from "@/lib/db/local";
import { migrateDatabase, MIGRATIONS } from "@/lib/db/migrate";
import { audit, crew, portrait } from "@/lib/db/schema";
import { startHarness } from "./harness";

const by = (id: string, name = id, initials = "XX") => ({ id, name, initials });

describe("the migration, on a crew like production's", () => {
  const name = `test_${process.pid}_site`;
  const folder = mkdtempSync(join(tmpdir(), "blank-migrations-"));
  const pool = new Pool({ connectionString: localUrl(name), max: 1 });
  const rows = async () => (await pool.query<Record<string, unknown>>("select * from crew order by id")).rows;
  type Journal = { entries: { idx: number }[] };

  before(async () => {
    startLocal();
    createLocalDatabase(name);
    cpSync(MIGRATIONS, folder, { recursive: true });
    const at = join(folder, "meta/_journal.json");
    const journal = JSON.parse(readFileSync(at, "utf8")) as Journal;
    writeFileSync(at, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx < 22) }));
    await migrateDatabase(localUrl(name), folder);
    await pool.query(`update crew set name = 'A Card Name', email = 'a@blank.test', pass = 'car' where id = 'aryan'`);
    await pool.query(`update crew set email = 'h@blank.test' where id = 'hitendra'`);
    await pool.query(`update crew set removed_at = now(), email = null where id = 'mayank'`);
    await pool.query(`insert into crew (id, name, initials, email, role, title) values ('janvi', 'Janvi', 'J', 'j@blank.test', 'admin', 'Research'), ('mayank-2', 'Mayank Again', 'MA', 'm@blank.test', 'member', null), ('asha', 'Asha Rao', 'AR', 'n@blank.test', 'member', null)`);
  });
  after(async () => {
    await pool.end();
    dropLocalDatabase(name);
    rmSync(folder, { recursive: true });
  });

  test("adds to the rows already there and changes nothing in them", async () => {
    const was = await rows();
    await migrateDatabase(localUrl(name));
    const now = await rows();
    for (const row of was) {
      const same = now.find((r) => r.id === row.id);
      for (const [column, value] of Object.entries(row)) assert.deepEqual(same?.[column], value, `${String(row.id)}.${column}`);
    }
    assert.deepEqual(now.map((r) => r.id).filter((id) => !was.some((w) => w.id === id)), ["siddhi"]);
  });

  test("lists the five on the account each of them uses", async () => {
    const people = await readPeople(drizzle(pool, { casing: "snake_case" }) as unknown as Database);
    assert.deepEqual(people.map((p) => [p.id, p.name, p.role]), [
      ["aryan", "Aryan Kathawale", "Co-founder, Design and Engineering"],
      ["hitendra", "Hitendra Kawale", "Co-founder, ML and AI"],
      ["janvi", "Janvi (Jèh)", "Researcher"],
      ["mayank-2", "Mayank Kudu", "Frontend Engineer"],
      ["siddhi", "Siddhi Donode", "Chief Marketing Officer"],
    ]);
    for (const p of people) {
      const { rows: [kept] } = await pool.query<{ webp: Buffer }>("select webp from portrait where hash = $1", [p.picture.src?.slice(11, 75)]);
      assert.deepEqual(kept?.webp, readFileSync(`public/people/crew/${p.id.replace("-2", "")}.webp`), p.name);
    }
  });
});

describe("changing what the People page says", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  const page = async (id: string): Promise<SitePage> => (await readSitePage(db, id)) ?? assert.fail(`no ${id}`);
  const save = async (who: string, id: string, change: Partial<SiteWords>, more: Partial<Parameters<typeof saveSitePage>[1]> = {}) => {
    const was = await page(id);
    return saveSitePage(db, { by: by(who), id, words: { name: was.name, role: was.role, group: was.group, links: was.links, ...change }, was, ...more });
  };
  const listed = async () => (await readPeople(db)).map((p) => p.id);

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.insert(crew).values({ id: "asha", name: "Asha Rao", initials: "AR", title: "Engineer" });
  });
  after(async () => {
    await h?.stop();
  });

  test("everyone changes their own, and the card keeps its own name", async () => {
    assert.equal(await save("mayank", "mayank", { name: "Mayank K", links: { GitHub: "https://github.com/someone" } }), "ok");
    const mine = (await readPeople(db)).find((p) => p.id === "mayank");
    assert.deepEqual([mine?.name, mine?.links], ["Mayank K", [{ label: "GitHub", href: "https://github.com/someone" }]]);
    const [row] = await db.select().from(crew).where(eq(crew.id, "mayank"));
    assert.equal(row?.name, "Mayank");
    const [line] = await db.select().from(audit).where(eq(audit.action, "people page"));
    assert.deepEqual([line?.crewId, line?.after.crewId, line?.before?.name], ["mayank", "mayank", "Mayank Kudu"]);
  });

  test("only an admin changes someone else's, or who is shown", async () => {
    assert.notEqual(await save("mayank", "siddhi", { role: "Intern" }), "ok");
    assert.notEqual(await save("mayank", "mayank", {}, { listed: false }), "ok");
    assert.notEqual(await save("asha", "asha", { group: "Research" }, { listed: true }), "ok");
    assert.equal((await page("siddhi")).role, "Chief Marketing Officer");
    assert.ok(!(await listed()).includes("asha"));
    assert.equal(await save("aryan", "siddhi", { role: "CMO" }), "ok");
    assert.equal((await page("siddhi")).role, "CMO");
  });

  test("someone new starts from their card, and is shown once they have a place on the page", async () => {
    assert.deepEqual(await page("asha"), { name: "Asha Rao", role: "Engineer", group: null, links: {}, portrait: null, listed: false });
    assert.deepEqual(await save("aryan", "asha", {}, { listed: true }), { refused: "Pick where they're listed first." });
    assert.equal(await save("aryan", "asha", { group: "Research" }, { listed: true }), "ok");
    assert.ok((await listed()).includes("asha"));
    assert.equal((await readPeople(db)).find((p) => p.id === "asha")?.picture.src, undefined);
  });

  test("someone listed without an account joins as themselves, and someone else with their first name doesn't", async () => {
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    for (const [name, email] of [["Siddhi Rao", "rao@new.test"], ["siddhi donode", "siddhi@new.test"]] as const) {
      const { token } = await createInvite(db, "aryan", "");
      assert.equal(await claimInvite(db, token, { name, email }), "claimed");
      await acceptClaim(db, email);
    }
    const joined = await db.select({ id: crew.id, email: crew.email, role: crew.siteRole, listed: crew.listedAt }).from(crew).where(like(crew.id, "siddhi%")).orderBy(crew.id);
    assert.deepEqual(joined.map((j) => [j.id, j.email, j.role, j.listed !== null]), [["siddhi", "siddhi@new.test", "CMO", true], ["siddhi-2", "rao@new.test", null, false]]);
  });

  test("a save made over someone else's is refused", async () => {
    const was = await page("hitendra");
    assert.equal(await save("aryan", "hitendra", { role: "Co-founder" }), "ok");
    const late = await saveSitePage(db, { by: by("hitendra"), id: "hitendra", words: { ...was, name: "H" }, was });
    assert.deepEqual(late, { refused: "Someone changed this first. It's up to date now." });
    assert.deepEqual([(await page("hitendra")).name, (await page("hitendra")).role], ["Hitendra Kawale", "Co-founder"]);
  });

  test("a new picture is cropped to the page, in black and white, and the old one is kept", async () => {
    const before = (await db.select().from(crew).where(eq(crew.id, "aryan")))[0];
    const photo = await sharp({ create: { width: 1000, height: 700, channels: 3, background: "#c33" } }).jpeg().toBuffer();
    const picture = await makePortrait(photo);
    const { width, height, format } = await sharp(picture.webp).metadata();
    assert.deepEqual([width, height, format], [596, 684, "webp"]);
    const { channels } = await sharp(picture.webp).stats();
    assert.ok(Math.abs((channels[0]?.mean ?? 0) - (channels[2]?.mean ?? 99)) < 1);
    assert.equal(await save("aryan", "aryan", {}, { picture }), "ok");
    const [now] = await db.select().from(crew).where(eq(crew.id, "aryan"));
    assert.deepEqual([now?.portrait, now?.face], [picture.hash, null]);
    assert.equal((await db.select({ hash: portrait.hash }).from(portrait).where(eq(portrait.hash, before?.portrait ?? ""))).length, 1);
    await assert.rejects(makePortrait(Buffer.from("not a photo")), /isn't a photo/);
  });

  test("leaving the crew takes them off the page, and keeps what it said", async () => {
    assert.ok((await listed()).includes("mayank"));
    assert.equal(await removePerson(db, { by: by("aryan"), id: "mayank" }), "ok");
    assert.ok(!(await listed()).includes("mayank"));
    assert.equal(await readSitePage(db, "mayank"), null);
    const [row] = await db.select().from(crew).where(eq(crew.id, "mayank"));
    assert.deepEqual([row?.siteName, row?.portrait !== null], ["Mayank K", true]);
  });
});
