import type { Metadata } from "next";
import { ProjectsTable } from "@/components/platform/projects/projects-table";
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
  // the list as a table, each cell a fact and a way to change it; Deleted keeps the page that restores and erases
  if (view !== "deleted") return <ProjectsTable data={data} deleted={deleted.length} view={parseView(view)} />;
  return <ProjectsView data={data} deleted={deleted} invoices={invoices} view={view === "deleted" ? "deleted" : parseView(view)} />;
}
