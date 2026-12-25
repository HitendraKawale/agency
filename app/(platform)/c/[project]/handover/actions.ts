"use server";

// What a client does with their handover: open it, and answer about the quote. Only the signed-in client can, never the crew
// looking at their page; whether the project is theirs is checked again in lib/handover/write.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { answerQuote, openHandover } from "@/lib/handover/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const CHANGED = "That didn't go through. Reload the page and try again.";

const Answer = Schema.Struct({ projectId: Schema.String, rev: Schema.Number, approve: Schema.NullOr(Schema.Struct({ quote: Schema.String, quoteName: Schema.String, quoteRole: Schema.String })) });

export async function answerQuoteAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Answer)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(CHANGED);
  const result = await run(saved(answerQuote({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: CHANGED }));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return !result.ok && result.stale ? notSaved("The words have just changed. Read them again, then answer.") : result;
}

export async function openedAction(projectId: unknown): Promise<void> {
  const me = await requireViewer("/c");
  if (me.kind !== "client" || !hasDatabase() || typeof projectId !== "string") return;
  await run(saved(openHandover({ projectId, email: me.email }).pipe(Effect.as({}))));
}
