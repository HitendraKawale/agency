"use server";

// Writing decisions down (lib/decisions/write.ts). Anyone in the crew opens one and comments. Whether it is theirs to edit,
// decide, replace or open again is checked in the write, against who wrote it.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireCrew } from "@/lib/auth/server";
import { addDecision, commentOnDecision, decide, editDecision, reopenDecision } from "@/lib/decisions/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};
const REFUSED = "Didn't save. Only its author or an admin can change it.";

const Words = Schema.Struct({ title: Schema.String, context: Schema.String, decided: Schema.String, consequences: Schema.String });
const About = Schema.NullOr(Schema.String);
const At = Schema.Struct({ id: Schema.Number, rev: Schema.Number });

const Add = Schema.Struct({ words: Words, projectId: About, replaces: Schema.optionalKey(At) });
export async function addDecisionAction(input: unknown): Promise<Saved<{ id: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Add)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  if (!decoded.value.words.title.trim()) return notSaved("It needs a title.");
  return fresh(await run(saved(addDecision({ ...decoded.value, by }).pipe(Effect.map(({ id }) => ({ id }))))));
}

const Edit = Schema.Struct({ ...At.fields, words: Words, projectId: About });
export async function editDecisionAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  if (!decoded.value.words.title.trim()) return notSaved("It needs a title.");
  const edit = editDecision({ ...decoded.value, by }).pipe(Effect.map(({ rev }) => ({ rev })));
  return fresh(await run(saved(edit, { then: "Copy what you wrote, then Cancel to see theirs.", refused: REFUSED })));
}

export async function decideAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(At)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(decide({ ...decoded.value, by }).pipe(Effect.map(({ rev }) => ({ rev }))), { refused: REFUSED })));
}

export async function reopenDecisionAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(At)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(reopenDecision({ ...decoded.value, by }).pipe(Effect.map(({ rev }) => ({ rev }))), { refused: REFUSED })));
}

const Say = Schema.Struct({ id: Schema.Number, body: Schema.String });
export async function commentAction(input: unknown): Promise<Saved> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Say)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(commentOnDecision({ ...decoded.value, by }).pipe(Effect.as({})))));
}
