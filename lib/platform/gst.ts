// The GST on an invoice, from who the client is (reference/invoicing.md): CGST and SGST inside Blank's state, IGST
// across states, nothing on an export under a Letter of Undertaking, and none at all while Blank isn't registered
// (lib/platform/tax.ts), which is every real invoice today. The fixtures' sample issuer is registered, so its invoices
// use this. Money is integer paise.
export type State = { code: string; name: string };

export type Issuer = {
  city: string;
  state: State;
  /** null while not registered */
  gstin: string | null;
  /** the Letter of Undertaking for exports this financial year, so exports go out without IGST */
  lut: { arn: string } | null;
};

/** `state` is null for a client outside India. */
export type Buyer = { state: State | null };

export type TaxLine = { label: string; paise: number };

const pct = (paise: number, rate: number) => Math.round((paise * rate) / 100);

export function gstOn(paise: number, buyer: Buyer, issuer: Issuer): TaxLine[] {
  if (!issuer.gstin || (!buyer.state && issuer.lut)) return [];
  if (buyer.state?.code === issuer.state.code) return [{ label: "CGST 9%", paise: pct(paise, 9) }, { label: "SGST 9%", paise: pct(paise, 9) }];
  return [{ label: "IGST 18%", paise: pct(paise, 18) }];
}

/** The same in words for the Money tab, and why. */
export function gstWords(buyer: Buyer, issuer: Issuer): { word: string; why: string } {
  if (!issuer.gstin) return { word: "No GST", why: "Blank isn't GST-registered" };
  if (!buyer.state) return issuer.lut ? { word: "None, export under LUT", why: `ARN ${issuer.lut.arn}` } : { word: "IGST 18%", why: "Refunded after export" };
  return buyer.state.code === issuer.state.code ? { word: "CGST 9% and SGST 9%", why: `Inside ${buyer.state.name}` } : { word: "IGST 18%", why: `${issuer.city} to ${buyer.state.name}` };
}
