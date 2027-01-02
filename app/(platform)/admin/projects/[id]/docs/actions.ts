"use server";

// A project's documents (lib/projects/docs.ts). One saves itself every moment or so while it is written, so a save doesn't
// read the other pages again: they are read when somebody goes to them.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { createDoc, saveDoc, setDocRemoved } from "@/lib/projects/docs";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const New = Schema.Struct({ projectId: Schema.String, title: Schema.String, body: Schema.String });
const Save = Schema.Struct({ id: Schema.Number, rev: Schema.Number, content: Schema.Struct({ title: Schema.String, body: Schema.String }) });
const Remove = Schema.Struct({ id: Schema.Number, removed: Schema.Boolean });

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};

export async function createDocAction(input: unknown): Promise<Saved<{ id: number }>> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(New)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(createDoc({ ...decoded.value, by }).pipe(Effect.map(({ id }) => ({ id }))))));
}

export async function saveDocAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Save)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { id, rev, content } = decoded.value;
  return run(saved(saveDoc({ id, rev, ...content, priced: may(by, "money"), by }).pipe(Effect.map((d) => ({ rev: d.rev }))), { then: "This is theirs now." }));
}

export async function removeDocAction(input: unknown): Promise<Saved> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Remove)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(setDocRemoved({ ...decoded.value, by }).pipe(Effect.as({})))));
}
