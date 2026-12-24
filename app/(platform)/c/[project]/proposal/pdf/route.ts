import { renderToBuffer } from "@react-pdf/renderer";
import { authOrigins } from "@/lib/auth/auth";
import { ProposalDocument } from "@/lib/platform/pdf/proposal-document";
import { proposalPdf } from "@/lib/proposals/pdf";
import { openProject } from "@/lib/server/portal";

// A sent proposal as a PDF: /c/<project>/proposal/pdf is the version they signed or else the newest, and ?version=2
// an older one. Drawn when asked for, from the frozen version. Route handlers skip the layouts, so openProject
// checks here who is asking: a client gets their own shared project only, the crew any.
export async function GET(request: Request, { params }: { params: Promise<{ project: string }> }) {
  const { project: id } = await params;
  const { project } = await openProject(id, "/proposal");
  const facts = proposalPdf(project, new URL(request.url).searchParams.get("version"), authOrigins().baseURL);
  if (!facts) return new Response("Not found", { status: 404 });
  // renderToBuffer wants the <Document> element itself, so the component (which has no hooks) is called directly
  const pdf = await renderToBuffer(ProposalDocument(facts));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${facts.number}-v${facts.version}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
