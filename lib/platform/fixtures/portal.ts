// The client's pages (/c) on the fixtures: the same fixture the crew's Client page reads. Only in development
// (lib/platform/gate.ts): with no database, or with ?today=2026-12-02, which pins the dates to the day the Doop
// frames were drawn, like the admin pages. Only projects with a client login (`forClient`) have pages.
import { clientFixture } from "@/lib/platform/fixtures/client";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { istDate } from "@/lib/platform/format";
import { portalFixtures } from "@/lib/platform/gate";

/** The project the fixture's client (Priya at Lumen) signs in to. */
export const viewerProject = "lumen-clinics";

export function pinnedToday(today: string | string[] | undefined | null): string {
  const pin = typeof today === "string" && process.env.NODE_ENV !== "production" && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : undefined;
  return pin ?? istDate(new Date());
}

/** Fixture project `id` as its client sees it, or null; always null outside development (`portalFixtures`). */
export function clientProject(id: string, today: string | string[] | undefined | null) {
  if (!portalFixtures(today)) return null;
  const data = pipelineFixture(pinnedToday(today));
  const row = data.rows.find((r) => r.id === id);
  if (!row) return null;
  const overview = clientFixture(row, data.todayIso);
  if (!overview.forClient) return null;
  return { row, overview, client: overview.forClient, todayIso: data.todayIso };
}
