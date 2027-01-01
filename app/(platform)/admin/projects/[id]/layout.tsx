import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ProjectShell } from "@/components/platform/projects/project-shell";
import { currentCrew, requireCrew } from "@/lib/auth/server";
import { may, withoutMoney } from "@/lib/crew/access";
import { clientFixture, plainOverview } from "@/lib/platform/fixtures/client";
import { projectFixture } from "@/lib/platform/fixtures/project";
import { storedFacts } from "@/lib/platform/project";
import { projectContract } from "@/lib/server/contract";
import { pipelineData } from "@/lib/server/pipeline";

type Props = { params: Promise<{ id: string }>; children: ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [me, { id }] = await Promise.all([currentCrew(), params]);
  return { title: (me && (await pipelineData()).rows.find((r) => r.id === id)?.name) ?? "Project" };
}

// One project. Its sections are the pages below, and the sidebar lists them (components/platform/admin/project-nav.tsx).
export default async function ProjectLayout({ params, children }: Props) {
  const [me, { id }] = await Promise.all([requireCrew(), params]);
  const [data, contract] = await Promise.all([pipelineData(), projectContract(id)]);
  const row = data.rows.find((r) => r.id === id);
  if (!row) notFound();
  const priced = may(me, "money");
  // a stored project is told only from what is stored, whatever its id
  const facts = data.live ? storedFacts(row, data.crew) : projectFixture(row, data.todayIso);
  const whole = data.live ? { ...plainOverview(row), headline: contract?.record.versions.at(-1)?.content.title || row.description || row.summary } : clientFixture(row, data.todayIso);
  return (
    <ProjectShell
      key={row.id}
      row={row}
      me={me.id}
      record={contract?.record ?? null}
      facts={priced ? facts : { ...facts, history: facts.history.filter((c) => !c.text.includes("₹")) }}
      overview={priced ? whole : { ...withoutMoney(whole), money: undefined, estimate: undefined, paid: undefined }}
      projects={data.rows.map(({ id, name, favicon, step, health, handedIso }) => ({ id, name, favicon, step, health, handedIso }))}
      todayIso={data.todayIso}
      live={data.live}
    >
      {children}
    </ProjectShell>
  );
}
