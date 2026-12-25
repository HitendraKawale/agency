"use server";

// The crew's writes to social posts (lib/social/write.ts). Anyone in the crew can write one, copy it and mark it as up;
// approving takes an admin, so nothing goes out in our name unread.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireCrew } from "@/lib/auth/server";
import { isAdmin } from "@/lib/crew/access";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";
import { channels } from "@/lib/social/channels";
import { deletePost, movePost, newPost, savePost } from "@/lib/social/write";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};
const id = Schema.Number.check(Schema.isInt());

export async function newPostAction(): Promise<Saved<{ id: number }>> {
  const by = await requireCrew();
  if (!hasDatabase()) return notSaved();
  return run(saved(newPost({ by }).pipe(Effect.map((p) => ({ id: p.id })))));
}

const Draft = Schema.Struct({ id, rev: id, content: Schema.Struct({ channel: Schema.Literals(channels), body: Schema.String, link: Schema.String, goesOn: Schema.NullOr(Schema.String) }) });

/** Autosave. It doesn't read the page again: the editor already shows what it saved. */
export async function savePostAction(input: unknown): Promise<Saved<{ rev: number }>> {
  await requireCrew();
  const decoded = Schema.decodeUnknownExit(Draft)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return run(saved(savePost(decoded.value).pipe(Effect.map(({ rev }) => ({ rev }))), { then: "This is theirs, and your last edit wasn't kept." }));
}

const Moved = Schema.Struct({
  id,
  rev: id,
  move: Schema.Union([Schema.Struct({ to: Schema.Literal("approved") }), Schema.Struct({ to: Schema.Literal("drafted") }), Schema.Struct({ to: Schema.Literal("posted"), address: Schema.String, on: Schema.String })]),
});

export async function movePostAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Moved)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { move } = decoded.value;
  const refused = move.to === "posted" ? "Check its address and the day it went up." : move.to === "approved" && !isAdmin(by) ? NOT_YOURS : undefined;
  return fresh(await run(saved(movePost({ ...decoded.value, admin: isAdmin(by), by }).pipe(Effect.map(({ rev }) => ({ rev }))), { refused })));
}

const One = Schema.Struct({ id });

export async function deletePostAction(input: unknown): Promise<Saved> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't delete it. Try again.");
  return run(saved(deletePost({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "It has been approved since." }));
}
