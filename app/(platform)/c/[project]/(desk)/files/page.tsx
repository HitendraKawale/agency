import { Files } from "@/components/platform/projects/files";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Files" };

export default async function ClientFiles({ params }: Props) {
  await openDesk((await params).project, "/files");
  return <Files />;
}
