import { renderToBuffer } from "@react-pdf/renderer";
import { invoiceSlug, type Issuer } from "@/lib/platform/invoice";
import type { ClientMoney } from "@/lib/platform/money";
import { InvoiceDocument } from "./invoice-document";

/** One invoice as a PDF response, opened in the browser and saved as INV-25-26-014.pdf. 404 when it is not there. */
export async function invoicePdfResponse(money: ClientMoney | undefined, slug: string, issuer: Issuer): Promise<Response> {
  const invoice = money?.invoices.find((i) => invoiceSlug(i.number) === slug);
  if (!money || !invoice) return new Response("Not found", { status: 404 });
  // renderToBuffer wants the <Document> element itself, so the component (which has no hooks) is called directly
  const pdf = await renderToBuffer(InvoiceDocument({ invoice, client: money.profile, issuer }));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${slug}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
