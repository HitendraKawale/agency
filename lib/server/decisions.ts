// Where /admin's Decisions come from: Postgres. Without one (development on the fixtures) there are none to show.
import { cache } from "react";
import { requireCrew } from "@/lib/auth/server";
import { readableBy, type DecisionsData } from "@/lib/decisions/decision";
import { countOpen, loadDecisions } from "@/lib/decisions/load";
import { hasDatabase, run } from "./runtime";

/** For whoever is signed in: prices someone may not see are taken out here. Read once per request, for the page and its title. */
export const decisionsData = cache(async (): Promise<DecisionsData> => {
  const me = await requireCrew();
  const now = new Date();
  if (!hasDatabase()) return { decisions: [], projects: [], nowIso: now.toISOString(), live: false };
  const data = await run(loadDecisions(now));
  return { ...data, decisions: data.decisions.map((d) => readableBy(d, me)) };
});

export const openDecisions = async (): Promise<number> => (hasDatabase() ? run(countOpen()) : 0);
