import { notFound } from "next/navigation";
import { LinkRow, SubHeader } from "@/components/platform/portal/parts";
import { deskOpen } from "@/lib/server/desk";
import { Files as DeskFiles } from "@/components/platform/projects/files";
import { filesByPhase, hostOf } from "@/lib/handover/handover";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Files" };

/** Everything we delivered, by phase, the latest first (C13). Not found until there is one. It stays once the project is closed. */
export default async function Files({ params }: Props) {
  if (deskOpen()) return <DeskFiles />;
  const { project: id } = await params;
  const { project: p } = await openProject(id, "/files");
  if (p.files.length === 0) notFound();
  const groups = filesByPhase(p.files, p.work?.phases ?? []);
  return (
    <main className="pf-c-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="Files" />
      {groups.map((g) => (
        <section key={g.id} className="pf-c-section pf-c-sub" aria-label={g.name}>
          {p.work && (
            <h2 className="pf-c-h">
              {g.name} <span>{g.files.length}</span>
            </h2>
          )}
          <nav className="pf-c-list" aria-label={g.name}>
            {g.files.map((f) => (
              <LinkRow key={f.id} href={f.url} external icon="link" label={f.label} meta={hostOf(f.url)} />
            ))}
          </nav>
        </section>
      ))}
    </main>
  );
}
