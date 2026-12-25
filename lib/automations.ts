// What runs by itself and writes to clients. Each is off until an admin turns it on in Settings, so a deploy can never start
// emailing people on its own.
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { automations, type Automation, type AutomationState } from "@/lib/automation-list";
import { audit, automation, crew } from "@/lib/db/schema";
import type { Database } from "@/lib/db/db";
import type { Editor } from "@/lib/projects/edit";
import { transact, type Outcome } from "@/lib/projects/transact";

/** For decoding what a page sent. */
export const AutomationId = Schema.Literals(automations);

type Reader = Pick<Database, "select">;

export async function isOn(db: Reader, id: Automation): Promise<boolean> {
  const [row] = await db.select({ on: automation.on }).from(automation).where(eq(automation.id, id));
  return row?.on ?? false;
}

/** Every one in the order Settings lists them, with who last switched it. */
export async function readAutomations(db: Reader): Promise<AutomationState[]> {
  const rows = await db.select({ id: automation.id, on: automation.on, at: automation.at, by: crew.name }).from(automation).leftJoin(crew, eq(crew.id, automation.by));
  return automations.map((id) => {
    const row = rows.find((r) => r.id === id);
    return { id, on: row?.on ?? false, by: row?.by ?? null, atIso: row?.at.toISOString() ?? null };
  });
}

/** One that is on, with since when and who switched it on; null while it is off. */
export async function readOn(db: Reader, id: Automation): Promise<{ at: Date; by: string | null } | null> {
  const [row] = await db.select().from(automation).where(eq(automation.id, id));
  return row?.on ? { at: row.at, by: row.by } : null;
}

/** Turn one on or off. Only an admin may (the action asks). `at` is when, so nothing is sent for what was due before it. */
export const setAutomation = Effect.fn("setAutomation")(function* (input: { id: Automation; on: boolean; by: Editor; now?: Date }) {
  const { id, on, by } = input;
  const at = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const was = await isOn(tx, id);
    if (was === on) return { kind: "done" };
    await tx.insert(automation).values({ id, on, by: by.id, at }).onConflictDoUpdate({ target: automation.id, set: { on, by: by.id, at } });
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: on ? "automation on" : "automation off", before: { [id]: was }, after: { [id]: on }, at });
    return { kind: "done" };
  });
});
