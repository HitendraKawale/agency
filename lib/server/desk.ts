// The client's side of a project on the fixtures: what the crew's side reads (app/(platform)/admin/projects), less what is
// the crew's own. Only in development with no database, like the rest of them (lib/platform/gate.ts); a stored project keeps
// its pages in /c until what the two sides do here is stored too.
import { notFound } from "next/navigation";
import { forTheirEyes } from "@/lib/platform/desk";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { contractFixture } from "@/lib/platform/fixtures/contract";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { projectFixture } from "@/lib/platform/fixtures/project";
import { istDate } from "@/lib/platform/format";
import { portalFixtures } from "@/lib/platform/gate";
import { emptyScope } from "@/lib/platform/scope";
import type { ClientOverview } from "@/lib/platform/client";
import type { PipelineRow } from "@/lib/platform/pipeline";

export const deskOpen = () => portalFixtures(undefined);

export function clientDesk(id: string) {
  if (!deskOpen()) return null;
  const todayIso = istDate(new Date());
  const row = pipelineFixture(todayIso).rows.find((r) => r.id === id);
  if (!row) return null;
  const whole = clientFixture(row, todayIso);
  const facts = forTheirEyes(projectFixture(row, todayIso));
  // field by field, so something added to the crew's page has to be let through here before a client gets it
  const theirs: PipelineRow = {
    id: row.id,
    clientId: row.clientId,
    name: row.name,
    summary: "",
    step: row.step,
    ball: row.ball,
    source: { label: "" },
    valuePaise: null,
    ownerId: null,
    dueIso: "",
    activityIso: "",
    createdIso: "",
    favicon: row.favicon,
    contact: { name: row.contact.name, role: row.contact.role },
    activity: [],
  };
  const record = contractFixture(id, todayIso);
  const overview: ClientOverview = { headline: record?.versions.at(-1)?.content.title ?? row.description ?? row.name, shortName: whole.shortName, onClient: [], onUs: [], lifecycle: [], scope: emptyScope(), issues: [], phases: whole.phases, money: whole.money, activity: [], forClient: whole.forClient };
  const me = facts.people.find((p) => p.role === row.name)?.id ?? "client";
  return { row: theirs, facts, overview, record: record && { ...record, draft: null }, todayIso, me, live: false };
}

/** Each section's page: there is one only where the desk is. */
export function openDesk() {
  if (!deskOpen()) notFound();
}
