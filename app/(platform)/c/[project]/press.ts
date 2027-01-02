"use server";

// Every button on a client's own pages of their project (lib/projects/press.ts). Only the signed-in client can press one,
// never the crew looking at their page; whether the project is theirs is checked again in each write.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { Press, pressClient, type Pressed } from "@/lib/projects/press";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const CHANGED = "That didn't go through. Reload the page and try again.";

export async function pressAction(input: unknown): Promise<Saved<Pressed>> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Press)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(CHANGED);
  const { kind } = decoded.value.act;
  const result = await run(saved(pressClient({ ...decoded.value, email: me.email }).pipe(Effect.as({ undo: null })), { ...(kind === "sign" && { did: "sent a newer version" }), refused: kind === "say" ? "Didn't send. Try again." : CHANGED }));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  // the only thing that goes stale on a price is the date they were agreeing to
  return !result.ok && result.stale && kind === "answer" ? notSaved("The end date has just moved. Check it here, then answer.") : result;
}
