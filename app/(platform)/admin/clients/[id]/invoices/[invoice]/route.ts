import { clientFixture } from "@/lib/platform/fixtures/client";
import { issuer } from "@/lib/platform/fixtures/invoices";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { pinnedToday } from "@/lib/platform/fixtures/portal";
import { platformHidden } from "@/lib/platform/gate";
import { invoicePdfResponse } from "@/lib/platform/pdf/invoice-response";

// One invoice as a PDF file: /admin/clients/lumen-clinics/invoices/INV-25-26-014. In development, ?today=2026-12-02
// pins the fixture's dates like the page does.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; invoice: string }> }) {
  if (platformHidden) return new Response("Not found", { status: 404 });
  const { id, invoice } = await params;
  const data = pipelineFixture(pinnedToday(new URL(request.url).searchParams.get("today")));
  const row = data.rows.find((r) => r.id === id);
  return invoicePdfResponse(row && clientFixture(row, data.todayIso).money, invoice, issuer);
}
