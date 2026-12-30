import { notFound } from "next/navigation";
import { SubHeader } from "@/components/platform/portal/parts";
import { People } from "@/components/platform/portal/people";
import { openProject } from "@/lib/server/portal";
import { projectPeople } from "@/lib/server/people";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "People" };

/**
 * Who is on the project (Doop frames "P1 People" and "P2 Add someone"): the client's contact and the people they added, each
 * of whom can do everything the contact can, and the crew who work on it. Only the contact adds or removes people.
 */
export default async function PeoplePage({ params }: Props) {
  const { project: id } = await params;
  const { project: p, viewer } = await openProject(id, "/people");
  if (!p.sharedIso) notFound();
  const people = await projectPeople(p.id);
  if (!people) notFound();
  return (
    <main className="pf-c-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="People" />
      <p className="pf-c-text pf-c-dim">Everyone here can read the project, write to us, approve work and sign. We email all of you.</p>
      <People projectId={p.id} project={p.work?.title || p.name} clientName={p.clientName} people={people} me={viewer.kind === "client" ? viewer.email.trim().toLowerCase() : null} />
    </main>
  );
}
