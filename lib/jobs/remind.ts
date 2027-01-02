// A reminder about an unpaid invoice (lib/invoices/remind.ts), to whoever the invoice went to, with the PDF as it was sent. It
// reads the invoice again first: one that has been paid or credited since gets none.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { isOn } from "@/lib/automations";
import { mailIconUrl } from "@/lib/icons/store";
import { activity, billing, client, invoice, outbox, project } from "@/lib/db/schema";
import { readInvoices } from "@/lib/invoices/load";
import { slugOf } from "@/lib/invoices/number";
import { isUnpaid } from "@/lib/invoices/status";
import { firstName, istDate } from "@/lib/platform/format";
import ReminderEmail, { reminderSubject } from "./emails/reminder";
import { invoicesUrl, recipients } from "./invoice";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { signerOf } from "./reply-to";
import { signOf } from "./sign";
import { asked } from "./work";

export const runReminder = Effect.fn("reminder")(function* (job: Job, now: Date) {
  const id = Number(job.payload.invoiceId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no invoiceId in the payload", retryable: false });
  const pressed = job.kind === "invoice-reminder";
  const pressedBy = typeof job.payload.crewId === "string" ? job.payload.crewId : null;
  const todayIso = istDate(now);

  const found = yield* asked(async (db) => {
    const [row] = await db
      .select({ pdf: invoice.pdf, issuedBy: invoice.issuedBy, projectId: invoice.projectId, icon: project.icon, contactName: client.contactName, contactEmail: client.contactEmail, billingEmail: billing.email })
      .from(invoice)
      .innerJoin(project, eq(project.id, invoice.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(billing, eq(billing.clientId, client.id))
      .where(eq(invoice.id, id));
    const i = row && (await readInvoices(db, todayIso, row.projectId)).find((x) => x.id === id);
    if (!i || !isUnpaid(i.state) || (!pressed && i.claim) || (!pressed && !(await isOn(db, "invoices")))) {
      // so it doesn't read as a reminder they had
      await db.delete(outbox).where(eq(outbox.id, job.id));
      return null;
    }
    const base = authOrigins().baseURL;
    const signer = await signerOf(db, [pressedBy, row.issuedBy]);
    return { ...row, i, base, signer, sign: await signOf(db, base, signer?.id, "Paid it already? Reply with the UTR and I'll match it.") };
  });
  if (!found) return;
  const { i, pdf, projectId, contactName, contactEmail, billingEmail, signer, base, sign, icon } = found;
  const { number, dueIso } = i;
  if (!number || !dueIso || !pdf) return yield* new JobFailed({ message: `invoice ${id} isn't issued`, retryable: false });
  const who = recipients(billingEmail, contactEmail);
  if (!who || !signer) return yield* new JobFailed({ message: `${who ? "nobody here" : projectId} has no email address`, retryable: false });

  const props = { base, invoice: { ...i, number, dueIso }, todayIso, contact: contactEmail ? { name: contactName, email: contactEmail } : null, icon: icon && mailIconUrl(base, icon), sign, url: invoicesUrl(projectId), pdf: { name: `${slugOf(number)}.pdf`, bytes: pdf.length } };
  yield* sendLetter({ ...signer, ...who, projectId, subject: reminderSubject(props), body: ReminderEmail(props), attachments: [{ filename: props.pdf.name, content: pdf.toString("base64") }], key: job.key });
  // the crew's own has its line from when they pressed
  if (!pressed) yield* asked((db) => db.insert(activity).values({ projectId, initials: "BI", text: `${firstName(contactName)} was reminded about ${number}`, at: now }));
});
