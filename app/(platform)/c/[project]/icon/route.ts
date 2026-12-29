// POST /c/<project>/icon: the client sets their project's icon from /c (R10): an upload, their site's, or remove. Only the
// project's own contact may, while it is shared with them (lib/icons/write.ts checks); the crew looking as the client may not.
import { currentViewer } from "@/lib/auth/server";
import { answerIconChange } from "@/lib/icons/form";
import { hasDatabase } from "@/lib/server/runtime";

export async function POST(request: Request, { params }: { params: Promise<{ project: string }> }) {
  const viewer = await currentViewer();
  if (!hasDatabase() || viewer?.kind !== "client") return Response.json({ error: "Only the client can change this here." }, { status: 403 });
  const { project } = await params;
  return answerIconChange(request, project, { kind: "client", email: viewer.email, name: viewer.name });
}
