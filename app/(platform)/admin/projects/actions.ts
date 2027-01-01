"use server";

// Erasing projects from the Deleted filter (lib/projects/erase.ts). Deleting and restoring are ordinary edits
// (admin/pipeline/actions.ts); this is the one that can't be undone, so it is an admin's.
import { Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { isAdmin } from "@/lib/crew/access";
import { eraseProject } from "@/lib/projects/erase";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Ids = Schema.Array(Schema.String);

/** One after another, each on its own: one that can't be erased doesn't keep the others. Says how many went, and why one didn't. */
export async function eraseProjectsAction(input: unknown): Promise<Saved<{ erased: string[]; why: string | null }>> {
  const by = await allowed("projects");
  if (!by || !isAdmin(by)) return notSaved(NOT_YOURS);
  const ids = Schema.decodeUnknownExit(Ids)(input);
  if (!hasDatabase() || ids._tag === "Failure" || ids.value.length > 200) return notSaved();
  const erased: string[] = [];
  let why: string | null = null;
  for (const projectId of ids.value) {
    const result = await run(saved(eraseProject({ projectId, by }), { refused: (reason) => reason }));
    if (result.ok) erased.push(projectId);
    else why ??= result.message;
  }
  revalidatePath("/admin", "layout");
  return erased.length ? { ok: true, erased, why } : notSaved(why ?? undefined);
}
