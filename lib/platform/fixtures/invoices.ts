// Lumen's invoices and Blank's details for the fixtures. The account, IFSC, UPI ID and GSTINs are the well-known example
// values, not Blank's: the real ones are typed in Settings and live in the database only. Every sheet drawn from these
// says it is a sample.
import type { ProjectInvoices } from "@/lib/invoices/load";
import type { BillingDetails, BusinessDetails } from "@/lib/invoices/details";
import { factsFor, type InvoiceRecord, type PaymentRecord } from "@/lib/invoices/record";
import { factsTotal } from "@/lib/invoices/sheet";
import { stateOf } from "@/lib/invoices/status";
import { addDays, shortDate } from "@/lib/platform/format";
import { gstOn, gstWords, type Buyer, type Issuer } from "@/lib/platform/gst";
import type { ClientMoney } from "@/lib/platform/money";

const issuer: Issuer = { city: "Mumbai", state: { code: "27", name: "Maharashtra" }, gstin: "27ABCDE1234F1Z5", lut: { arn: "AD2704260000000" } };
const buyer: Buyer = { state: { code: "29", name: "Karnataka" } };

const business: BusinessDetails = {
  legalName: "Example Studio LLP",
  tradingAs: "Blank",
  address: "12 Sample Street, Mumbai 400001",
  phone: "+91 90000 00000",
  email: "billing@example.com",
  accountName: "Example Studio LLP",
  bank: "HDFC Bank, Sample Branch",
  account: "50200012345678",
  ifsc: "HDFC0000001",
  upi: "sample@hdfcbank",
  dueDays: 7,
};
const billing: BillingDetails = { name: "Lumen Clinics Private Limited", address: "Indiranagar, Bengaluru", email: "accounts@lumenclinics.in", gstin: "29AAACL1234M1Z5", vendorCode: "", tdsPct: 10 };
const project: InvoiceRecord["project"] = { id: "lumen-clinics", clientId: "lumen-clinics", clientName: "Lumen Clinics", contactName: "Dr. Priya Shetty", contactEmail: "priya@lumenclinics.in" };
const aryan = { name: "Aryan", initials: "AK" };

export const withGst = (paise: number) => paise + gstOn(paise, buyer, issuer).reduce((sum, t) => sum + t.paise, 0);

function issued(i: { id: number; number: string; title: string; description: string; feePaise: number; issuedIso: string; todayIso: string; payments: PaymentRecord[] }): InvoiceRecord {
  const { id, number, title, issuedIso } = i;
  const lines = [{ description: i.description, amountPaise: i.feePaise }];
  const facts = { ...factsFor({ title, lines, note: "", poNumber: "", dueDays: business.dueDays, number, issuedIso, business, billing, contactEmail: project.contactEmail }), tax: gstOn(i.feePaise, buyer, issuer), sample: true as const };
  const settled = {
    totalPaise: factsTotal(facts),
    creditedPaise: 0,
    receivedPaise: i.payments.reduce((sum, p) => sum + p.receivedPaise, 0),
    tdsPaise: i.payments.reduce((sum, p) => sum + p.tdsPaise, 0),
  };
  return {
    id,
    kind: "invoice",
    project,
    number,
    title,
    paymentId: title.toLowerCase(),
    dueDays: business.dueDays,
    rev: 1,
    facts,
    createdIso: issuedIso,
    createdBy: aryan,
    issuedIso,
    issuedBy: aryan,
    dueIso: facts.dueIso,
    ...settled,
    state: stateOf({ ...settled, dueIso: facts.dueIso }, i.todayIso),
    tdsPct: billing.tdsPct,
    against: null,
    credits: [],
    payments: i.payments,
    email: "sent",
  };
}

/** Lumen Clinics' two invoices, newest first: a business in Karnataka, so IGST, and 10% TDS held back on each fee. */
export function lumenInvoices(todayIso: string): InvoiceRecord[] {
  const on = (days: number) => addDays(todayIso, days);
  const line = (phase: string, n: number, from: number, to: number) => `${phase}, phase ${n} of 3 of the booking site and patient app, ${shortDate(on(from))} to ${shortDate(on(to))}`;
  const paid: PaymentRecord = { id: 1, receivedPaise: 12_528_000, tdsPaise: 1_160_000, onIso: on(-37), method: "NEFT", reference: "HDFCN26000000001", by: aryan, atIso: `${on(-37)}T06:00:00Z`, receipt: "sent" };
  return [
    issued({ id: 14, number: "INV-25-26/014", title: "Build", description: line("Build", 2, -35, -3), feePaise: 16_400_000, issuedIso: on(-9), todayIso, payments: [] }),
    issued({ id: 11, number: "INV-25-26/011", title: "Discovery", description: line("Discovery", 1, -57, -39), feePaise: 11_600_000, issuedIso: on(-40), todayIso, payments: [paid] }),
  ];
}

const launch = { title: "Launch", label: "at go-live", amountPaise: withGst(30_000_000), monthly: false };

export function lumenMoney(todayIso: string): ClientMoney {
  const startsIso = addDays(todayIso, 14);
  const lines = [
    { name: "Vercel", what: "Hosting", monthlyPaise: 170_000 },
    { name: "PlanetScale", what: "Database, Mumbai region", monthlyPaise: 290_000 },
    { name: "Resend", what: "Email", monthlyPaise: 130_000 },
    { name: "Domain", what: "₹3,600 a year", monthlyPaise: 30_000 },
  ];
  const monthly = lines.reduce((sum, l) => sum + l.monthlyPaise, 0);
  return {
    invoices: lumenInvoices(todayIso),
    toInvoice: [{ ...launch, whenIso: startsIso }],
    tax: gstWords(buyer, issuer),
    maintenance: { startsIso, lines, taxPaise: withGst(monthly) - monthly },
  };
}

/** Everything around one of Lumen's invoices, for its page in /admin and the client's Invoices page. */
export const lumenBooks = (todayIso: string): ProjectInvoices => ({
  invoices: lumenInvoices(todayIso),
  toBill: { id: project.id, name: project.clientName, summary: "Booking site and patient app", clientId: project.clientId, clientName: project.clientName, contactEmail: project.contactEmail, proposal: "LC-02", billables: [{ ...launch, paymentId: "launch", description: "Launch", note: "" }], poNumber: "" },
  agreed: null,
  business: { details: business, rev: 1, start: { year: null, seq: 1 } },
  billing: { details: billing, rev: 1 },
  next: { invoice: "INV-25-26/015", credit: "CN-25-26/001" },
  todayIso,
});
