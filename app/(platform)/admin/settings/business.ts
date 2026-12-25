"use server";

// Saves what our invoices say about us (lib/invoices/write.ts): Settings, Business.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { BusinessDetails } from "@/lib/invoices/details";
import { saveBusiness } from "@/lib/invoices/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const Business = Schema.Struct({
  rev: Schema.Number.check(Schema.isInt()),
  details: BusinessDetails,
  /** the first invoice number to give this year, or null to leave it */
  nextSeq: Schema.NullOr(Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 9999 }))),
});

export async function saveBusinessAction(input: unknown): Promise<Saved> {
  // it holds the bank account every invoice asks to be paid into, so it is an admin's
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Business)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(saveBusiness({ ...decoded.value, by }).pipe(Effect.as({})), { then: "Check it and save again." }));
  // a draft is drawn with these, in Invoices and on its client's page
  revalidatePath("/admin", "layout");
  return result;
}
