// What /people says about the crew, kept on their own `crew` row, so Settings, projects and the site read one list. Everyone
// edits their own; an admin edits anyone's, and only an admin decides who is on the page. Removing someone from the crew
// takes them off it and keeps what it said.
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Person } from "@/content/people";
import type { Database } from "@/lib/db/db";
import { audit, crew, portrait } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { isAdmin } from "./access";
import { PORTRAIT } from "./portrait";
import { linkList, portraitPath, sameWords, type SitePage, type SiteWords } from "./site-page";

type Row = Pick<typeof crew.$inferSelect, "name" | "title" | "siteName" | "siteRole" | "siteGroup" | "siteLinks" | "portrait" | "listedAt">;

/** What the form starts from: until they have written something for the page, what their card says. */
export const sitePageOf = (row: Row): SitePage => ({
  name: row.siteName ?? row.name,
  role: row.siteRole ?? row.title ?? "",
  group: row.siteGroup,
  links: row.siteLinks,
  portrait: portraitPath(row.portrait),
  listed: row.listedAt !== null,
});

export type SaveSitePage = {
  by: Pick<Editor, "id">;
  id: string;
  words: SiteWords;
  /** the page as the form was opened on; refused when someone has changed it since */
  was: SiteWords;
  /** left out by anyone who isn't an admin */
  listed?: boolean;
  /** a new picture, when one was picked */
  picture?: { hash: string; webp: Buffer };
  now?: Date;
};

/** Save `id`'s words, picture and place on /people. Answers "ok", or why not in a sentence for the page. */
export function saveSitePage(db: Database, { by, id, words, was, listed, picture, now = new Date() }: SaveSitePage): Promise<"ok" | { refused: string }> {
  return db.transaction(async (tx) => {
    // the same lock an admin's changes to the crew take, so nobody is removed or demoted halfway through
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('crew-people'))`);
    const rows = await tx.select().from(crew).where(isNull(crew.removedAt));
    const me = rows.find((r) => r.id === by.id);
    const them = rows.find((r) => r.id === id);
    if (!me || !them) return { refused: "Someone changed the crew first. It's up to date now." };
    if (me.id !== them.id && !isAdmin(me)) return { refused: "Only an admin can change someone else's." };
    const before = sitePageOf(them);
    const show = listed ?? before.listed;
    if (show !== before.listed && !isAdmin(me)) return { refused: "Only an admin chooses who is on the People page." };
    if (!sameWords(before, was)) return { refused: "Someone changed this first. It's up to date now." };
    if (show && !words.group) return { refused: "Pick where they're listed first." };
    if (sameWords(before, words) && show === before.listed && (!picture || picture.hash === them.portrait)) return "ok";

    if (picture) await tx.insert(portrait).values(picture).onConflictDoNothing({ target: portrait.hash });
    await tx
      .update(crew)
      .set({
        siteName: words.name,
        siteRole: words.role,
        siteGroup: words.group,
        siteLinks: words.links,
        // where the face was is only known for the picture it was measured in
        ...(picture && picture.hash !== them.portrait && { portrait: picture.hash, face: null }),
        ...(show !== before.listed && { listedAt: show ? now : null }),
      })
      .where(eq(crew.id, id));
    const kept = { name: before.name, role: before.role, group: before.group, links: before.links, listed: before.listed, portrait: them.portrait };
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "people page", before: kept, after: { crewId: id, ...words, listed: show, portrait: picture?.hash ?? them.portrait }, at: now });
    return "ok";
  });
}

/** One person's page as it is kept now. */
export async function readSitePage(db: Pick<Database, "select">, id: string): Promise<SitePage | null> {
  const [row] = await db.select().from(crew).where(and(eq(crew.id, id), isNull(crew.removedAt)));
  return row ? sitePageOf(row) : null;
}

/** Everyone on /people, as the page takes them. */
export async function readPeople(db: Pick<Database, "select">): Promise<Person[]> {
  const rows = await db.select().from(crew).where(and(isNotNull(crew.listedAt), isNull(crew.removedAt))).orderBy(asc(crew.siteName), asc(crew.id));
  return rows.flatMap((r) => {
    const { name, role, group, links, portrait: src } = sitePageOf(r);
    return group ? [{ id: r.id, name, role, group, links: linkList(links), picture: { ...PORTRAIT, src: src ?? undefined, alt: name } }] : [];
  });
}
