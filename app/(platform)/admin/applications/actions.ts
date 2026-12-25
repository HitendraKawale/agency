"use server";

// What the crew does to applications (lib/applications/write.ts). Anyone in the crew writes notes; moving one, giving it to
// someone and replying take "clients"; deleting is an admin's.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { steps } from "@/lib/applications/application";
import { changeApplication, deleteApplication, noteApplication, replyToApplicant, retryApplicantReply, undoApplicantReply } from "@/lib/applications/write";
import { allowed, requireCrew } from "@/lib/auth/server";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};

const Edit = Schema.Struct({
  id: Schema.Number,
  rev: Schema.Number,
  change: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("step"), step: Schema.Literals(steps) }),
    Schema.Struct({ kind: Schema.Literal("owner"), ownerId: Schema.NullOr(Schema.String) }),
  ]),
});
export async function changeApplicationAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(changeApplication({ ...decoded.value, by }).pipe(Effect.map(({ rev }) => ({ rev }))))));
}

const Note = Schema.Struct({ id: Schema.Number, body: Schema.String });
export async function noteApplicationAction(input: unknown): Promise<Saved> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Note)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(noteApplication({ ...decoded.value, by }).pipe(Effect.as({})))));
}

const NOT_SENT = "Didn't send. Try again.";
const Reply = Schema.Struct({ id: Schema.Number, body: Schema.String, after: Schema.NullOr(Schema.Number) });
export async function replyApplicationAction(input: unknown): Promise<Saved<{ replyId: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Reply)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  const reply = replyToApplicant({ ...decoded.value, by }).pipe(Effect.map(({ replyId }) => ({ replyId })));
  return fresh(await run(saved(reply, { did: "replied", refused: NOT_SENT })));
}

const One = Schema.Struct({ replyId: Schema.Number });
export async function undoReplyAction(input: unknown): Promise<Saved<{ body: string }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoApplicantReply({ ...decoded.value, by }).pipe(Effect.map(({ body }) => ({ body }))), { refused: "Too late to undo. The email has gone." })));
}

export async function retryReplyAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(retryApplicantReply({ ...decoded.value, by }).pipe(Effect.as({})), { refused: NOT_SENT })));
}

const Gone = Schema.Struct({ id: Schema.Number });
export async function deleteApplicationAction(input: unknown): Promise<Saved> {
  const by = await allowed("people");
  if (!by) return notSaved("Only an admin can delete one.");
  const decoded = Schema.decodeUnknownExit(Gone)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't delete it. Try again.");
  return fresh(await run(saved(deleteApplication({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Didn't delete it. Try again." })));
}
