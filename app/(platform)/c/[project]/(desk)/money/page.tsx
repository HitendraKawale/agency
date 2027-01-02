import { Money } from "@/components/platform/projects/money";
import { openDesk } from "@/lib/server/desk";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Money" };

export default async function ClientMoney({ params }: Props) {
  await openDesk((await params).project, "/money");
  return <Money />;
}
