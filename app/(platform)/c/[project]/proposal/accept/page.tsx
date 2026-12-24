import { redirect } from "next/navigation";
import { AcceptFlow } from "@/components/platform/portal/proposal/accept";
import { firstName } from "@/lib/platform/format";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Accept" };

/** Accepting the newest version (C9). Once it can't be accepted, signed or ended, it goes back to the proposal, which says why. */
export default async function Accept({ params }: Props) {
  const { project: id } = await params;
  const { project: p, viewer } = await openProject(id, "/proposal/accept");
  const { proposal } = p;
  if (!proposal?.canAccept) redirect(`/c/${id}/proposal`);
  const { latest } = proposal;
  return (
    <AcceptFlow
      // a newer version starts over: what was signed or picked was for the one before
      key={latest.id}
      projectId={p.id}
      number={proposal.number}
      version={latest.version}
      content={latest.content}
      untilIso={proposal.untilIso}
      contactName={p.contactName}
      clientName={p.clientName}
      onlyFor={viewer.kind === "crew" ? firstName(p.contactName) : null}
    />
  );
}
