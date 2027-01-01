import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClientShell } from "@/components/platform/portal/desk/client-shell";
import { clientDesk, deskOpen } from "@/lib/server/desk";

// One project, the client's side. Its sections are the pages below, in the sidebar or the phone's bar. A stored project has
// its own pages still, each of which checks who is asking (lib/server/portal.ts).
export default async function ProjectLayout({ params, children }: { params: Promise<{ project: string }>; children: ReactNode }) {
  const { project } = await params;
  if (!deskOpen()) return children;
  const desk = clientDesk(project);
  if (!desk) notFound();
  return (
    <ClientShell key={project} {...desk}>
      {children}
    </ClientShell>
  );
}
