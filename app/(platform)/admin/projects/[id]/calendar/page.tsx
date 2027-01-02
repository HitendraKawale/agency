import { Work } from "@/components/platform/projects/work";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectCalendar() {
  await requireCrew();
  return <Work />;
}
