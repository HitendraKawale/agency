import { issuer } from "@/lib/platform/fixtures/invoices";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { platformHidden } from "@/lib/platform/gate";
import { invoicePdfResponse } from "@/lib/platform/pdf/invoice-response";

// The client's copy of an invoice, the same PDF the crew sends: /c/lumen-clinics/invoices/INV-25-26-014.
export async function GET(request: Request, { params }: { params: Promise<{ project: string; invoice: string }> }) {
  if (platformHidden) return new Response("Not found", { status: 404 });
  const { project, invoice } = await params;
  return invoicePdfResponse(clientProject(project, new URL(request.url).searchParams.get("today"))?.overview.money, invoice, issuer);
}
