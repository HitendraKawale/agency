"use server";

// The Pipeline's writes: a crew member's change to a project (lib/projects/edit.ts), a request added by hand
// (lib/requests/add.ts) and a client's contact (lib/projects/contact.ts). Signed out, they go to /sign-in like
// any /admin request. They answer with a result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { mayMoveSignIn } from "@/lib/crew/access";
import { CLOSE_FIRST, ProjectChange, RESTORE_FIRST } from "@/lib/projects/change";
import { Contact, editContact } from "@/lib/projects/contact";
import { editProject, ISSUED } from "@/lib/projects/edit";
import { addRequest, NewRequest } from "@/lib/requests/add";
import { hasDatabase, run } from "@/lib/server/runtime";
import { FAILED, NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const TELL = [ISSUED, CLOSE_FIRST, RESTORE_FIRST];

const Edit = Schema.Struct({ projectId: Schema.String, rev: Schema.Number, change: ProjectChange });

export async function editProjectAction(input: unknown): Promise<Saved<{ rev: number }>> {
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  // sharing opens it to the client, so it is theirs who write to clients
  const { kind } = decoded.value.change;
  const by = await allowed(kind === "share" || kind === "unshare" ? "clients" : "projects");
  if (!by) return notSaved(NOT_YOURS);
  // the reasons a person can do something about are said as they are
  const result = await run(saved(editProject({ ...decoded.value, by }), { refused: (why) => (TELL.includes(why) ? why : FAILED) }));
  // the new rows, activity and revs come back with this answer, on every page that shows them
  revalidatePath("/admin", "layout");
  return result;
}

export async function addRequestAction(input: unknown): Promise<Saved<{ projectId: string }>> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(NewRequest)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(addRequest({ request: decoded.value, by })));
  revalidatePath("/admin", "layout");
  return result;
}

const ContactEdit = Schema.Struct({ projectId: Schema.String, from: Contact, to: Contact });

export async function editContactAction(input: unknown): Promise<Saved> {
  const by = await allowed("projects");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(ContactEdit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  // the address is what the client signs in with: whoever sets it could sign in as them, read the prices and accept them
  if (decoded.value.from.email !== decoded.value.to.email && !mayMoveSignIn(by)) return notSaved(NOT_YOURS);
  const result = await run(saved(editContact({ ...decoded.value, by }).pipe(Effect.as({}))));
  revalidatePath("/admin", "layout");
  return result;
}
