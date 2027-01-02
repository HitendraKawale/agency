"use server";

// The Inbox's writes (lib/inbox/write.ts). Taking an item is the Pipeline's own edit, since its owner is the
// project's owner. They answer with a result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, requireCrew } from "@/lib/auth/server";
import { addNote, replyToClient, retryReply, setSpam, undoReply } from "@/lib/inbox/write";
import { openRequest } from "@/lib/requests/follow";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};

const Reply = Schema.Struct({ projectId: Schema.String, body: Schema.String, after: Schema.NullOr(Schema.Number) });

export async function replyAction(input: unknown): Promise<Saved<{ messageId: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Reply)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  const reply = replyToClient({ ...decoded.value, by }).pipe(Effect.map(({ messageId }) => ({ messageId })));
  return fresh(await run(saved(reply, { did: "replied", refused: "Didn't send. Try again." })));
}

const One = Schema.Struct({ messageId: Schema.Number });

export async function undoReplyAction(input: unknown): Promise<Saved<{ body: string }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const undo = undoReply({ ...decoded.value, by }).pipe(Effect.map(({ body }) => ({ body })));
  return fresh(await run(saved(undo, { refused: "Too late to undo. The email has gone." })));
}

export async function retryReplyAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  return fresh(await run(saved(retryReply({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Didn't send. Try again." })));
}

const Note = Schema.Struct({ projectId: Schema.String, body: Schema.String });

export async function noteAction(input: unknown): Promise<Saved> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Note)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(addNote({ ...decoded.value, by }).pipe(Effect.as({})))));
}

const Spam = Schema.Struct({ requestId: Schema.Number, spam: Schema.Boolean });

export async function spamAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Spam)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(setSpam({ ...decoded.value, by }).pipe(Effect.as({})))));
}

const Opened = Schema.Struct({ requestId: Schema.Number });

/** They have a request open, so the page of whoever sent it can say who is reading it. Nothing here waits for it or shows it. */
export async function openedAction(input: unknown): Promise<void> {
  const by = await allowed("clients");
  const decoded = Schema.decodeUnknownExit(Opened)(input);
  if (!by || !hasDatabase() || decoded._tag === "Failure") return;
  await run(openRequest({ requestId: decoded.value.requestId, crewId: by.id }).pipe(Effect.catchCause((cause) => Effect.logWarning("inbox: couldn't note who opened it", cause))));
}
