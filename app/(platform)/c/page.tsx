import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth/server";
import { viewerProject } from "@/lib/platform/fixtures/portal";
import { portalFixtures } from "@/lib/platform/gate";

// /c opens the signed-in client's project: the one shared with them most recently. The crew has no project of its
// own here and goes back to the Pipeline. On the fixtures (development) it is Priya at Lumen's.
export default async function Portal({ searchParams }: { searchParams: Promise<{ today?: string }> }) {
  const { today } = await searchParams;
  if (portalFixtures(today)) redirect(`/c/${viewerProject}${today ? `?today=${today}` : ""}`);
  const me = await requireViewer("/c");
  if (me.kind === "crew") redirect("/admin/pipeline");
  const [newest] = me.projectIds;
  redirect(newest ? `/c/${newest}` : "/sign-in");
}
