"use server";

// The client's contact adds someone to the project, or takes them off, from its People page. Only a signed-in client can,
// never the crew looking at their page; that they are the contact is checked again in lib/projects/people.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { addPerson, removePerson } from "@/lib/projects/people";
import { cut } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const Adding = Schema.Struct({ projectId: Schema.String, name: cut(60), email: cut(254) });
const Removing = Schema.Struct({ projectId: Schema.String, email: cut(254) });

export async function addPersonAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Adding)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(addPerson({ ...decoded.value, by: me.email }).pipe(Effect.as({})), { refused: (reason) => reason }));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return result;
}

export async function removePersonAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Removing)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(removePerson({ ...decoded.value, by: { kind: "client", email: me.email } }).pipe(Effect.as({})), { refused: (reason) => reason }));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return result;
}
