// Whether Blank adds GST. It isn't registered, so it can't charge any (reference/invoicing.md). When it is, this
// is the one line to change for proposals and the Pipeline. The fixtures' sample issuer
// (lib/platform/fixtures/invoices.ts) has a GSTIN of its own, for drawing a tax invoice.
export const gstRegistered = false;

/** Beside an amount in /admin. */
export const gstWord = gstRegistered ? "+ GST" : "no GST";

/** The line under a price the client reads. */
export const gstLine = gstRegistered ? "GST is added at 18%." : "No GST is added. Blank is not registered under GST yet.";

/** The same, at the end of a longer note. */
export const gstShort = gstRegistered ? "GST is added at 18%." : "No GST is added.";
