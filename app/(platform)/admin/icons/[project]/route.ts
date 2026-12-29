// POST /admin/icons/<project>: the crew sets a project's icon from the Client page's breadcrumb (R9): an upload, a site to
// fetch from, or remove. Route handlers skip the layouts, so the ability is checked here (lib/icons/write.ts writes the audit row).
import { allowed } from "@/lib/auth/server";
import { answerIconChange } from "@/lib/icons/form";
import { hasDatabase } from "@/lib/server/runtime";

export async function POST(request: Request, { params }: { params: Promise<{ project: string }> }) {
  if (!hasDatabase()) return Response.json({ error: "The fixtures can't be changed." }, { status: 400 });
  const me = await allowed("projects");
  if (!me) return Response.json({ error: "Changing projects is switched off for you." }, { status: 403 });
  const { project } = await params;
  return answerIconChange(request, project, { kind: "crew", editor: { id: me.id, name: me.name, initials: me.initials } });
}
