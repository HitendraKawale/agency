"use server";

// The Pipeline's writes: a crew member's change to a project (lib/projects/edit.ts), a request added by hand
// (lib/requests/add.ts) and a client's contact (lib/projects/contact.ts). Signed out, they go to /sign-in like
// any /admin request. They answer with a result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireCrew } from "@/lib/auth/server";
import { ProjectChange } from "@/lib/projects/change";
import { Contact, editContact } from "@/lib/projects/contact";
import { editProject } from "@/lib/projects/edit";
import { addRequest, NewRequest } from "@/lib/requests/add";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const Edit = Schema.Struct({ projectId: Schema.String, rev: Schema.Number, change: ProjectChange });

export async function editProjectAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(editProject({ ...decoded.value, by })));
  // the new rows, activity and revs come back with this answer, on every page that shows them
  revalidatePath("/admin", "layout");
  return result;
}

export async function addRequestAction(input: unknown): Promise<Saved<{ projectId: string }>> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(NewRequest)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(addRequest({ request: decoded.value, by })));
  revalidatePath("/admin", "layout");
  return result;
}

const ContactEdit = Schema.Struct({ projectId: Schema.String, from: Contact, to: Contact });

export async function editContactAction(input: unknown): Promise<Saved> {
  const by = await requireCrew();
  const decoded = Schema.decodeUnknownExit(ContactEdit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(editContact({ ...decoded.value, by }).pipe(Effect.as({}))));
  revalidatePath("/admin", "layout");
  return result;
}
