import { redirect } from "next/navigation";
import { Home } from "@/components/platform/portal/home";
import { requireViewer } from "@/lib/auth/server";
import { viewerProject } from "@/lib/platform/fixtures/portal";
import { portalFixtures } from "@/lib/platform/gate";
import { homeFor } from "@/lib/server/home";

// /c is the home of a client or referrer (Doop frame "W6 /c home"): their card, their projects and their referrals. Emails
// link to each project directly, so this is where signing in lands. The crew has no home here and goes back to the
// Pipeline. On the fixtures (development, no database) it opens Priya at Lumen's project, as before.
export default async function Portal({ searchParams }: { searchParams: Promise<{ today?: string }> }) {
  const { today } = await searchParams;
  if (portalFixtures(today)) redirect(`/c/${viewerProject}${today ? `?today=${today}` : ""}`);
  const me = await requireViewer("/c");
  if (me.kind === "crew") redirect("/admin/pipeline");
  const home = await homeFor(me);
  if (!home) redirect(me.projectIds[0] ? `/c/${me.projectIds[0]}` : "/sign-in");
  return <Home home={home} />;
}
