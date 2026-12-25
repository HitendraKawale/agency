"use server";

// Turns what runs by itself on and off (lib/automations.ts): Settings, Emails.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { AutomationId, setAutomation } from "@/lib/automations";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Switch = Schema.Struct({ id: AutomationId, on: Schema.Boolean });

export async function setAutomationAction(input: unknown): Promise<Saved> {
  // each one writes to every client, so it is an admin's
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Switch)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(setAutomation({ ...decoded.value, by }).pipe(Effect.as({}))));
  // the Pipeline shows what a quiet project has coming, and /c whether the costs are emailed
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
}
