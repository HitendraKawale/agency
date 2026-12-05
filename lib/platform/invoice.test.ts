import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { invoiceStatus, invoiceTotals, rupeesInWords, type BillingProfile, type Invoice, type Issuer } from "./invoice";

const issuer: Issuer = {
  name: "Blank Interfaces",
  site: "blankinterfaces.com",
  city: "Mumbai",
  state: { code: "27", name: "Maharashtra" },
  gstin: "27ABCDE1234F1Z5",
  lut: { arn: "AD270000000000X", financialYear: "2026-27" },
  bank: { accountName: "Blank Interfaces", account: "0", ifsc: "X" },
  upi: "x@y",
  sac: "998314",
  sample: true,
};
const invoice = (amountPaise: number): Invoice => ({
  number: "INV-25-26/014",
  title: "Build",
  issuedIso: "2026-11-23",
  dueIso: "2026-11-30",
  lines: [{ description: "Build", amountPaise }],
});
const client = (kind: BillingProfile["kind"], state?: BillingProfile["state"]): BillingProfile => ({
  kind,
  legalName: "Client",
  address: "Somewhere",
  attention: "Someone",
  state,
});
const karnataka = { code: "29", name: "Karnataka" };
const maharashtra = { code: "27", name: "Maharashtra" };

describe("invoiceTotals", () => {
  it("charges IGST to a business in another state, and expects 10% TDS on the fee before GST", () => {
    const t = invoiceTotals(invoice(16_400_000), client("business", karnataka), issuer);
    assert.deepEqual(t.tax, [{ label: "IGST 18%", paise: 2_952_000 }]);
    assert.equal(t.totalPaise, 19_352_000);
    assert.equal(t.placeOfSupply, "Karnataka (29)");
    assert.equal(t.tds?.paise, 1_640_000);
  });
  it("splits CGST and SGST inside Maharashtra", () => {
    const t = invoiceTotals(invoice(10_000_000), client("business", maharashtra), issuer);
    assert.deepEqual(
      t.tax.map((x) => x.label),
      ["CGST 9%", "SGST 9%"],
    );
    assert.equal(t.totalPaise, 11_800_000);
  });
  it("sends an export under the LUT with no tax and the endorsement", () => {
    const t = invoiceTotals(invoice(10_000_000), client("international"), issuer);
    assert.deepEqual(t.tax, []);
    assert.equal(t.totalPaise, 10_000_000);
    assert.match(t.endorsement ?? "", /without payment of IGST/);
    assert.equal(t.tds, null);
  });
  it("adds 2% TDS under GST for a government contract over ₹2.5 lakh", () => {
    assert.equal(invoiceTotals(invoice(30_000_000), client("government", maharashtra), issuer).tds?.paise, 3_600_000);
    assert.equal(invoiceTotals(invoice(20_000_000), client("government", maharashtra), issuer).tds?.paise, 2_000_000);
  });
  it("charges no GST while Blank is not registered", () => {
    const t = invoiceTotals(invoice(10_000_000), client("individual", karnataka), { ...issuer, gstin: null });
    assert.deepEqual(t.tax, []);
    assert.equal(t.placeOfSupply, undefined);
    assert.equal(t.tds, null);
  });
});

describe("invoiceStatus", () => {
  it("is overdue after the due date until it is paid", () => {
    assert.equal(invoiceStatus(invoice(1), "2026-11-30"), "issued");
    assert.equal(invoiceStatus(invoice(1), "2026-12-02"), "overdue");
    assert.equal(invoiceStatus({ ...invoice(1), paid: { onIso: "2026-12-01", receivedPaise: 1, tdsPaise: 0 } }, "2026-12-02"), "paid");
  });
});

describe("rupeesInWords", () => {
  it("counts in lakhs and crores", () => {
    assert.equal(rupeesInWords(19_352_000), "One lakh ninety-three thousand five hundred and twenty rupees");
    assert.equal(rupeesInWords(1_234_567_800), "One crore twenty-three lakh forty-five thousand six hundred and seventy-eight rupees");
    assert.equal(rupeesInWords(100), "One rupee");
    assert.equal(rupeesInWords(1_050), "Ten rupees and fifty paise");
  });
});
