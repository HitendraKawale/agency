import { requireCrew } from "@/lib/auth/server";
import { contractPdf } from "@/lib/server/contract-pdf";
import { projectContract } from "@/lib/server/contract";
import { hasDatabase } from "@/lib/server/runtime";

// The fixtures' contract as a PDF, for the crew. A stored one is the client's own document, which also knows when it ended
// or the project stopped: /c/<project>/proposal/pdf.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireCrew();
  const { id } = await params;
  const { search, origin } = new URL(request.url);
  if (hasDatabase()) return Response.redirect(`${origin}/c/${encodeURIComponent(id)}/proposal/pdf${search}`, 307);
  const found = await projectContract(id);
  return contractPdf(found?.record, found?.row, new URLSearchParams(search));
}
