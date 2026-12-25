"use server";

// The crew's writes to invoices (lib/invoices/write.ts). Each checks what who is asking may do and what was sent, and answers with a
// result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, allowedToSend } from "@/lib/auth/server";
import { BillingDetails, Line, Lines, MAX_INVOICE_NOTE, MAX_REASON } from "@/lib/invoices/details";
import { remindInvoice, undoRemind } from "@/lib/invoices/remind";
import { paymentMethods } from "@/lib/invoices/status";
import { createDraft, creditInvoice, deleteDraft, editDraft, issueInvoice, recordPayment, removePayment, resendInvoice, saveBilling } from "@/lib/invoices/write";
import { cut } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

/** The crew's pages and the client's both show invoices, so both are read again. */
const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  revalidatePath("/c", "layout");
  return result;
};

const id = Schema.Number.check(Schema.isInt());
const po = cut(60);

const New = Schema.Struct({ projectId: Schema.String, bills: Schema.Union([Schema.Struct({ paymentId: Schema.String }), Schema.Struct({ lines: Schema.Array(Line).check(Schema.isMinLength(1), Schema.isMaxLength(8)) })]), poNumber: po });

export async function createInvoiceAction(input: unknown): Promise<Saved<{ invoiceId: number }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(New)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { projectId, bills, poNumber } = decoded.value;
  const make = createDraft({ projectId, bills: "lines" in bills ? { lines: [...bills.lines] } : bills, poNumber, by }).pipe(Effect.map(({ invoiceId }) => ({ invoiceId })));
  return fresh(await run(saved(make, { did: "invoiced that already" })));
}

const Edit = Schema.Struct({ invoiceId: id, rev: id, lines: Lines, note: cut(MAX_INVOICE_NOTE), poNumber: po, dueDays: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 90 })) });

export async function editInvoiceAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const { invoiceId, rev, lines, ...edit } = decoded.value;
  return fresh(await run(saved(editDraft({ invoiceId, rev, edit: { ...edit, lines: [...lines] }, by }).pipe(Effect.as({})))));
}

const One = Schema.Struct({ invoiceId: id });

/** Once it is gone the page goes to the list and reads it again; reading this page again would find nothing here. */
export async function deleteInvoiceAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't delete it. Try again.");
  const result = await run(saved(deleteDraft({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "It has been issued since. A correction needs a credit note." }));
  return result.ok ? result : fresh(result);
}

const NOT_ISSUED = "Didn't issue it. Try again.";
const Issue = Schema.Struct({ invoiceId: id, seen: Schema.Struct({ rev: id, businessRev: id, billingRev: id, number: Schema.String }) });

export async function issueInvoiceAction(input: unknown): Promise<Saved<{ number: string }>> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Issue)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_ISSUED);
  const issue = issueInvoice({ ...decoded.value, by }).pipe(Effect.map(({ number }) => ({ number })));
  return fresh(await run(saved(issue, { then: "Check it and issue it again.", refused: NOT_ISSUED })));
}

const Credit = Schema.Struct({ invoiceId: id, amountPaise: id, reason: cut(MAX_REASON), seen: Schema.Struct({ number: Schema.String, owedPaise: id }) });

export async function creditInvoiceAction(input: unknown): Promise<Saved<{ number: string }>> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Credit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_ISSUED);
  const credit = creditInvoice({ ...decoded.value, by }).pipe(Effect.map(({ number }) => ({ number })));
  return fresh(await run(saved(credit, { then: "Check it and issue it again.", refused: NOT_ISSUED })));
}

const Payment = Schema.Struct({
  invoiceId: id,
  owedPaise: id,
  receipt: Schema.Boolean,
  paid: Schema.Struct({ receivedPaise: id, tdsPaise: id, receivedOn: Schema.String, method: Schema.Literals(paymentMethods), reference: po }),
});

export async function recordPaymentAction(input: unknown): Promise<Saved<{ paymentId: number }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Payment)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  if (decoded.value.receipt && !(await allowedToSend())) return notSaved(NOT_YOURS);
  const record = recordPayment({ ...decoded.value, by }).pipe(Effect.map(({ paymentId }) => ({ paymentId })));
  return fresh(await run(saved(record, { then: "Check what is left and record it again." })));
}

const Remove = Schema.Struct({ paymentId: id, undo: Schema.Boolean });

export async function removePaymentAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Remove)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't remove it. Try again.");
  const refused = decoded.value.undo ? "Too late to undo. The receipt has gone." : "It was already removed.";
  return fresh(await run(saved(removePayment({ ...decoded.value, by }).pipe(Effect.as({})), { refused })));
}

const Resend = Schema.Struct({ invoiceId: id, paymentId: Schema.optional(id) });

export async function resendInvoiceAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Resend)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  return fresh(await run(saved(resendInvoice({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Didn't send. Try again." })));
}

const Remind = Schema.Struct({ invoiceId: id, undo: Schema.Boolean });

export async function remindInvoiceAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Remind)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  const { invoiceId, undo } = decoded.value;
  const refused = undo ? "Too late to undo. It has gone." : "Didn't send. It may be paid, or had a reminder today.";
  return fresh(await run(saved((undo ? undoRemind : remindInvoice)({ invoiceId, by }).pipe(Effect.as({})), { refused })));
}

const Payer = Schema.Struct({ projectId: Schema.String, rev: id, details: BillingDetails });

export async function saveBillingAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Payer)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(saveBilling({ ...decoded.value, by }).pipe(Effect.as({})))));
}
