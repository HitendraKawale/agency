// An invoice as the pages read it: the stored row, what has been paid and credited against it, and where that leaves
// it. lib/invoices/load.ts makes them from Postgres and lib/platform/fixtures/invoices.ts from the fixtures. Pure.
import { addDays } from "@/lib/platform/format";
import type { BillingDetails, BusinessDetails } from "./details";
import type { Kind } from "./number";
import type { InvoiceLine, SheetFacts } from "./sheet";
import type { InvoiceState, PaymentMethod, TdsRate } from "./status";

/** Whether an email went: `failed` has been given up on until someone presses Try again. */
export type EmailState = "sending" | "sent" | "failed";

/** An email that said it is unpaid, and the day it was for. */
export type Reminder = { onIso: string; email: EmailState };

/** Who did something: a crew member. */
export type Person = { name: string; initials: string };

export type PaymentRecord = {
  id: number;
  receivedPaise: number;
  tdsPaise: number;
  onIso: string;
  method: PaymentMethod;
  reference: string;
  by: Person | null;
  atIso: string;
  /** the receipt's email; null when none was asked for */
  receipt: EmailState | null;
};

export type CreditRecord = { id: number; number: string; totalPaise: number; issuedIso: string };

export type InvoiceRecord = {
  id: number;
  kind: Kind;
  project: { id: string; clientId: string; clientName: string; contactName: string; contactEmail: string };
  /** null on a draft */
  number: string | null;
  title: string;
  /** the proposal's payment it bills; null when it was typed, which leaves its lines free to change */
  paymentId: string | null;
  dueDays: number;
  rev: number;
  /** what the sheet says: frozen once issued, and on a draft as it would go out today */
  facts: SheetFacts;
  createdIso: string;
  /** null when the client's signature made it */
  createdBy: Person | null;
  issuedIso: string | null;
  issuedBy: Person | null;
  dueIso: string | null;
  totalPaise: number;
  creditedPaise: number;
  receivedPaise: number;
  tdsPaise: number;
  state: InvoiceState;
  /** what this client holds back */
  tdsPct: TdsRate;
  /** the invoice a credit note is against */
  against: { id: number; number: string } | null;
  credits: CreditRecord[];
  payments: PaymentRecord[];
  email: EmailState | null;
  /** they say they paid it, and we haven't looked yet (lib/invoices/claim.ts) */
  claim?: { id: number; reference: string; by: string; onIso: string };
  /** the emails since that said it is unpaid, oldest first (./remind.ts); the fixtures have none */
  reminders?: Reminder[];
};

/** The facts of a document that isn't issued yet, from the details as they are now. */
export function factsFor(input: {
  title: string;
  lines: InvoiceLine[];
  note: string;
  poNumber: string;
  dueDays: number;
  number: string | null;
  issuedIso: string;
  business: BusinessDetails;
  billing: BillingDetails;
  /** where it goes when the client has no address of its own for invoices */
  contactEmail: string;
}): SheetFacts {
  const { business: b, billing: c, title, lines, note, poNumber, number, issuedIso } = input;
  return {
    kind: "invoice",
    title,
    number,
    issuedIso,
    dueIso: addDays(issuedIso, input.dueDays),
    from: { tradingAs: b.tradingAs, legalName: b.legalName, phone: b.phone, email: b.email, address: b.address, vendorCode: c.vendorCode },
    to: { name: c.name, email: c.email || input.contactEmail, address: c.address, gstin: c.gstin, poNumber },
    lines,
    tax: [],
    payTo: { bank: b.bank, accountName: b.accountName, account: b.account, ifsc: b.ifsc, upi: b.upi },
    note,
    against: null,
  };
}

/** What it is called on a page: its number, or "Draft" before it has one. */
export const nameOf = (i: Pick<InvoiceRecord, "number">) => i.number ?? "Draft";

/** A typed invoice is called by its first line, cut at a word. */
export function titleFrom(lines: readonly InvoiceLine[]): string {
  const first = lines[0]?.description.trim() ?? "";
  if (first.length <= 60) return first;
  const cut = first.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${space > 30 ? cut.slice(0, space) : cut}…`;
}
