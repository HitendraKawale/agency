import { Money } from "@/components/platform/projects/money";
import { requireCrew } from "@/lib/auth/server";

export default async function ProjectMoney() {
  await requireCrew();
  return <Money />;
}
