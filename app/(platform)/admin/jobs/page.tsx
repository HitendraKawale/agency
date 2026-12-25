import type { Metadata } from "next";
import { JobsView } from "@/components/platform/system/jobs-view";
import { NoDatabase } from "@/components/platform/system/no-database";
import { requireCrew } from "@/lib/auth/server";
import { jobsData } from "@/lib/server/system";

export const metadata: Metadata = { title: "Jobs" };

// Jobs (A16): the outbox. Everyone in the crew can look; errors, payloads and the two actions are an admin's.
export default async function Jobs() {
  const data = await jobsData(await requireCrew());
  return data ? <JobsView {...data} /> : <NoDatabase title="Jobs" icon="jobs" />;
}
