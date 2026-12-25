"use server";

// The crew's writes to a proposal (lib/proposals/write.ts). They answer with a result the page can act on, never a
// throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, allowedToSend } from "@/lib/auth/server";
import { Content } from "@/lib/proposals/content";
import { resendProposal, saveDraft, sendProposal, startDraft, undoSend } from "@/lib/proposals/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's both show the proposal, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const NOT_SENT = "Didn't send. Try again.";

const One = Schema.Struct({ projectId: Schema.String });

export async function startDraftAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(startDraft({ ...decoded.value, by }).pipe(Effect.as({})))));
}

const Draft = Schema.Struct({ projectId: Schema.String, draftRev: Schema.Number, content: Content });

/** Autosave. It doesn't read the page again: the builder already shows what it saved, and typing goes on. */
export async function saveDraftAction(input: unknown): Promise<Saved<{ draftRev: number }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Draft)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const save = saveDraft({ ...decoded.value, by }).pipe(Effect.map(({ draftRev }) => ({ draftRev })));
  return run(saved(save, { then: "This is theirs, and your last edit wasn't kept." }));
}

const Send = Schema.Struct({ projectId: Schema.String, draftRev: Schema.Number, note: Schema.String });

export async function sendProposalAction(input: unknown): Promise<Saved<{ version: number }>> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Send)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  const send = sendProposal({ ...decoded.value, by }).pipe(Effect.map(({ version }) => ({ version })));
  return fresh(await run(saved(send, { refused: NOT_SENT })));
}

const Version = Schema.Struct({ projectId: Schema.String, version: Schema.Number });

export async function undoSendAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Version)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoSend({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. The email has gone." })));
}

export async function resendProposalAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Version)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(resendProposal({ ...decoded.value, by }).pipe(Effect.as({})), { refused: NOT_SENT })));
}
