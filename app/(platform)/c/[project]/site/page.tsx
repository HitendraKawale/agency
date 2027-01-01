import { Site } from "@/components/platform/projects/site";
import { openDesk } from "@/lib/server/desk";

export const metadata = { title: "Site" };

export default async function ClientSite() {
  openDesk();
  return <Site />;
}
