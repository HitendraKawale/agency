import type { Metadata } from "next";
import { ChecksView } from "@/components/platform/system/checks-view";
import { NoDatabase } from "@/components/platform/system/no-database";
import { requireCrew } from "@/lib/auth/server";
import { checksData } from "@/lib/server/system";

export const metadata: Metadata = { title: "Checks" };

// Checks (A17): what the minute tick measured (lib/checks). Only the crew sees it.
export default async function Checks() {
  await requireCrew();
  const data = await checksData();
  return data ? <ChecksView {...data} /> : <NoDatabase title="Checks" icon="checks" />;
}
