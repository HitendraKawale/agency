"use server";

// The crew's writes at the end of a project (lib/handover/write.ts). The client reads all of it, so each takes writing to clients.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { remindQuote, resendHandover, saveDoc, saveFile, saveHandover, saveQuote, undoFile, undoHandover, type FileChange } from "@/lib/handover/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's both show it, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const id = Schema.Number.check(Schema.isInt());
const quote = { quote: Schema.String, quoteName: Schema.String, quoteRole: Schema.String };
const NOT_SENT = "Didn't send. Share the project with them first, and check your own address is set.";

const Save = Schema.Struct({ projectId: Schema.String, rev: Schema.NullOr(id), fields: Schema.Struct({ letter: Schema.String, docUrl: Schema.String, ...quote }), send: Schema.Boolean });

export async function saveHandoverAction(input: unknown): Promise<Saved<{ sent: boolean }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Save)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { send } = decoded.value;
  return fresh(await run(saved(saveHandover({ ...decoded.value, by }).pipe(Effect.as({ sent: send })), { refused: send ? NOT_SENT : undefined })));
}

const Quote = Schema.Struct({ projectId: Schema.String, rev: id, fields: Schema.Struct(quote), ask: Schema.Boolean });

export async function saveQuoteAction(input: unknown): Promise<Saved<{ asked: boolean }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Quote)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { ask } = decoded.value;
  return fresh(await run(saved(saveQuote({ ...decoded.value, by }).pipe(Effect.as({ asked: ask })), { refused: ask ? NOT_SENT : undefined })));
}

const Doc = Schema.Struct({ projectId: Schema.String, rev: id, docUrl: Schema.String });

export async function saveDocAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Doc)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(saveDoc({ ...decoded.value, by }).pipe(Effect.as({})))));
}

const Act = Schema.Struct({ projectId: Schema.String, act: Schema.Literals(["remind", "resend", "undo"]) });

export async function handoverAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Act)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { projectId, act } = decoded.value;
  const mine = { projectId, by };
  if (act === "undo") return fresh(await run(saved(undoHandover(mine).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
  return fresh(await run(saved((act === "remind" ? remindQuote(mine) : resendHandover(mine)).pipe(Effect.as({})), { refused: act === "remind" ? "Didn't send. One a day, and only while it waits for them." : "Didn't send. Try again." })));
}

const File = Schema.Struct({ projectId: Schema.String, of: Schema.NullOr(id), fields: Schema.NullOr(Schema.Struct({ label: Schema.String, url: Schema.String, phaseId: Schema.NullOr(Schema.String) })) });

/** What it did comes back, for Undo. */
export async function saveFileAction(input: unknown): Promise<Saved<FileChange>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(File)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(saveFile({ ...decoded.value, by }).pipe(Effect.map(({ added, removed }) => ({ added, removed }))))));
}

const UndoFile = Schema.Struct({ projectId: Schema.String, added: Schema.NullOr(id), removed: Schema.NullOr(id) });

export async function undoFileAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(UndoFile)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoFile({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
}
