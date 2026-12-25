// Adding a draft invoice, from the crew's New invoice (./write.ts) or from the client's signature (lib/proposals/write.ts).
// Apart from ./write.ts so signing doesn't load what draws the PDF.
import { invoice } from "@/lib/db/schema";
import type { Tx } from "@/lib/requests/save";
import { billables, type Billable } from "./billable";
import { readAgreed, readBusiness } from "./load";
import type { InvoiceLine } from "./sheet";

/** The draft the client's signature makes: their first payment, for the crew to check and issue. */
export async function firstDraft(tx: Tx, projectId: string, now: Date): Promise<void> {
  const agreed = (await readAgreed(tx, projectId)).get(projectId);
  const [first] = agreed ? billables(agreed, []) : [];
  if (!agreed || !first) return;
  await insertDraft(tx, { projectId, bill: first, poNumber: agreed.poNumber, createdBy: null, now });
}

/** A new draft in `tx`, with the days to pay from Settings. Its lines are the bill's own unless they are typed. */
export async function insertDraft(tx: Tx, draft: { projectId: string; bill: Omit<Billable, "label" | "monthly" | "paymentId"> & { paymentId: string | null }; lines?: InvoiceLine[]; poNumber: string; createdBy: string | null; now: Date }) {
  const { projectId, bill, poNumber, createdBy, now } = draft;
  const { details } = await readBusiness(tx);
  const [row] = await tx
    .insert(invoice)
    .values({
      projectId,
      kind: "invoice",
      title: bill.title,
      lines: draft.lines ?? [{ description: bill.description, amountPaise: bill.amountPaise }],
      paymentId: bill.paymentId,
      note: bill.note,
      poNumber: poNumber || null,
      dueDays: details.dueDays,
      createdBy,
      createdAt: now,
    })
    .returning({ id: invoice.id });
  if (!row) throw new Error("the invoice insert returned nothing");
  return row.id;
}
