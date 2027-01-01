import type { Metadata } from "next";
import { ProjectsView } from "@/components/platform/projects/projects-view";
import { requireCrew } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { parseView } from "@/lib/platform/pipeline";
import { invoicesData } from "@/lib/server/invoices";
import { deletedProjects, pipelineData } from "@/lib/server/pipeline";

export const metadata: Metadata = { title: "Projects" };

type Props = { searchParams: Promise<{ view?: string | string[] }> };

export default async function ProjectsPage({ searchParams }: Props) {
  const [me, { view }] = await Promise.all([requireCrew(), searchParams]);
  const [data, deleted, { invoices }] = await Promise.all([pipelineData(), deletedProjects(), may(me, "money") ? invoicesData() : { invoices: [] }]);
  return <ProjectsView data={data} deleted={deleted} invoices={invoices} view={view === "deleted" ? "deleted" : parseView(view)} />;
}
