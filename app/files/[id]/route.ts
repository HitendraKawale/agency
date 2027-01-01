// GET /files/<id>: a photo, voice note or file someone sent on a project (lib/projects/files.ts), for the crew and for the
// people on that project while it is shared. Only a picture, a PDF or a sound is shown as what it is; anything else is a
// download, so nothing sent here can run as a page of ours.
import { currentViewer } from "@/lib/auth/server";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { loadFile, mayOpen } from "@/lib/projects/files";
import { hasDatabase, run } from "@/lib/server/runtime";

const gone = () => new Response("not found", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await currentViewer();
  if (!hasDatabase() || !viewer || !/^[0-9a-f-]{36}$/.test(id)) return gone();
  const file = await run(loadFile(id));
  if (!file || file.deletedAt) return gone();
  if (viewer.kind === "client") {
    // ours is theirs once it can't be taken back
    const ours = file.clientName === null && (file.messageId === null || Date.now() - file.at.getTime() < UNDO_MS);
    if (ours || !file.sharedAt || !(await run(mayOpen(file.projectId, viewer.email)))) return gone();
  }
  const bytes = new Uint8Array(file.bytes);
  const headers: Record<string, string> = {
    "content-type": file.type,
    "content-disposition": `${file.kind === "file" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "cache-control": "private, max-age=86400",
    "x-content-type-options": "nosniff",
    // Chrome's PDF viewer doesn't open in a sandbox
    ...(file.kind !== "pdf" && { "content-security-policy": "default-src 'none'; sandbox" }),
    "accept-ranges": "bytes",
  };
  // Safari only plays a sound it can ask for in pieces
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "") ?? [];
  if (from !== undefined) {
    const start = Number(from);
    const end = Math.min(to ? Number(to) : bytes.length - 1, bytes.length - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${bytes.length}` } });
    return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${bytes.length}` } });
  }
  return new Response(bytes, { headers });
}
