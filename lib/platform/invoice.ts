// Invoices, computed from who the client is (reference/invoicing.md). The tax on an invoice depends on whether
// Blank is GST-registered, whether the client is in India, and whether they are in Blank's state: CGST and SGST
// inside the state, IGST across states, nothing on an export under a Letter of Undertaking. What the client holds
// back as TDS depends on what kind of client they are. Money is integer paise, as everywhere on the platform.

/** Who issues the invoice. `sample` marks fixture details, so a PDF made from them says so. */
export type Issuer = {
  name: string;
  site: string;
  city: string;
  state: { code: string; name: string };
  /** null until Blank is registered; an unregistered supplier charges no GST */
  gstin: string | null;
  /** the Letter of Undertaking for exports this financial year, so exports go out without IGST */
  lut: { arn: string; financialYear: string } | null;
  bank: { accountName: string; account: string; ifsc: string };
  upi: string;
  /** SAC for IT design and development services (verify with the CA, reference/invoicing.md) */
  sac: string;
  sample: boolean;
};

export type ClientKind = "business" | "individual" | "government" | "international";

/** The client as an invoice names them. India-only fields are absent for an international client. */
export type BillingProfile = {
  kind: ClientKind;
  legalName: string;
  address: string;
  /** the person the invoice is for */
  attention: string;
  /** where invoices are emailed, and whether the last email there bounced */
  email?: string;
  emailBounced?: boolean;
  state?: { code: string; name: string };
  gstin?: string;
  country?: string;
  /** government clients quote their purchase order */
  poNumber?: string;
};

export type InvoiceLine = { description: string; amountPaise: number };

export type Invoice = {
  number: string;
  /** what it bills, in a word: the phase, "Maintenance, January", "Change: Hindi" */
  title: string;
  /** the proposal phase it bills, when it bills one */
  phase?: number;
  issuedIso: string;
  dueIso: string;
  lines: InvoiceLine[];
  /** set once the money is in: what reached the bank, and the TDS the client held back for it */
  paid?: { onIso: string; receivedPaise: number; tdsPaise: number };
};

export type TaxLine = { label: string; paise: number };

export type InvoiceTotals = {
  taxablePaise: number;
  tax: TaxLine[];
  totalPaise: number;
  /** "Karnataka (29)" for a client in India */
  placeOfSupply?: string;
  /** the export line an LUT invoice must carry */
  endorsement?: string;
  /** what the client is expected to hold back, and why */
  tds: { paise: number; note: string } | null;
};

const pct = (paise: number, rate: number) => Math.round((paise * rate) / 100);

/** Section 194J TDS on professional fees (verify the rate and threshold, reference/invoicing.md). */
export const professionalTds = 10;
/** TDS under GST section 51, for government buyers once one contract's taxable value is over ₹2.5 lakh. */
const gstTds = { rate: 2, abovePaise: 25_000_000 };

export function invoiceTotals(invoice: Invoice, client: BillingProfile, issuer: Issuer): InvoiceTotals {
  const taxablePaise = invoice.lines.reduce((sum, l) => sum + l.amountPaise, 0);
  const tax: TaxLine[] = [];
  let placeOfSupply: string | undefined;
  let endorsement: string | undefined;

  if (client.kind === "international") {
    if (issuer.gstin && issuer.lut) {
      endorsement = `Supply meant for export under LUT ${issuer.lut.arn} without payment of IGST`;
    } else if (issuer.gstin) {
      tax.push({ label: "IGST 18%", paise: pct(taxablePaise, 18) });
    }
  } else if (issuer.gstin) {
    const state = client.state ?? issuer.state;
    placeOfSupply = `${state.name} (${state.code})`;
    if (state.code === issuer.state.code) {
      tax.push({ label: "CGST 9%", paise: pct(taxablePaise, 9) }, { label: "SGST 9%", paise: pct(taxablePaise, 9) });
    } else {
      tax.push({ label: "IGST 18%", paise: pct(taxablePaise, 18) });
    }
  }

  let tds: InvoiceTotals["tds"] = null;
  if (client.kind === "business" || client.kind === "government") {
    let paise = pct(taxablePaise, professionalTds);
    let note = `${professionalTds}% under section 194J, on the fee before GST`;
    if (client.kind === "government" && issuer.gstin && taxablePaise > gstTds.abovePaise) {
      paise += pct(taxablePaise, gstTds.rate);
      note += `, and ${gstTds.rate}% TDS under GST`;
    }
    tds = { paise, note };
  }

  const totalPaise = taxablePaise + tax.reduce((sum, t) => sum + t.paise, 0);
  return { taxablePaise, tax, totalPaise, placeOfSupply, endorsement, tds };
}

export type InvoiceStatus = "paid" | "issued" | "overdue";

export function invoiceStatus(invoice: Invoice, todayIso: string): InvoiceStatus {
  if (invoice.paid) return "paid";
  return invoice.dueIso < todayIso ? "overdue" : "issued";
}

/** The number as a URL segment: INV-25-26/014 is INV-25-26-014. */
export function invoiceSlug(number: string): string {
  return number.replaceAll("/", "-");
}

const ones = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ones[n] ?? "";
  const t = tens[Math.floor(n / 10)] ?? "";
  return n % 10 ? `${t}-${ones[n % 10]}` : t;
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (!h) return belowHundred(rest);
  return rest ? `${ones[h]} hundred and ${belowHundred(rest)}` : `${ones[h]} hundred`;
}

/**
 * Rupees in words, the Indian way (lakh and crore): 19352000 paise is "One lakh ninety-three thousand five
 * hundred and twenty rupees". Paise are added when there are some.
 */
export function rupeesInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${belowThousand(crore)} crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} thousand`);
  if (rest) parts.push(belowThousand(rest));
  let words = `${parts.join(" ") || "zero"} ${rupees === 1 ? "rupee" : "rupees"}`;
  if (p) words += ` and ${belowHundred(p)} paise`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
