// An invoice's file as a response, opened in the browser and saved as INV-26-27-004.pdf.
export function pdfResponse(pdf: Buffer | null, name: string): Response {
  if (!pdf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
