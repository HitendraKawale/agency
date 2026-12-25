// An issued invoice or credit note as an email with its stored PDF (lib/invoices/write.ts enqueues it, `invoice:<id>`). What
// it says is frozen; the address is read when it is sent, so one corrected after a failure is the one the next try uses.
// It goes to the client's address for invoices, with their contact copied in when that is someone else.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { billing, client, crew, invoice, project } from "@/lib/db/schema";
import { slugOf } from "@/lib/invoices/number";
import InvoiceEmail, { invoiceSubject } from "./emails/invoice";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";

/** Who an email about money goes to; null when there is no address at all. */
export function recipients(billingEmail: string | null, contactEmail: string | null): { to: string; cc: string[] } | null {
  const to = billingEmail || contactEmail;
  if (!to) return null;
  return { to, cc: contactEmail && contactEmail.trim().toLowerCase() !== to.trim().toLowerCase() ? [contactEmail] : [] };
}

export const invoicesUrl = (projectId: string) => `${authOrigins().baseURL}/c/${projectId}/invoices`;

export const runInvoice = Effect.fn("invoice")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.invoiceId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no invoiceId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ facts: invoice.facts, pdf: invoice.pdf, projectId: invoice.projectId, from: crew.name, replyTo: crew.email, contactName: client.contactName, contactEmail: client.contactEmail, billingEmail: billing.email })
      .from(invoice)
      .innerJoin(crew, eq(crew.id, invoice.issuedBy))
      .innerJoin(project, eq(project.id, invoice.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(billing, eq(billing.clientId, client.id))
      .where(eq(invoice.id, id));
    return row && { ...row, replyTo: await answersTo(db, row.replyTo) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  const { number } = row?.facts ?? {};
  if (!row?.facts || !row.pdf || !number) return yield* new JobFailed({ message: `invoice ${id} isn't issued`, retryable: false });
  const { facts, pdf, projectId, from, replyTo, contactName, contactEmail, billingEmail } = row;
  const who = recipients(billingEmail, contactEmail);
  if (!who || !replyTo) return yield* new JobFailed({ message: `${who ? from : projectId} has no email address`, retryable: false });

  const props = { facts: { ...facts, number }, contact: contactEmail ? { name: contactName, email: contactEmail } : null, from, url: invoicesUrl(projectId), pdf: { name: `${slugOf(number)}.pdf`, bytes: pdf.length } };
  yield* sendLetter({
    from,
    replyTo,
    ...who,
    subject: invoiceSubject(props.facts),
    body: InvoiceEmail(props),
    attachments: [{ filename: props.pdf.name, content: pdf.toString("base64") }],
    key: job.key,
  });
});
