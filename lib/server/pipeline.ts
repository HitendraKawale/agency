// Where /admin's Pipeline data comes from: Postgres when DATABASE_URL is set, the fixtures otherwise. A
// pinned `?today=` (development only) always reads the fixtures, since those are what the Doop frames show.
import { requireCrew } from "@/lib/auth/server";
import { may, withoutTypedAmounts } from "@/lib/crew/access";
import { loadPipeline } from "@/lib/db/pipeline";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { istDate } from "@/lib/platform/format";
import type { PipelineData } from "@/lib/platform/pipeline";
import { hasDatabase, run } from "./runtime";

/** `today` from the URL, when it pins a day in development. */
export const pinnedDay = (today: string | undefined) =>
  process.env.NODE_ENV !== "production" && today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : undefined;

/** The Pipeline as someone who may not see prices sees it. */
const unpriced = (data: PipelineData): PipelineData => ({
  ...data,
  rows: data.rows.map((r) => ({ ...r, valuePaise: null, said: r.said?.body ? { ...r.said, body: withoutTypedAmounts(r.said.body) } : r.said, activity: r.activity.map((a) => ({ ...a, text: withoutTypedAmounts(a.text) })) })),
});

/** For whoever is signed in: prices are taken out here, so no page can forget to. */
export async function pipelineData(today?: string): Promise<PipelineData> {
  const [me, data] = await Promise.all([requireCrew(), read(today)]);
  return may(me, "money") ? data : unpriced(data);
}

/** The projects the crew deleted, for the Projects page. The fixtures have none. */
export async function deletedProjects(): Promise<PipelineData["rows"]> {
  const me = await requireCrew();
  if (!hasDatabase()) return [];
  const data = await run(loadPipeline(istDate(new Date()), "deleted"));
  return (may(me, "money") ? data : unpriced(data)).rows;
}

async function read(today?: string): Promise<PipelineData> {
  const pinned = pinnedDay(today);
  if (pinned) return pipelineFixture(pinned);
  const todayIso = istDate(new Date());
  return hasDatabase() ? run(loadPipeline(todayIso)) : pipelineFixture(todayIso);
}
