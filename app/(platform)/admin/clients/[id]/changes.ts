"use server";

// The crew's writes to a change (lib/changes/write.ts), and F in the Inbox. A price takes `money` to write, and writing to
// clients as well to put in front of one.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, allowedToSend } from "@/lib/auth/server";
import { changeActs } from "@/lib/changes/change";
import { answerFix, resendChange, saveChange, setChangeDone, undoSendChange, withdrawChange } from "@/lib/changes/write";
import { may } from "@/lib/crew/access";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's both show it, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const Save = Schema.Struct({
  projectId: Schema.String,
  of: Schema.NullOr(Schema.Struct({ id: Schema.Number, rev: Schema.Number })),
  messageId: Schema.NullOr(Schema.Number),
  fields: Schema.Struct({ title: Schema.String, body: Schema.String, lineId: Schema.String, pricePaise: Schema.Number.check(Schema.isInt()), days: Schema.Number.check(Schema.isInt()) }),
  send: Schema.Boolean,
});

/** `rev` is the change's after it, which Undo takes back. */
export async function saveChangeAction(input: unknown): Promise<Saved<{ id: number; rev: number; sent: boolean }>> {
  const decoded = Schema.decodeUnknownExit(Save)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { send } = decoded.value;
  const by = await (send ? allowedToSend() : allowed("money"));
  if (!by) return notSaved(NOT_YOURS);
  return fresh(await run(saved(saveChange({ ...decoded.value, by }).pipe(Effect.map(({ id, rev }) => ({ id, rev, sent: send }))), { refused: send ? "Didn't send. The project has to be open and shared with them." : undefined })));
}

const One = Schema.Struct({ id: Schema.Number, rev: Schema.Number });

export async function undoSendChangeAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoSendChange({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
}

const Act = Schema.Struct({ id: Schema.Number, rev: Schema.Number, act: Schema.Literals(changeActs) });

/** `rev` is the change's after it was marked done, for Undo; null for the rest. */
export async function changeAction(input: unknown): Promise<Saved<{ rev: number | null }>> {
  const decoded = Schema.decodeUnknownExit(Act)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { act, ...one } = decoded.value;
  // a draft nobody has seen can be deleted by whoever may write one
  const by = await (act === "withdraw" ? allowed("money") : act === "resend" ? allowedToSend() : allowed("projects"));
  if (!by) return notSaved(NOT_YOURS);
  const mine = { ...one, by };
  if (act === "withdraw") return fresh(await run(saved(withdrawChange({ ...mine, onlyDraft: !may(by, "clients") }).pipe(Effect.as({ rev: null })))));
  if (act === "resend") return fresh(await run(saved(resendChange(mine).pipe(Effect.as({ rev: null })), { refused: "Didn't send. Try again." })));
  return fresh(await run(saved(setChangeDone({ ...mine, done: act === "done" }).pipe(Effect.map(({ rev }) => ({ rev }))))));
}

const Fix = Schema.Struct({ projectId: Schema.String, lineId: Schema.String, after: Schema.NullOr(Schema.Number) });

export async function fixAction(input: unknown): Promise<Saved<{ messageId: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Fix)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  return fresh(await run(saved(answerFix({ ...decoded.value, by }).pipe(Effect.map(({ messageId }) => ({ messageId }))), { did: "replied", refused: "Didn't send. Try again." })));
}
