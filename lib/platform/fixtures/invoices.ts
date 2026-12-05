// Blank's invoicing details and Lumen's invoices, until the database exists (M1). The GSTIN, LUT, bank account
// and UPI ID below are the well-known example values, not Blank's: `sample` is true, so a PDF made from them is
// titled "Sample". Replace them with the real details before an invoice goes to a client.
import { addDays, shortDate } from "@/lib/platform/format";
import type { Issuer } from "@/lib/platform/invoice";
import type { ClientMoney } from "@/lib/platform/money";

export const issuer: Issuer = {
  name: "Blank Interfaces",
  site: "blankinterfaces.com",
  city: "Mumbai",
  state: { code: "27", name: "Maharashtra" },
  gstin: "27ABCDE1234F1Z5",
  lut: { arn: "AD2704260000000", financialYear: "2026-27" },
  bank: { accountName: "Blank Interfaces", account: "50200012345678", ifsc: "HDFC0000001" },
  upi: "blank@hdfcbank",
  sac: "998314",
  sample: true,
};

/** Lumen Clinics: a business in Karnataka, so IGST, and 10% TDS held back on each fee. */
export function lumenMoney(todayIso: string): ClientMoney {
  const on = (days: number) => addDays(todayIso, days);
  return {
    profile: {
      kind: "business",
      legalName: "Lumen Clinics Private Limited",
      address: "Indiranagar, Bengaluru",
      attention: "Dr. Priya Shetty",
      email: "accounts@lumenclinics.in",
      emailBounced: true,
      state: { code: "29", name: "Karnataka" },
      gstin: "29AAACL1234M1Z5",
    },
    invoices: [
      {
        number: "INV-25-26/011",
        title: "Discovery",
        phase: 1,
        issuedIso: on(-40),
        dueIso: on(-33),
        lines: [{ description: `Discovery, phase 1 of 3 of the booking site and patient app, ${shortDate(on(-57))} to ${shortDate(on(-39))}`, amountPaise: 11_600_000 }],
        paid: { onIso: on(-37), receivedPaise: 12_528_000, tdsPaise: 1_160_000 },
      },
      {
        number: "INV-25-26/014",
        title: "Build",
        phase: 2,
        issuedIso: on(-9),
        dueIso: on(-2),
        lines: [{ description: `Build, phase 2 of 3 of the booking site and patient app, ${shortDate(on(-35))} to ${shortDate(on(-3))}`, amountPaise: 16_400_000 }],
      },
    ],
    toInvoice: [{ title: "Launch", amountPaise: 30_000_000, whenIso: on(14), when: "at go-live" }],
    maintenance: {
      startsIso: on(14),
      lines: [
        { name: "Vercel", what: "Hosting", monthlyPaise: 170_000 },
        { name: "PlanetScale", what: "Database, Mumbai region", monthlyPaise: 290_000 },
        { name: "Resend", what: "Email", monthlyPaise: 130_000 },
        { name: "Domain", what: "₹3,600 a year", monthlyPaise: 30_000 },
      ],
    },
  };
}
