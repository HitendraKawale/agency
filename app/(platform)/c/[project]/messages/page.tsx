import { SubHeader } from "@/components/platform/portal/parts";
import { Feed } from "@/components/platform/portal/work/feed";
import { takesAnswers } from "@/lib/db/portal";
import { firstName } from "@/lib/platform/format";
import { openProject } from "@/lib/server/portal";
import { anchorsOf } from "@/lib/work/plan";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ about?: string | string[] }> };

export const metadata = { title: "Messages" };

/**
 * Everything the client and the crew have written, with our updates among it (C15). Once work has started they write to us from
 * here; before that they ask about the proposal on its own page. `?about=` says what the message is about, from the card it was opened on.
 */
export default async function Messages({ params, searchParams }: Props) {
  const [{ project: id }, { about }] = await Promise.all([params, searchParams]);
  const { project: p, viewer } = await openProject(id, "/messages");
  const anchors = p.work ? anchorsOf(p.work) : [];
  const started = Boolean(p.work?.startedIso);
  const you = viewer.kind === "client" ? { name: viewer.name, initials: viewer.initials } : null;
  const who = p.ownerName ? firstName(p.ownerName) : null;
  return (
    <main className="pf-c-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="Messages" />
      <Feed
        projectId={p.id}
        updates={p.work?.updates ?? []}
        said={p.said}
        anchors={anchors}
        about={anchors.find((a) => a === about) ?? null}
        you={you}
        canWrite={you !== null && started && takesAnswers(p)}
        then={`${who ? `${who} answers` : "We answer"} here and by email.`}
        nowIso={new Date().toISOString()}
      />
      {!you && <p className="pf-c-foot">You&apos;re looking at {firstName(p.contactName)}&apos;s page. Answer from the Inbox.</p>}
      {you && !takesAnswers(p) && <p className="pf-c-foot">This project is {p.step}. Reply to any of our emails to reach us.</p>}
    </main>
  );
}
