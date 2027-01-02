import { PersonCalendar } from "@/components/platform/projects/calendar";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Calendar" };

export default async function ClientCalendar({ params }: Props) {
  await openDesk((await params).project, "/calendar");
  return <PersonCalendar />;
}
