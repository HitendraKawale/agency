import { Site } from "@/components/platform/projects/site";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectSite() {
  await requireCrew();
  return <Site />;
}
