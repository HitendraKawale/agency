import { notFound } from "next/navigation";
import { istDate } from "@/lib/platform/format";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";

type Props = { params: Promise<{ id: string }> };

// The Client page (A3) is next in line after the Pipeline.
export default async function Client({ params }: Props) {
  const { id } = await params;
  const row = pipelineFixture(istDate(new Date())).rows.find((r) => r.id === id);
  if (!row) notFound();
  return (
    <section className="pf-page">
      <header className="pf-head">
        <h1>{row.name}</h1>
      </header>
      <p className="pf-empty">The client page is not built yet.</p>
    </section>
  );
}
