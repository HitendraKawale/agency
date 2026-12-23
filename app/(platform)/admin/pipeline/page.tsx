import type { Metadata } from "next";
import { PipelineView } from "@/components/platform/pipeline/pipeline-view";
import { parseView } from "@/lib/platform/pipeline";
import { requireCrew } from "@/lib/auth/server";
import { pipelineData } from "@/lib/server/pipeline";

export const metadata: Metadata = { title: "Pipeline" };

type Props = { searchParams: Promise<{ view?: string | string[]; today?: string; peek?: string; new?: string }> };

// Filters live in the URL (DIRECTION.md, rule 5), so the page reads ?view= and the list follows it.
export default async function PipelinePage({ searchParams }: Props) {
  const [me, { view, today, peek, new: add }] = await Promise.all([requireCrew(), searchParams]);
  // development only: ?today=2026-12-02 renders the fixtures on the day the Doop frames were drawn on
  const data = await pipelineData(typeof today === "string" ? today : undefined);
  // ?peek=<id> opens the peek on that project; an unknown id is ignored
  const initialPeek = typeof peek === "string" && data.rows.some((r) => r.id === peek) ? peek : undefined;
  // ?new=1 opens the New request form
  return <PipelineView data={data} view={parseView(view)} initialPeek={initialPeek} initialNew={add === "1"} me={me.id} />;
}
