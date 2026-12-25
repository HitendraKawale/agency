import { requirePrices } from "@/lib/auth/server";
import { loadPdf } from "@/lib/invoices/load";
import { slugOf } from "@/lib/invoices/number";
import { drawInvoice } from "@/lib/platform/pdf/invoice-document";
import { pdfResponse } from "@/lib/platform/pdf/invoice-response";
import { invoiceBooks } from "@/lib/server/invoices";
import { run } from "@/lib/server/runtime";

// An invoice's PDF for the crew: /admin/invoices/12/pdf. Once issued it is the stored file the client got; a draft is
// drawn as it would go out now, with "Draft" where its number will be. The fixtures are always drawn.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requirePrices(); // route handlers skip the /admin layout
  const { id } = await params;
  const found = await invoiceBooks(id, new URL(request.url).searchParams.get("today") ?? undefined);
  if (!found) return pdfResponse(null, "");
  const { invoice: i, books } = found;
  const name = i.number ? slugOf(i.number) : `Draft ${i.project.clientName}`.replace(/[^\w -]/g, "");
  const pdf = i.number && books.live ? await run(loadPdf(i.project.id, i.number)) : await drawInvoice(i.facts, new Date());
  return pdfResponse(pdf, name);
}
