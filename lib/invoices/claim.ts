// The client says they have paid an invoice. That never marks it paid: only a payment we record does (./write.ts). It puts
// it in front of us with their reference, and stops the reminders that go by themselves until we record it or say it isn't here.
import { and, eq, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { wake } from "@/lib/chase/wake";
import { activity, audit, paymentClaim } from "@/lib/db/schema";
import { firstName, istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { personOn } from "@/lib/projects/people";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import { initials } from "@/lib/requests/save";
import { readInvoices } from "./load";
import { isUnpaid } from "./status";

export const MAX_REFERENCE = 60;

export const claimPaid = Effect.fn("claimPaid")(function* (input: { projectId: string; email: string; invoiceId: number; reference: string; now?: Date }) {
  const { projectId, email, invoiceId, now = new Date() } = input;
  const reference = input.reference.trim().slice(0, MAX_REFERENCE);
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const person = p?.sharedAt ? await personOn(tx, projectId, email) : null;
    if (!p || !person) return refused(`${projectId} isn't shared with them`);
    const i = (await readInvoices(tx, istDate(now), projectId)).find((x) => x.id === invoiceId);
    if (!i?.number || i.kind !== "invoice" || !isUnpaid(i.state)) return refused(`invoice ${invoiceId} isn't waiting to be paid`);
    if (i.claim) return { kind: "done" };
    await tx.insert(paymentClaim).values({ projectId, invoiceId, reference, clientName: person.name, at: now });
    await tx.insert(activity).values({ projectId, initials: initials(person.name), text: `${firstName(person.name)} says ${i.number} is paid`, quote: reference ? `Reference ${reference}` : null, at: now });
    await wake(tx, p, person.name, now);
    return { kind: "done" };
  });
});

/** We looked, and the money isn't here. The client is asked for it again, and so are the reminders. */
export const notHereYet = Effect.fn("notHereYet")(function* (input: { projectId: string; invoiceId: number; by: Editor; now?: Date }) {
  const { projectId, invoiceId, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const i = p && (await readInvoices(tx, istDate(now), projectId)).find((x) => x.id === invoiceId);
    if (!i?.claim) return refused(`nobody says invoice ${invoiceId} is paid`);
    await tx.update(paymentClaim).set({ checkedAt: now, checkedBy: by.id }).where(and(eq(paymentClaim.invoiceId, invoiceId), isNull(paymentClaim.checkedAt)));
    await tx.insert(activity).values({ projectId, initials: by.initials, text: `${by.name} looked for ${i.number}, and it isn't here yet`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "payment not here", before: {}, after: { invoiceId, claimId: i.claim.id }, at: now });
    return { kind: "done" };
  });
});
