import { redirect } from "next/navigation";
import { viewerProject } from "@/lib/platform/fixtures/portal";

// /c opens the signed-in client's project. Until sign-in exists, that is the fixture's client, Priya at Lumen.
export default async function Portal({ searchParams }: { searchParams: Promise<{ today?: string }> }) {
  const { today } = await searchParams;
  redirect(`/c/${viewerProject}${today ? `?today=${today}` : ""}`);
}
