// An issued invoice or credit note as an email with its stored PDF (lib/invoices/write.ts enqueues it, `invoice:<id>`). What
// it says is frozen; the address is read when it is sent, so one corrected after a failure is the one the next try uses.
// It goes to the client's address for invoices, with their contact copied in when that is someone else.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { billing, client, crew, invoice, project } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { readAgreed, readInvoices, readToBill } from "@/lib/invoices/load";
import { slugOf } from "@/lib/invoices/number";
import { totalsOf } from "@/lib/invoices/totals";
import { istDate } from "@/lib/platform/format";
import InvoiceEmail, { invoiceSubject } from "./emails/invoice";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { signOf } from "./sign";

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
      .select({ facts: invoice.facts, pdf: invoice.pdf, projectId: invoice.projectId, issuedBy: invoice.issuedBy, icon: project.icon, from: crew.name, replyTo: crew.email, contactName: client.contactName, contactEmail: client.contactEmail, billingEmail: billing.email })
      .from(invoice)
      .innerJoin(crew, eq(crew.id, invoice.issuedBy))
      .innerJoin(project, eq(project.id, invoice.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(billing, eq(billing.clientId, client.id))
      .where(eq(invoice.id, id));
    if (!row) return undefined;
    const base = authOrigins().baseURL;
    const invoices = await readInvoices(db, istDate(new Date()), row.projectId);
    const [[toBill], agreed, replyTo, sign] = await Promise.all([
      readToBill(db, invoices, row.projectId),
      readAgreed(db, row.projectId),
      answersTo(db, row.replyTo),
      signOf(db, base, row.issuedBy, `Questions about this ${row.facts?.kind === "credit" ? "credit note" : "invoice"}? Reply and it reaches me.`),
    ]);
    const totals = agreed.get(row.projectId)?.plan === "fixed" ? totalsOf(invoices, toBill?.billables ?? []) : null;
    return { ...row, replyTo, base, sign, totals };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  const { number } = row?.facts ?? {};
  if (!row?.facts || !row.pdf || !number) return yield* new JobFailed({ message: `invoice ${id} isn't issued`, retryable: false });
  const { facts, pdf, projectId, from, replyTo, contactName, contactEmail, billingEmail, base, sign, totals, icon } = row;
  const who = recipients(billingEmail, contactEmail);
  if (!who || !replyTo) return yield* new JobFailed({ message: `${who ? from : projectId} has no email address`, retryable: false });

  const props = { base, facts: { ...facts, number }, contact: contactEmail ? { name: contactName, email: contactEmail } : null, project: totals, icon: icon && mailIconUrl(base, icon), sign, url: invoicesUrl(projectId), pdf: { name: `${slugOf(number)}.pdf`, bytes: pdf.length } };
  yield* sendLetter({
    from,
    replyTo,
    ...who,
    projectId,
    subject: invoiceSubject(props.facts),
    body: InvoiceEmail(props),
    attachments: [{ filename: props.pdf.name, content: pdf.toString("base64") }],
    key: job.key,
  });
});
