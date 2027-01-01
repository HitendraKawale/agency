import type { Metadata } from "next";
import { ProjectsView } from "@/components/platform/projects/projects-view";
import { requireCrew } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { parseView } from "@/lib/platform/pipeline";
import { invoicesData } from "@/lib/server/invoices";
import { pipelineData } from "@/lib/server/pipeline";

export const metadata: Metadata = { title: "Projects" };

type Props = { searchParams: Promise<{ view?: string | string[] }> };

export default async function ProjectsPage({ searchParams }: Props) {
  const [me, { view }] = await Promise.all([requireCrew(), searchParams]);
  const [data, { invoices }] = await Promise.all([pipelineData(), may(me, "money") ? invoicesData() : { invoices: [] }]);
  return <ProjectsView data={data} invoices={invoices} view={parseView(view)} />;
}
