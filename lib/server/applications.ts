// Where /admin's Applications come from: Postgres. Without one (development on the fixtures) there are none to show.
import { requireCrew } from "@/lib/auth/server";
import type { ApplicationsData } from "@/lib/applications/application";
import { countNew, loadApplications } from "@/lib/applications/load";
import { hasDatabase, run } from "./runtime";

export async function applicationsData(): Promise<ApplicationsData> {
  await requireCrew();
  const now = new Date();
  return hasDatabase() ? run(loadApplications(now)) : { applications: [], crew: [], nowIso: now.toISOString(), live: false };
}

export const newApplications = async (): Promise<number> => (hasDatabase() ? run(countNew()) : 0);
