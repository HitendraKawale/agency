import { Activity } from "@/components/platform/projects/activity";
import { openDesk } from "@/lib/server/desk";

export const metadata = { title: "Activity" };

export default async function ClientActivity() {
  openDesk();
  return <Activity />;
}
