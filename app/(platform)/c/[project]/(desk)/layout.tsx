import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClientShell } from "@/components/platform/portal/desk/client-shell";
import { clientDesk } from "@/lib/server/desk";

// One project, the client's side. Its sections are the pages beside this, in the sidebar or the phone's bar. The pages with a
// task of their own (signing with a choice of prices, one change, the handover, people, monthly costs) stand outside it.
export default async function ProjectLayout({ params, children }: { params: Promise<{ project: string }>; children: ReactNode }) {
  const { project } = await params;
  const desk = await clientDesk(project);
  if (!desk) notFound();
  return (
    <ClientShell key={project} {...desk}>
      {children}
    </ClientShell>
  );
}
