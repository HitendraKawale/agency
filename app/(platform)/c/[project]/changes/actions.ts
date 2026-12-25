"use server";

// The client's answer to a price. Only the signed-in client can give it, never the crew looking at their page; whether the
// project is theirs is checked again in lib/changes/write.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { answerChange } from "@/lib/changes/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const Answer = Schema.Struct({ projectId: Schema.String, id: Schema.Number, accept: Schema.Boolean, toIso: Schema.NullOr(Schema.String) });
const CHANGED = "That didn't go through. Reload the page and try again.";

export async function answerChangeAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Answer)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(CHANGED);
  const result = await run(saved(answerChange({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: CHANGED }));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  // the only thing that goes stale here is the date they were agreeing to
  return !result.ok && result.stale ? notSaved("The end date has just moved. Check it here, then answer.") : result;
}
