// Social posts for /admin/social, with who wrote and approved each, and one post's history out of the audit.
import { asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { audit, crew, socialPost } from "@/lib/db/schema";
import type { Channel, SocialState } from "./channels";

type Who = { name: string; initials: string };
export type PostRecord = { id: number; channel: Channel; body: string; link: string; state: SocialState; goesOn: string | null; postedUrl: string | null; rev: number; by: Who; approvedBy: Who | null };
export type PostEvent = { initials: string; text: string; atIso: string };

/** Posted ones the board shows, newest first. */
const POSTED = 50;
const writer = alias(crew, "writer");
const approver = alias(crew, "approver");

const read = (db: Database) =>
  db
    .select({ p: socialPost, by: { name: writer.name, initials: writer.initials }, approvedBy: { name: approver.name, initials: approver.initials } })
    .from(socialPost)
    .innerJoin(writer, eq(writer.id, socialPost.createdBy))
    .leftJoin(approver, eq(approver.id, socialPost.approvedBy))
    .$dynamic();
const record = ({ p, by, approvedBy }: Awaited<ReturnType<typeof read>>[number]): PostRecord => ({ id: p.id, channel: p.channel, body: p.body, link: p.link, state: p.state, goesOn: p.goesOn, postedUrl: p.postedUrl, rev: p.rev, by, approvedBy });

export const loadPosts = Effect.fn("loadPosts")(function* () {
  const { use } = yield* Db;
  return yield* use(async (db: Database) => {
    const [open, posted] = await Promise.all([
      read(db).where(sql`${socialPost.state} <> 'posted'`).orderBy(sql`${socialPost.goesOn} asc nulls last`, asc(socialPost.id)),
      read(db).where(eq(socialPost.state, "posted")).orderBy(desc(socialPost.goesOn), desc(socialPost.id)).limit(POSTED),
    ]);
    return [...open, ...posted].map(record);
  });
});

const did: Partial<Record<string, string>> = { "new post": "started it", "approve post": "approved it", "back to draft": "took it back to a draft", "mark posted": "posted it", "not posted": "said it isn't posted after all" };

export const loadPost = Effect.fn("loadPost")(function* (id: number) {
  const { use } = yield* Db;
  return yield* use(async (db: Database): Promise<{ post: PostRecord; history: PostEvent[] } | null> => {
    const [row] = await read(db).where(eq(socialPost.id, id));
    if (!row) return null;
    const events = await db
      .select({ action: audit.action, at: audit.at, name: crew.name, initials: crew.initials })
      .from(audit)
      .innerJoin(crew, eq(crew.id, audit.crewId))
      .where(sql`${audit.after}->>'postId' = ${String(id)}`)
      .orderBy(desc(audit.id));
    return { post: record(row), history: events.flatMap((e) => (did[e.action] ? [{ initials: e.initials, text: `${e.name} ${did[e.action]}`, atIso: e.at.toISOString() }] : [])) };
  });
});
