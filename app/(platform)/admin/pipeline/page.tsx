import type { Metadata } from "next";
import { PipelineView } from "@/components/platform/pipeline/pipeline-view";
import { istDate } from "@/lib/platform/format";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { parseView } from "@/lib/platform/pipeline";

export const metadata: Metadata = { title: "Pipeline" };

type Props = { searchParams: Promise<{ view?: string | string[]; today?: string; peek?: string }> };

// Filters live in the URL (DIRECTION.md, rule 5), so the page reads ?view= and the list follows it.
export default async function PipelinePage({ searchParams }: Props) {
  const { view, today, peek } = await searchParams;
  // development only: ?today=2026-12-02 renders the day the Doop frames were drawn on, for comparing against them
  const pinned = process.env.NODE_ENV !== "production" && today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : undefined;
  const data = pipelineFixture(pinned ?? istDate(new Date()));
  // ?peek=<id> opens the peek on that project; an unknown id is ignored
  const initialPeek = typeof peek === "string" && data.rows.some((r) => r.id === peek) ? peek : undefined;
  return <PipelineView data={data} view={parseView(view)} initialPeek={initialPeek} />;
}
