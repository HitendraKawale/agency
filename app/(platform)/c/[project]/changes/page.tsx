import { LinkRow, SubHeader } from "@/components/platform/portal/parts";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { changeGlyph, changeLine, isWaiting } from "@/lib/changes/change";
import { openProject } from "@/lib/server/portal";
import "@/components/platform/changes/changes.css";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Changes" };

/** Every change we priced for the client, what waits for their answer first. */
export default async function Changes({ params }: Props) {
  const { project: id } = await params;
  const { project: p } = await openProject(id, "/changes");
  const changes = [...p.changes].sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a)));
  return (
    <main className="pf-c-page pf-ch-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="Changes" />
      <p className="pf-c-text">{changes.length === 0 ? "None yet. " : ""}Anything outside your proposal gets a price first, and we start on it once you accept. Fixes to what&apos;s in it are never charged.</p>
      {changes.length > 0 && (
        <nav className="pf-c-list" aria-label="Changes">
          {changes.map((c) => (
            <LinkRow key={c.id} href={`/c/${p.id}/changes/${c.id}`} lead={<StatusGlyph state={changeGlyph[c.state]} />} label={c.title} meta={changeLine(c, null)} />
          ))}
        </nav>
      )}
    </main>
  );
}
