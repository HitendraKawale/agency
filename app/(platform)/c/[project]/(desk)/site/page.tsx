import { Site } from "@/components/platform/projects/site";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Site" };

export default async function ClientSite({ params }: Props) {
  await openDesk((await params).project, "/site");
  return <Site />;
}
