// Everything that happens to a social post, each as one transaction with an audit row. We post by hand, so "posted" only
// ever means someone says it is up and gives its address. Approving is an admin's (the action asks) and locks the words, the
// link and the channel; changing them takes it back to a draft, which needs approving again.
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import { audit, socialPost } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { istDate } from "@/lib/platform/format";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { MAX_LINK, MAX_WORDS, missing, postAddress, type Channel, type SocialState } from "./channels";

export type Post = typeof socialPost.$inferSelect;
export type Content = { channel: Channel; body: string; link: string; goesOn: string | null };

const locked = async (tx: Tx, id: number) => (await tx.select().from(socialPost).where(eq(socialPost.id, id)).for("update"))[0];
const stale = { kind: "stale", by: null, secondsAgo: null } as const;
/** a real day, `YYYY-MM-DD` */
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/** Start one, or go back to the one `by` started and left empty. */
export const newPost = Effect.fn("newPost")(function* (input: { by: Editor; now?: Date }) {
  const { by } = input;
  return yield* transact(async (tx): Promise<Outcome<{ id: number }>> => {
    const [empty] = await tx
      .select({ id: socialPost.id })
      .from(socialPost)
      .where(and(eq(socialPost.createdBy, by.id), eq(socialPost.state, "drafted"), eq(socialPost.body, ""), eq(socialPost.link, "")))
      .limit(1);
    if (empty) return { kind: "done", id: empty.id };
    const [p] = await tx.insert(socialPost).values({ channel: "linkedin", createdBy: by.id, createdAt: input.now }).returning({ id: socialPost.id });
    if (!p) throw new Error("the post insert returned nothing");
    await tx.insert(audit).values({ crewId: by.id, action: "new post", before: {}, after: { postId: p.id }, at: input.now });
    return { kind: "done", id: p.id };
  });
});

/** Save it, if it is still the one that was being edited (`rev`). Once approved, only its day can change; once posted, nothing. */
export const savePost = Effect.fn("savePost")(function* (input: { id: number; rev: number; content: Content }) {
  const { id, rev, content } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    if (content.body.length > MAX_WORDS || content.link.length > MAX_LINK) return refused("too long");
    if (content.goesOn !== null && !isDay(content.goesOn)) return refused(`${content.goesOn} isn't a day`);
    const p = await locked(tx, id);
    if (!p) return refused(`no post ${id}`);
    if (p.rev !== rev || p.state === "posted") return stale;
    if (p.state === "approved" && (p.body !== content.body || p.link !== content.link || p.channel !== content.channel)) return stale;
    await tx.update(socialPost).set({ channel: content.channel, body: content.body, link: content.link, goesOn: content.goesOn, rev: rev + 1 }).where(eq(socialPost.id, id));
    return { kind: "done", rev: rev + 1 };
  });
});

export type Move = { to: "approved" } | { to: "drafted" } | { to: "posted"; address: string; on: string };
const said: Record<SocialState, string> = { drafted: "back to draft", approved: "approve post", posted: "mark posted" };

/**
 * Move it to another column. Drafted goes to Approved, Approved to Posted or back, and Posted back to Approved when it was
 * marked by mistake. The caller has checked that whoever approves a draft is an admin.
 */
export const movePost = Effect.fn("movePost")(function* (input: { id: number; rev: number; move: Move; admin: boolean; by: Editor; now?: Date }) {
  const { id, rev, move, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const p = await locked(tx, id);
    if (!p) return refused(`no post ${id}`);
    if (p.rev !== rev) return stale;
    const set = (): Partial<Post> | string => {
      switch (move.to) {
        case "approved": {
          if (p.state === "posted") return { state: "approved", postedUrl: null };
          if (p.state === "approved") return "it is approved";
          if (!input.admin) return `${by.id} isn't an admin`;
          return missing(p) ?? { state: "approved", approvedBy: by.id };
        }
        case "drafted":
          return p.state === "approved" ? { state: "drafted", approvedBy: null } : `it is ${p.state}`;
        case "posted": {
          const postedUrl = postAddress(p.channel, move.address);
          if (p.state !== "approved") return `it is ${p.state}`;
          if (!postedUrl) return "that isn't its address";
          if (!isDay(move.on) || move.on > istDate(now)) return "it can't have gone up later than today";
          return { state: "posted", postedUrl, goesOn: move.on };
        }
      }
    };
    const next = set();
    if (typeof next === "string") return refused(next);
    await tx.update(socialPost).set({ ...next, rev: rev + 1 }).where(eq(socialPost.id, id));
    const { state, postedUrl, goesOn } = p;
    await tx.insert(audit).values({ crewId: by.id, action: p.state === "posted" ? "not posted" : said[move.to], before: { postId: id, state, postedUrl, goesOn }, after: { postId: id, ...next, rev: rev + 1 }, at: now });
    return { kind: "done", rev: rev + 1 };
  });
});

/** Throw away a draft. */
export const deletePost = Effect.fn("deletePost")(function* (input: { id: number; by: Editor; now?: Date }) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await locked(tx, input.id);
    if (!p) return { kind: "done" };
    if (p.state !== "drafted") return refused(`it is ${p.state}`);
    await tx.delete(socialPost).where(eq(socialPost.id, p.id));
    await tx.insert(audit).values({ crewId: input.by.id, action: "delete post", before: { postId: p.id, channel: p.channel, body: p.body, link: p.link }, after: {}, at: input.now });
    return { kind: "done" };
  });
});
