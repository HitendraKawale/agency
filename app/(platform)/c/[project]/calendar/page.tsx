import { PersonCalendar } from "@/components/platform/projects/calendar";
import { openDesk } from "@/lib/server/desk";

export const metadata = { title: "Calendar" };

export default async function ClientCalendar() {
  openDesk();
  return <PersonCalendar />;
}
