import { Contract } from "@/components/platform/projects/contract";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectContract() {
  await requireCrew();
  return <Contract />;
}
