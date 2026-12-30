"use server";

// The crew takes someone off a client's project (lib/projects/people.ts), from the People line on the Client page. Adding
// people is the client's own, from /c.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { removePerson } from "@/lib/projects/people";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Taking = Schema.Struct({ projectId: Schema.String, email: Schema.String });

export async function removePersonAsCrew(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Taking)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(removePerson({ ...decoded.value, by: { kind: "crew", editor: by } }).pipe(Effect.as({})), { refused: (reason) => reason }));
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
}
