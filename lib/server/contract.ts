// A project's contract for its own page: Postgres when the project is stored, the fixtures otherwise. It is prices from
// end to end, so someone who may not see them gets nothing.
import { requireCrew } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { contractFixture } from "@/lib/platform/fixtures/contract";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { loadProposal, type ProposalRecord } from "@/lib/proposals/load";
import { pipelineData } from "./pipeline";
import { run } from "./runtime";

export async function projectContract(id: string): Promise<{ row: PipelineRow; record: ProposalRecord } | null> {
  const [me, data] = await Promise.all([requireCrew(), pipelineData()]);
  const row = data.rows.find((r) => r.id === id);
  if (!row || !may(me, "money")) return null;
  const record = data.live ? await run(loadProposal(id)) : contractFixture(id, data.todayIso);
  return record && { row, record };
}
