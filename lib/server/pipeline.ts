// Where /admin's Pipeline data comes from: Postgres when DATABASE_URL is set, the fixtures otherwise. A
// pinned `?today=` (development only) always reads the fixtures, since those are what the Doop frames show.
import { loadPipeline } from "@/lib/db/pipeline";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { istDate } from "@/lib/platform/format";
import type { PipelineData } from "@/lib/platform/pipeline";
import { hasDatabase, run } from "./runtime";

/** `today` from the URL, when it pins a day in development. */
export const pinnedDay = (today: string | undefined) =>
  process.env.NODE_ENV !== "production" && today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : undefined;

export async function pipelineData(today?: string): Promise<PipelineData> {
  const pinned = pinnedDay(today);
  if (pinned) return pipelineFixture(pinned);
  const todayIso = istDate(new Date());
  return hasDatabase() ? run(loadPipeline(todayIso)) : pipelineFixture(todayIso);
}
