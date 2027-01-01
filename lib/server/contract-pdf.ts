// A project's contract as a PDF: the version that was signed or else the newest, and ?version=2 an older one. Both sides
// download the same document, drawn when asked for. Whoever calls this has checked who is asking.
import { renderToBuffer } from "@react-pdf/renderer";
import { authOrigins } from "@/lib/auth/auth";
import { istDate } from "@/lib/platform/format";
import { ProposalDocument } from "@/lib/platform/pdf/proposal-document";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { pdfAsk, pdfName } from "@/lib/proposals/content";
import type { ProposalRecord } from "@/lib/proposals/load";

export async function contractPdf(record: ProposalRecord | null | undefined, row: Pick<PipelineRow, "id" | "name" | "contact"> | undefined, query: URLSearchParams): Promise<Response> {
  const latest = record?.versions.at(-1);
  if (!record || !row || !latest) return new Response("Not found", { status: 404 });
  const { signed } = record;
  const ask = pdfAsk(query);
  const wanted = query.get("version") ?? String(signed?.version ?? latest.version);
  const shown = record.versions.find((v) => String(v.version) === wanted);
  if (!shown) return new Response("Not found", { status: 404 });
  const newer = signed && signed.version !== shown.version ? `Version ${signed.version}\nwas signed.` : !signed && shown !== latest ? `Version ${latest.version}\nreplaces this one.` : null;
  const pdf = await renderToBuffer(
    ProposalDocument(
      {
        number: record.number,
        version: shown.version,
        sentIso: istDate(new Date(shown.sentAtIso)),
        untilIso: shown.validUntilIso,
        content: shown.content,
        clientName: row.name,
        contactName: row.contact.name,
        from: shown.by.name,
        url: `${authOrigins().baseURL}/c/${row.id}`,
        projects: [],
        closed: newer,
        signed: signed?.version === shown.version ? signed : null,
      },
      ask.look,
    ),
  );
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": pdfName(record.number, shown.version, ask), "Cache-Control": "private, no-store" } });
}
