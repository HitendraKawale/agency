// Reminders about an unpaid invoice. Four go by themselves while an admin has that on: the day before it is due, then 3, 10 and
// 20 days after. The crew can send one by hand about an overdue one, once a day, whether that is on or not. What each says is
// worked out when it goes (lib/jobs/remind.ts), so a payment that came in meanwhile is in it, or stops it.
import { and, eq, gte, isNotNull, lte } from "drizzle-orm";
import { Effect } from "effect";
import { readOn } from "@/lib/automations";
import { Db } from "@/lib/db/db";
import { activity, audit, crew, invoice } from "@/lib/db/schema";
import { isDaytime, morningOf } from "@/lib/jobs/hours";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { addDays, daysBetween, firstName, istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { readInvoices } from "./load";
import type { InvoiceRecord } from "./record";
import { isUnpaid } from "./status";

/** Days from the due date. */
export const reminderDays = [-1, 3, 10, 20] as const;
/** Two reminders are never closer than this, so after an outage they don't come one after the other. */
const APART_DAYS = 3;
/** How long after its date an invoice is still looked at. */
const LOOK_BACK_DAYS = 60;

const autoKey = (invoiceId: number, day: number) => `invoice-due:${invoiceId}:${day}`;
const handKey = (invoiceId: number, todayIso: string) => `invoice-reminder:${invoiceId}:${todayIso}`;

/** Which of the four is due on `todayIso` for an invoice, given that reminders were switched on at `onAt`; null for none. Pure. */
export function reminderDue(i: Pick<InvoiceRecord, "kind" | "state" | "dueIso" | "issuedIso" | "email" | "claim" | "reminders">, todayIso: string, onAt: Date): number | null {
  // one they never got has to be sent first
  if (i.kind !== "invoice" || !isUnpaid(i.state) || !i.dueIso || !i.issuedIso || i.email !== "sent") return null;
  // they say it is paid, so it is ours to look first
  if (i.claim) return null;
  const day = reminderDays.findLast((d) => d <= daysBetween(i.dueIso ?? "", todayIso));
  if (day === undefined) return null;
  const dayIso = addDays(i.dueIso, day);
  // "due tomorrow" is no use once it is late, or on the day it was issued
  if (dayIso <= i.issuedIso || (day < 0 && todayIso !== dayIso)) return null;
  if (morningOf(dayIso) < onAt) return null;
  const covered = i.reminders?.some((r) => r.email !== "failed" && (r.onIso >= dayIso || daysBetween(r.onIso, todayIso) < APART_DAYS));
  return covered ? null : day;
}

/** Enqueue the reminders due at `now`. */
export const enqueueReminders = Effect.fn("enqueueReminders")(function* (now: Date) {
  if (!isDaytime(now)) return;
  const { use } = yield* Db;
  const todayIso = istDate(now);
  yield* use(async (db) => {
    const on = await readOn(db, "invoices");
    if (!on) return;
    const near = await db
      .selectDistinct({ projectId: invoice.projectId })
      .from(invoice)
      .where(and(eq(invoice.kind, "invoice"), isNotNull(invoice.number), lte(invoice.dueOn, addDays(todayIso, 1)), gte(invoice.dueOn, addDays(todayIso, -LOOK_BACK_DAYS))));
    for (const { projectId } of near) {
      for (const i of await readInvoices(db, todayIso, projectId)) {
        const day = reminderDue(i, todayIso, on.at);
        if (day !== null) await enqueue(db, { kind: "invoice-due", key: autoKey(i.id, day), payload: { invoiceId: i.id, onIso: todayIso }, runAfter: now });
      }
    }
  });
});

type Mine = { invoiceId: number; by: Editor; now?: Date };

/** Invoice `id`, with its project locked. */
async function locked(tx: Tx, id: number, now: Date) {
  const [row] = await tx.select({ projectId: invoice.projectId }).from(invoice).where(eq(invoice.id, id));
  const p = row && (await lockProject(tx, row.projectId));
  return p && (await readInvoices(tx, istDate(now), p.id)).find((i) => i.id === id);
}

/** Tell the client an overdue invoice is unpaid, 10 seconds from now. Once a day, counting the ones that go by themselves. */
export const remindInvoice = Effect.fn("remindInvoice")(function* ({ invoiceId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const todayIso = istDate(now);
    const i = await locked(tx, invoiceId, now);
    if (!i || i.kind !== "invoice" || i.state !== "overdue") return refused(`invoice ${invoiceId} isn't overdue`);
    if (i.reminders?.some((r) => r.onIso === todayIso && r.email !== "failed")) return refused(`invoice ${invoiceId} had a reminder today`);
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);
    const key = handKey(invoiceId, todayIso);
    const runAfter = new Date(now.getTime() + UNDO_MS);
    if (!(await reviveJob(tx, key, runAfter))) await enqueue(tx, { kind: "invoice-reminder", key, payload: { invoiceId, crewId: by.id, onIso: todayIso }, runAfter });
    await tx.insert(activity).values({ projectId: i.project.id, initials: by.initials, text: `${by.name} reminded ${firstName(i.project.contactName)} about ${i.number}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId: i.project.id, action: "remind invoice", before: {}, after: { invoiceId, key }, at: now });
    return { kind: "done" };
  });
});

/** Take back `by`'s own reminder before it goes. */
export const undoRemind = Effect.fn("undoRemind")(function* ({ invoiceId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const i = await locked(tx, invoiceId, now);
    if (!i) return refused(`no invoice ${invoiceId}`);
    const key = handKey(invoiceId, istDate(now));
    const pressed = await tx.select({ at: audit.at, after: audit.after }).from(audit).where(and(eq(audit.projectId, i.project.id), eq(audit.crewId, by.id), eq(audit.action, "remind invoice"))).orderBy(audit.id);
    const mine = pressed.findLast((a) => a.after.key === key);
    if (!mine || !(await stopJob(tx, key))) return refused(`invoice ${invoiceId}'s reminder has gone`);
    await tx.delete(activity).where(and(eq(activity.projectId, i.project.id), eq(activity.at, mine.at), eq(activity.initials, by.initials)));
    await tx.insert(audit).values({ crewId: by.id, projectId: i.project.id, action: "undo remind invoice", before: {}, after: { invoiceId, key }, at: now });
    return { kind: "done" };
  });
});
