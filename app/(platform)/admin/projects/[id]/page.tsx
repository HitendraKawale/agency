import { Overview } from "@/components/platform/projects/overview";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectOverview() {
  await requireCrew();
  return <Overview />;
}
