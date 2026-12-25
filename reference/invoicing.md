# How agencies invoice, by client

Research for the platform's invoices (Money tab and the PDF), read 5 December 2026. The sources are mostly secondary: tax blogs, payment-provider guides and vendor articles. Rates, thresholds and wording marked "verify" need a check against CBIC, the Income-tax Department, RBI or a CA before an invoice goes out.

## What changes with the client

| Client | GST on the invoice | What the client holds back | Extra on the invoice |
|---|---|---|---|
| Indian business, same state as us | CGST 9% + SGST 9% | TDS under 194J, 10% for professional services, 2% for technical services, on the fee before GST when GST is shown separately (CBDT Circular 23/2017). Threshold verify. | Their GSTIN, place of supply |
| Indian business, another state | IGST 18% | Same TDS as above | Their GSTIN, place of supply |
| Indian individual or unregistered business | GST charged as above, by place of supply | Usually nothing | No GSTIN line |
| Government department or agency | GST as above | TDS under GST (section 51), 2% when one contract's taxable value is over ₹2.5 lakh, plus income-tax TDS | Their purchase order number; payment terms are usually longer |
| Client outside India | None: export of services under a Letter of Undertaking (LUT, form RFD-11, filed once a year), zero-rated. Without an LUT we pay IGST and claim a refund | Nothing | The currency (USD, EUR), an endorsement that the supply is for export under LUT without payment of IGST (exact wording verify), the LUT's ARN, and the RBI purpose code for the remittance (P0802 or P0807 for software services, verify with the bank). The bank issues a FIRA after payment, which backs the zero rating |
| Any client, while Blank is not GST-registered | None: no GST fields at all (the Notion invoice template: "GST fields when we are registered"). The services threshold for registration is ₹20 lakh a year (verify) | As above for TDS | Nothing |

A foreign client only counts as an export when all five section 2(6) IGST conditions hold. An invoice addressed abroad for a service an Indian company actually receives is not an export.

## How the money is split

Agencies mix these. The project's sign-off says which apply.

- **Per phase (milestone billing).** One invoice per approved phase, or once at the end (Notion step 9). This is our default for project work.
- **Advance or deposit.** Many studios take 20 to 50% before work starts. For services, GST is due when an advance is received, so the advance gets a receipt voucher showing the tax, and the phase invoice later adjusts it (verify the exact documents).
- **Retainer.** A fixed monthly amount, billed monthly. Maintenance (Notion step 8) is billed this way: infrastructure costs line by line each month.
- **Changes after acceptance.** Priced before work starts (Notion step 7). Each one is its own line, or its own invoice.
- **Time and materials.** For open-ended or out-of-scope work, billed by the hour.

## Documents

- **Proforma invoice.** A quote for approval. It is not a tax invoice, does not create a GST liability, and the client cannot claim input credit on it.
- **Tax invoice.** Issued at supply. Carries our GSTIN, the client's GSTIN if they have one, SAC code (998314 for IT design and development services, verify), taxable value, tax split, place of supply, and a number from one consecutive series per financial year (ours: INV-25-26/014).
- **Receipt voucher.** For an advance.
- **Credit note.** Reduces an issued invoice.
- **E-invoicing (IRN and QR code from the Invoice Registration Portal)** applies only from ₹5 crore annual turnover. A QR code we draw ourselves does not count. Not needed now.

## What is built (25 Dec 2026)

Blank isn't registered for GST, so real invoices charge none and say "Supplier is not registered under GST. This is not a tax invoice." Tax invoices, receipt vouchers, exports and government buyers above are for when that changes. TDS is a rate set per client, with no default and no section number: since 1 April 2026 the Income Tax Act 2025 replaced 194C and 194J with rows of section 393, and Form 26AS with Form 168. The rate for each client is for a CA to confirm.

## What this means for the build

- An invoice is computed from the client's type and location: the tax lines (CGST and SGST, IGST, zero-rated under LUT, or none), the TDS we expect to be held back, and so the amount we expect to receive. This calculation gets unit tests, like the money formatting.
- The Money tab shows invoiced, paid, and TDS held back (the client files it and we claim it), so "paid" matches the bank.
- The PDF lays out the fields per client type: GSTIN lines only when they apply, the LUT endorsement and purpose code for exports, the PO number for government.

## Sources

- Export invoices under LUT: [echai.ventures](https://echai.ventures/startingup/export-of-services/what-must-an-invoice-for-export-of-services-under-lut-say), [Razorpay](https://razorpay.com/blog/conditions-for-export-of-services-under-gst/), [Tally on SaaS exports](https://tallysolutions.com/gst/gst-software-saas-exports-international-clients/)
- TDS on professional fees and the GST component: [ClearTax](https://cleartax.in/s/no-tds-on-gst), [Income Tax Department, 194J](https://www.incometaxindia.gov.in/w/section-194j-1), [PKC on GST for professional services](https://www.pkcindia.com/blog/gst-for-professional-services/)
- TDS under GST for government buyers: [CBIC flier](https://cbic-gst.gov.in/hindi/pdf/e-version-gst-fliers/eflier-TDS-mechanism21062017.pdf), [Masters India](https://www.mastersindia.co/blog/gst-tds-guide-rules-section-51/)
- E-invoicing threshold: [Tally](https://tallysolutions.com/gst/e-invoicing-threshold/)
- Purpose codes and FIRA: [Razorpay on P0802](https://razorpay.com/blog/p0802-purpose-code-guide/), [Razorpay on P0807](https://razorpay.com/blog/p0807-purpose-code-software-exports/), [Stripe India exports](https://docs.stripe.com/india-accept-international-payments)
- Billing models: [Teamwork](https://www.teamwork.com/blog/how-to-choose-a-billing-model/), [AIA, charging for services](https://www.aia.org/resource-center/charging-services), [ClickUp on milestone billing](https://clickup.com/blog/milestone-billing/)
