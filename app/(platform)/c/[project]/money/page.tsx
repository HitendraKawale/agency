import { Money } from "@/components/platform/projects/money";
import { openDesk } from "@/lib/server/desk";

export const metadata = { title: "Money" };

export default async function ClientMoney() {
  openDesk();
  return <Money />;
}
