"use server";

// The crew's writes to the work (lib/work/write.ts). They answer with a result the page can act on, never a throw
// (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import type { WorkAct } from "@/lib/platform/client";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";
import { actTakes } from "@/lib/work/acts";
import { healths } from "@/lib/work/plan";
import { askApproval, postUpdate, recordApproval, resendWork, setNeedReceived, startWork, undoWork } from "@/lib/work/write";

/** The crew's pages and the client's both show the work, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const Act = Schema.Struct({
  projectId: Schema.String,
  rev: Schema.Number,
  act: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("start") }),
    Schema.Struct({ kind: Schema.Literals(["ask", "approved"]), phaseId: Schema.String }),
    Schema.Struct({ kind: Schema.Literals(["received", "missing"]), needId: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("resend"), what: Schema.Union([Schema.Struct({ updateId: Schema.Number }), Schema.Struct({ phaseId: Schema.String })]) }),
  ]),
});

/** `rev` is the project's after it, which is what Undo takes back; null when there is nothing to. */
export async function workAction(input: unknown): Promise<Saved<{ rev: number | null }>> {
  const decoded = Schema.decodeUnknownExit(Act)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { projectId, rev, act } = decoded.value;
  const by = await allowed(actTakes[act.kind]);
  if (!by) return notSaved(NOT_YOURS);
  const mine = { projectId, rev, by };
  const write = (a: Exclude<WorkAct, { kind: "resend" }>) => {
    switch (a.kind) {
      case "start":
        return startWork(mine);
      case "ask":
        return askApproval({ ...mine, phaseId: a.phaseId });
      case "approved":
        return recordApproval({ ...mine, phaseId: a.phaseId });
      default:
        return setNeedReceived({ ...mine, needId: a.needId, received: a.kind === "received" });
    }
  };
  if (act.kind === "resend") return fresh(await run(saved(resendWork({ projectId, what: act.what, by }).pipe(Effect.as({ rev: null })), { refused: "Didn't send. Try again." })));
  return fresh(await run(saved(write(act).pipe(Effect.map((done) => ({ rev: done.rev }))), { refused: act.kind === "ask" ? "Didn't ask. Share the project with them first." : undefined })));
}

const Update = Schema.Struct({ projectId: Schema.String, rev: Schema.Number, phaseId: Schema.String, health: Schema.Literals(healths), body: Schema.String, movedTo: Schema.NullOr(Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))) });

export async function postUpdateAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Update)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't post. Try again.");
  return fresh(await run(saved(postUpdate({ ...decoded.value, by }).pipe(Effect.map(({ rev }) => ({ rev }))), { refused: "Didn't post. Try again." })));
}

const Undo = Schema.Struct({ projectId: Schema.String, rev: Schema.Number });

export async function undoWorkAction(input: unknown): Promise<Saved> {
  // whoever may do any of it may take back their own; the write checks that it is theirs
  const by = (await allowed("projects")) ?? (await allowed("clients"));
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Undo)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoWork({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
}
