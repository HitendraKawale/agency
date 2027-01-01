import { Contract } from "@/components/platform/projects/contract";
import { openDesk } from "@/lib/server/desk";

export const metadata = { title: "Contract" };

export default async function ClientContract() {
  openDesk();
  return <Contract />;
}
