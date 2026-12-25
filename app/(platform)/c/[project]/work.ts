"use server";

// What a client can do about the work: approve a phase or say what isn't right, say something is sent, and write to us.
// Only the signed-in client can, never the crew looking at their page; whether the project is theirs is checked again in
// lib/work/write.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";
import { approvePhase, sendBack, sendNeed, writeToCrew } from "@/lib/work/write";

const fresh = <A>(result: A): A => {
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return result;
};

const NOT_SENT = "Didn't send. Try again.";
const CHANGED = "That didn't go through. Reload the page and try again.";

const Approve = Schema.Struct({ projectId: Schema.String, phaseId: Schema.String });

export async function approveAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Approve)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(CHANGED);
  return fresh(await run(saved(approvePhase({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: CHANGED })));
}

const NotRight = Schema.Struct({ projectId: Schema.String, phaseId: Schema.String, body: Schema.String });

export async function notRightAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(NotRight)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(CHANGED);
  return fresh(await run(saved(sendBack({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: CHANGED })));
}

const Sent = Schema.Struct({ projectId: Schema.String, needId: Schema.String, note: Schema.String });

export async function sentAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Sent)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(sendNeed({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: NOT_SENT })));
}

const Write = Schema.Struct({ projectId: Schema.String, anchor: Schema.NullOr(Schema.String.check(Schema.isMaxLength(160))), body: Schema.String });

export async function writeAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Write)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(writeToCrew({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: NOT_SENT })));
}
