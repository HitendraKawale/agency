// The receipt for a payment, as an email 10 seconds or more after the crew recorded it (lib/invoices/write.ts enqueues it,
// `receipt:<payment id>`, and Undo deletes the payment and this job before then).
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { billing, client, crew, invoice, payment, project } from "@/lib/db/schema";
import { readAgreed, readInvoices, readToBill } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import { totalsOf } from "@/lib/invoices/totals";
import { istDate } from "@/lib/platform/format";
import { authOrigins } from "@/lib/auth/auth";
import { mailIconUrl } from "@/lib/icons/store";
import ReceiptEmail, { receiptSubject } from "./emails/receipt";
import { invoicesUrl, recipients } from "./invoice";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { signOf } from "./sign";

export const runReceipt = Effect.fn("receipt")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.paymentId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no paymentId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ invoiceId: payment.invoiceId, projectId: project.id, recordedBy: payment.recordedBy, icon: project.icon, clientName: client.name, from: crew.name, replyTo: crew.email, contactName: client.contactName, contactEmail: client.contactEmail, billingEmail: billing.email })
      .from(payment)
      .innerJoin(invoice, eq(invoice.id, payment.invoiceId))
      .innerJoin(crew, eq(crew.id, payment.recordedBy))
      .innerJoin(project, eq(project.id, invoice.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(billing, eq(billing.clientId, client.id))
      .where(eq(payment.id, id));
    if (!row) return null;
    const invoices = await readInvoices(db, istDate(new Date()), row.projectId);
    const [[toBill], agreed] = await Promise.all([readToBill(db, invoices, row.projectId), readAgreed(db, row.projectId)]);
    const base = authOrigins().baseURL;
    const [replyTo, sign] = await Promise.all([answersTo(db, row.replyTo), signOf(db, base, row.recordedBy, "Something here looks wrong? Reply and I'll check it against the bank statement.")]);
    return { ...row, replyTo, base, sign, invoices, billables: toBill?.billables ?? [], fixed: agreed.get(row.projectId)?.plan === "fixed" };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  const { from, replyTo, contactName, contactEmail, billingEmail, projectId, invoices, billables, fixed, base, sign, icon, clientName } = row;
  const inv = invoices.find((i) => i.id === row.invoiceId);
  const paid = inv?.payments.find((p) => p.id === id);
  if (!inv?.number || !inv.dueIso || !paid) return yield* new JobFailed({ message: `payment ${id} has no issued invoice`, retryable: false });
  const who = recipients(billingEmail, contactEmail);
  if (!who || !replyTo) return yield* new JobFailed({ message: `${who ? from : projectId} has no email address`, retryable: false });

  const props = {
    base,
    clientName,
    icon: icon && mailIconUrl(base, icon),
    sign,
    number: inv.number,
    paid,
    invoicePaise: inv.totalPaise - inv.creditedPaise,
    otherPaise: inv.receivedPaise + inv.tdsPaise - paid.receivedPaise - paid.tdsPaise,
    owedPaise: owed(inv),
    dueIso: inv.dueIso,
    project: fixed ? totalsOf(invoices, billables) : null,
    contact: contactEmail ? { name: contactName, email: contactEmail } : null,
    url: invoicesUrl(projectId),
  };
  yield* sendLetter({ from, replyTo, ...who, projectId, subject: receiptSubject(props), body: ReceiptEmail(props), key: job.key });
});
