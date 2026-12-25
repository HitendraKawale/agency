"use server";

// What an admin does with jobs that gave up (lib/jobs/dead.ts). Each checks who is asking and answers with a result the
// page can act on, never a throw.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { dismissJobs, restoreJobs, sendJobsAgain } from "@/lib/jobs/dead";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Jobs = Schema.Array(Schema.Number.check(Schema.isInt())).check(Schema.isMinLength(1), Schema.isMaxLength(200));
type Write = typeof sendJobsAgain | typeof dismissJobs;

async function change(input: unknown, write: Write, refused: string): Promise<Saved<{ count: number }>> {
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const ids = Schema.decodeUnknownExit(Jobs)(input);
  if (!hasDatabase() || ids._tag === "Failure") return notSaved();
  const result = await run(saved(write({ ids: ids.value, by }).pipe(Effect.map(({ count }) => ({ count }))), { refused }));
  // a dead email is "Not sent" in the Inbox and on Invoices too
  revalidatePath("/admin", "layout");
  return result;
}

export const sendAgainAction = async (ids: unknown) => change(ids, sendJobsAgain, "It isn't dead any more.");
export const dismissAction = async (ids: unknown) => change(ids, dismissJobs, "It was already dealt with.");
export const restoreAction = async (ids: unknown) => change(ids, restoreJobs, "It was already dealt with.");
