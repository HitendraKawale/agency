"use server";

// A client changes where their invoices are emailed. Only the signed-in client can, never the crew looking at their page;
// whether the project is theirs is checked again in lib/invoices/write.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { setInvoiceEmail } from "@/lib/invoices/write";
import { cut, EMAIL } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const Address = Schema.Struct({ projectId: Schema.String, to: cut(120) });

export async function setInvoiceEmailAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Address)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved();
  if (!EMAIL.test(decoded.value.to)) return notSaved("That isn't an email address.");
  const result = await run(saved(setInvoiceEmail({ ...decoded.value, email: me.email }).pipe(Effect.as({}))));
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return result;
}
