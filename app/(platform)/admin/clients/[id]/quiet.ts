"use server";

// The crew's writes about a quiet client (lib/chase/write.ts): nudge them, take that back, send a failed warning again. Holding
// the clock is an edit to the project (admin/pipeline/actions.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { nudgeClient, resendWarning, undoNudge } from "@/lib/chase/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Ask = Schema.Struct({ projectId: Schema.String, act: Schema.Literals(["nudge", "undo", "resend"]) });
const writes = { nudge: nudgeClient, undo: undoNudge, resend: resendWarning };
const refused = { nudge: "Didn't send. They may have had one today, or answered.", undo: "Too late to undo. It has gone.", resend: "Didn't send. Try again." };

export async function quietAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Ask)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  const { projectId, act } = decoded.value;
  const result = await run(saved(writes[act]({ projectId, by }).pipe(Effect.as({})), { refused: refused[act] }));
  revalidatePath("/admin", "layout");
  return result;
}
