import { Activity } from "@/components/platform/projects/activity";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectActivity() {
  await requireCrew();
  return <Activity />;
}
