import { PersonCalendar } from "@/components/platform/projects/calendar";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectCalendar() {
  await requireCrew();
  return <PersonCalendar />;
}
