"use server";

// Every button on a project's own pages, for the crew (lib/projects/press.ts). They answer with a result the page can act
// on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { crewTakes, Press, pressCrew, TakeBackOf, undoPress, type Pressed } from "@/lib/projects/press";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's are the same acts, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

export async function pressAction(input: unknown): Promise<Saved<Pressed>> {
  const decoded = Schema.decodeUnknownExit(Press)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { kind } = decoded.value.act;
  const takes = crewTakes[kind];
  const by = takes ? await allowed(takes) : null;
  if (!by) return notSaved(NOT_YOURS);
  const refused = { say: "Didn't send. Try again.", ready: "Didn't ask. Share the project with them first.", link: "Paste a link that starts with https://" }[kind as string];
  return fresh(await run(saved(pressCrew({ ...decoded.value, by }), { ...(kind === "say" && { did: "replied", then: "Read it first." }), refused })));
}

export async function undoPressAction(input: unknown): Promise<Saved> {
  // whoever may do any of it may take back their own; each write checks that it is theirs
  const by = (await allowed("clients")) ?? (await allowed("projects"));
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(TakeBackOf)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoPress({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
}
