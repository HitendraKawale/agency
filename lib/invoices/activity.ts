// What happened to one invoice, newest first, out of its record: who drafted and issued it, what was credited and what
// came in. The project's own activity keeps the same events among everything else.
import { firstName, formatRupees, istDate } from "@/lib/platform/format";
import type { ActivityEntry } from "@/lib/platform/pipeline";
import type { InvoiceRecord, Person } from "./record";

const by = (who: Person | null, text: string) => ({ initials: who?.initials ?? "", text: `${who?.name ?? "Someone"} ${text}` });

/** `contact` is the client's person, for the draft their signature made. */
export function activityOf(i: InvoiceRecord, contact: Person): ActivityEntry[] {
  const events: ActivityEntry[] = [
    i.createdBy
      ? { ...by(i.createdBy, i.kind === "credit" ? `credited ${formatRupees(i.totalPaise)} on ${i.against?.number}` : "drafted it"), whenIso: i.createdIso }
      : { initials: contact.initials, text: `${firstName(contact.name)} signed the proposal, which drafted it`, whenIso: i.createdIso },
  ];
  if (i.issuedIso && i.kind === "invoice") events.push({ ...by(i.issuedBy, "issued it"), whenIso: i.issuedIso });
  // a credit note and a payment of the same day keep the order of the lists they come from
  const later = [
    ...i.credits.map((c) => ({ initials: i.issuedBy?.initials ?? "", text: `${c.number} took off ${formatRupees(c.totalPaise)}`, whenIso: c.issuedIso })),
    ...i.payments.map((p) => ({ ...by(p.by, `recorded ${formatRupees(p.receivedPaise)}${p.tdsPaise ? ` and ${formatRupees(p.tdsPaise)} TDS` : ""}`), whenIso: istDate(new Date(p.atIso)) })),
  ].sort((a, b) => a.whenIso.localeCompare(b.whenIso));
  return [...events, ...later].reverse();
}
