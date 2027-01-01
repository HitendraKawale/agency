import { Contract } from "@/components/platform/projects/contract";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Contract" };

export default async function ClientContract({ params }: Props) {
  await openDesk((await params).project, "/contract");
  return <Contract />;
}
