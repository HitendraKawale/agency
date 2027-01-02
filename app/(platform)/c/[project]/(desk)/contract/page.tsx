import { BriefPreview } from "@/components/platform/projects/brief-preview";
import { Contract } from "@/components/platform/projects/contract";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ talk?: string }> };

export const metadata = { title: "Contract" };

export default async function ClientContract({ params, searchParams }: Props) {
  const [{ project }, { talk }] = await Promise.all([params, searchParams]);
  await openDesk(project, "/contract");
  // a preview of settling it line by line, on sample data
  if (process.env.NODE_ENV !== "production" && project === "halden-coffee" && talk !== undefined) return <BriefPreview />;
  return <Contract />;
}
