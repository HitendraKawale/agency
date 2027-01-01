import { renderToBuffer } from "@react-pdf/renderer";
import { authOrigins } from "@/lib/auth/auth";
import { ProposalDocument } from "@/lib/platform/pdf/proposal-document";
import { pdfAsk, pdfName } from "@/lib/proposals/content";
import { proposalPdf } from "@/lib/proposals/pdf";
import { contractPdf } from "@/lib/server/contract-pdf";
import { fixtureDesk } from "@/lib/server/desk";
import { openProject } from "@/lib/server/portal";

// A sent proposal as a PDF: /c/<project>/proposal/pdf is the version they signed or else the newest, and ?version=2
// an older one. ?look=bw is black on white, and ?save downloads it instead of showing it. Drawn when asked for, from the frozen version. Route handlers skip the layouts, so openProject
// checks here who is asking: a client gets their own shared project only, the crew any.
export async function GET(request: Request, { params }: { params: Promise<{ project: string }> }) {
  const { project: id } = await params;
  const desk = fixtureDesk(id);
  if (desk) return contractPdf(desk.record, desk.row, new URL(request.url).searchParams);
  const { project } = await openProject(id, "/proposal");
  const query = new URL(request.url).searchParams;
  const ask = pdfAsk(query);
  const facts = proposalPdf(project, query.get("version"), authOrigins().baseURL);
  if (!facts) return new Response("Not found", { status: 404 });
  // renderToBuffer wants the <Document> element itself, so the component (which has no hooks) is called directly
  const pdf = await renderToBuffer(ProposalDocument(facts, ask.look));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": pdfName(facts.number, facts.version, ask),
      "Cache-Control": "private, no-store",
    },
  });
}
