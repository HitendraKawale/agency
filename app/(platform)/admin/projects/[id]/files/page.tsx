import { Files } from "@/components/platform/projects/files";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectFiles() {
  await requireCrew();
  return <Files />;
}
