import { loadPdf } from "@/lib/invoices/load";
import { numberFrom, slugOf } from "@/lib/invoices/number";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { portalFixtures } from "@/lib/platform/gate";
import { drawInvoice } from "@/lib/platform/pdf/invoice-document";
import { pdfResponse } from "@/lib/platform/pdf/invoice-response";
import { openProject } from "@/lib/server/portal";
import { run } from "@/lib/server/runtime";

// The client's copy of an invoice or a credit note: /c/<project>/invoices/INV-26-27-004, the file that was emailed. It is
// theirs once it is issued; a draft has no number, so there is no link that finds one. In development the fixtures are drawn.
export async function GET(request: Request, { params }: { params: Promise<{ project: string; invoice: string }> }) {
  const { project: id, invoice: slug } = await params;
  const today = new URL(request.url).searchParams.get("today");
  if (portalFixtures(today)) {
    const found = clientProject(id, today)?.overview.money?.invoices.find((i) => i.number && slugOf(i.number) === slug);
    return pdfResponse(found ? await drawInvoice(found.facts, new Date()) : null, slug);
  }
  const { project } = await openProject(id, `/invoices/${slug}`);
  return pdfResponse(await run(loadPdf(project.id, numberFrom(slug))), slug);
}
