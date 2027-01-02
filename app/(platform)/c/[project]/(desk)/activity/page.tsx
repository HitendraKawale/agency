import { Activity } from "@/components/platform/projects/activity";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Activity" };

export default async function ClientActivity({ params }: Props) {
  await openDesk((await params).project, "/activity");
  return <Activity />;
}
