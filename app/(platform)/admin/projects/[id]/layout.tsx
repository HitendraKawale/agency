import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ProjectShell } from "@/components/platform/projects/project-shell";
import { currentCrew, requireCrew } from "@/lib/auth/server";
import { may, withoutMoney } from "@/lib/crew/access";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { projectFixture } from "@/lib/platform/fixtures/project";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { projectContract } from "@/lib/server/contract";
import { pipelineData } from "@/lib/server/pipeline";
import { storedProject } from "@/lib/server/project";

type Props = { params: Promise<{ id: string }>; children: ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [me, { id }] = await Promise.all([currentCrew(), params]);
  return { title: (me && (await pipelineData()).rows.find((r) => r.id === id)?.name) ?? "Project" };
}

// One project. Its sections are the pages below, and the sidebar lists them (components/platform/admin/project-nav.tsx).
export default async function ProjectLayout({ params, children }: Props) {
  const [me, { id }] = await Promise.all([requireCrew(), params]);
  const data = await pipelineData();
  const row = data.rows.find((r) => r.id === id);
  if (!row) notFound();
  const priced = may(me, "money");
  const given = data.live ? await storedProject(row, data.todayIso, priced) : await sampleProject(row, data.todayIso, priced);
  if (!given) notFound();
  return (
    <ProjectShell
      key={row.id}
      row={row}
      me={me.id}
      {...given}
      projects={data.rows.map(({ id, name, favicon, step, health, handedIso }) => ({ id, name, favicon, step, health, handedIso }))}
      todayIso={data.todayIso}
    >
      {children}
    </ProjectShell>
  );
}

/** One of the fixtures, in development without a database. */
async function sampleProject(row: PipelineRow, todayIso: string, priced: boolean) {
  const facts = projectFixture(row, todayIso);
  const whole = clientFixture(row, todayIso);
  return {
    record: (await projectContract(row.id))?.record ?? null,
    facts: priced ? facts : { ...facts, history: facts.history.filter((c) => !c.text.includes("₹")) },
    overview: priced ? whole : { ...withoutMoney(whole), money: undefined, estimate: undefined, paid: undefined },
    delivered: [],
    stored: null,
  };
}
