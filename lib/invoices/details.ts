// The two sets of details an invoice needs besides its lines: ours, typed in Settings, and who pays, typed on the
// client. The forms and the server check them with the same rules. A field can be empty while it isn't known yet;
// what an invoice can't go without is `missingFrom` in ./sheet.ts.
import { Schema } from "effect";
import { cut, EMAIL } from "@/lib/requests/body";
import { knownRates } from "./status";

const whole = (min: number, max: number) => Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: min, maximum: max }));

const businessFields = {
  legalName: cut(120),
  tradingAs: cut(60),
  address: cut(300),
  phone: cut(30),
  email: cut(120),
  accountName: cut(120),
  bank: cut(80),
  account: cut(24),
  ifsc: cut(11),
  upi: cut(80),
  dueDays: whole(0, 90),
};
const billingFields = {
  name: cut(120),
  address: cut(300),
  /** "" sends to their contact */
  email: cut(120),
  gstin: cut(15),
  vendorCode: cut(40),
  tdsPct: Schema.NullOr(Schema.Literals(knownRates)),
};

export type BusinessDetails = Schema.Struct.Type<typeof businessFields>;
export type BillingDetails = Schema.Struct.Type<typeof billingFields>;
export type Wrong<T> = Partial<Record<keyof T, string>>;

/** What is wrong with a field that has something in it, for the form to say beside it. */
export const wrongBusiness = (d: BusinessDetails): Wrong<BusinessDetails> => ({
  ...(d.email && !EMAIL.test(d.email) && { email: "That isn't an email address" }),
  ...(d.account && !/^\d{6,20}$/.test(d.account) && { account: "An account number is 6 to 20 digits" }),
  ...(d.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(d.ifsc) && { ifsc: "An IFSC is 11 characters, like HDFC0000001" }),
  ...(d.upi && !/^[\w.-]+@[\w.-]+$/.test(d.upi) && { upi: "A UPI ID looks like name@bank" }),
});
export const wrongBilling = (d: BillingDetails): Wrong<BillingDetails> => ({
  ...(d.email && !EMAIL.test(d.email) && { email: "That isn't an email address" }),
  ...(d.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(d.gstin) && { gstin: "A GSTIN is 15 characters, like 29AAACL1234M1Z5" }),
});

/** Spaces and small letters are how people type these; neither is part of the code. The forms send them tidied. */
const code = (s: string) => s.replace(/\s+/g, "").toUpperCase();
export const tidyBusiness = (d: BusinessDetails): BusinessDetails => ({ ...d, account: d.account.replace(/[\s-]+/g, ""), ifsc: code(d.ifsc), upi: d.upi.trim() });
export const tidyBilling = (d: BillingDetails): BillingDetails => ({ ...d, gstin: code(d.gstin) });

const none = (wrong: object) => Object.keys(wrong).length === 0;
export const BusinessDetails = Schema.Struct(businessFields).check(Schema.makeFilter((d) => (none(wrongBusiness(d)) ? undefined : "a field is wrong")));
export const BillingDetails = Schema.Struct(billingFields).check(Schema.makeFilter((d) => (none(wrongBilling(d)) ? undefined : "a field is wrong")));

export const noBusiness: BusinessDetails = { legalName: "", tradingAs: "Blank", address: "", phone: "", email: "", accountName: "", bank: "", account: "", ifsc: "", upi: "", dueDays: 7 };
export const noBilling: BillingDetails = { name: "", address: "", email: "", gstin: "", vendorCode: "", tdsPct: null };

/** One line of an invoice, as it is typed. */
export const Line = Schema.Struct({ description: cut(200), amountPaise: whole(1, 1_000_000_000_00) }).check(Schema.makeFilter((l) => (l.description ? undefined : "a line needs words")));
export const Lines = Schema.Array(Line).check(Schema.isMinLength(1), Schema.isMaxLength(8));
export const MAX_INVOICE_NOTE = 600;
export const MAX_REASON = 300;
