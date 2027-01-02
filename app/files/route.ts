// POST /files?project=<id>: one photo, voice note or file, before the message it goes with (lib/projects/files.ts). Answers
// with its id. The crew who may write to clients or keep a resource, and the people on the project while it is shared.
import { currentViewer } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { MAX_FILE_BYTES, TOO_BIG } from "@/lib/projects/file-limits";
import { keepFile, type Sender } from "@/lib/projects/files";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, saved } from "@/lib/server/saved";

const no = (message: string, status: number) => Response.json({ ok: false, message }, { status });

const numbers = (v: FormDataEntryValue | null): number[] | null => {
  if (typeof v !== "string" || v.length > 4000) return null;
  const all = v.split(",").map(Number);
  return all.every(Number.isFinite) ? all : null;
};

export async function POST(request: Request) {
  // a form on another site could post here with someone's cookie
  const origin = request.headers.get("origin");
  if (origin && URL.canParse(origin) && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) return no("Didn't upload. Try again.", 403);
  const viewer = await currentViewer();
  const projectId = new URL(request.url).searchParams.get("project");
  if (!hasDatabase() || !viewer || !projectId) return no("Sign in again to send files.", 401);
  if (viewer.kind === "crew" && !may(viewer, "clients") && !may(viewer, "projects")) return no(NOT_YOURS, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 20_000) return no(TOO_BIG, 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return no("Didn't upload. Try again.", 400);
  const seconds = Number(form?.get("seconds"));
  const from: Sender = viewer.kind === "crew" ? { kind: "crew", by: viewer } : { kind: "client", email: viewer.email };
  const result = await run(
    saved(keepFile({ projectId, from, file: { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()), seconds: form?.get("seconds") && Number.isFinite(seconds) ? seconds : null, peaks: numbers(form?.get("peaks") ?? null) } }), { refused: (reason) => reason }),
  );
  return result.ok ? Response.json({ ok: true, id: result.id }) : no(result.message, 400);
}
