"use server";

// The crew's writes to a project's monthly costs and its live date (lib/costs/write.ts). The client reads the costs in /c, so a
// line takes seeing prices and writing to clients.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, allowedToSend } from "@/lib/auth/server";
import { saveCost, setLaunched, undoCost, type CostChange } from "@/lib/costs/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's both show them, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const id = Schema.Number.check(Schema.isInt());
const Save = Schema.Struct({ projectId: Schema.String, of: Schema.NullOr(id), fields: Schema.NullOr(Schema.Struct({ label: Schema.String, note: Schema.String, monthlyPaise: id })) });

/** What it did comes back, for Undo. */
export async function saveCostAction(input: unknown): Promise<Saved<CostChange>> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Save)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(saveCost({ ...decoded.value, by }).pipe(Effect.map(({ added, ended }) => ({ added, ended }))))));
}

const Undo = Schema.Struct({ projectId: Schema.String, added: Schema.NullOr(id), ended: Schema.NullOr(id) });

export async function undoCostAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Undo)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoCost({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. They can see it now." })));
}

const Live = Schema.Struct({ projectId: Schema.String, rev: id, onIso: Schema.NullOr(Schema.String) });

export async function setLaunchedAction(input: unknown): Promise<Saved> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Live)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(setLaunched({ ...decoded.value, by }).pipe(Effect.as({})))));
}
