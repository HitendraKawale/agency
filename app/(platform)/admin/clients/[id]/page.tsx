import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientView } from "@/components/platform/client/client-view";
import { parseClientTab } from "@/lib/platform/client";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { issuer } from "@/lib/platform/fixtures/invoices";
import { requireCrew } from "@/lib/auth/server";
import { pipelineData } from "@/lib/server/pipeline";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; today?: string }>;
};

async function load(id: string, today: string | undefined) {
  // development only: ?today=2026-12-02 renders the fixtures on the day the Doop frame "A3 Client" was drawn on
  const data = await pipelineData(today);
  const row = data.rows.find((r) => r.id === id);
  return row ? { row, data } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: (await load(id, undefined))?.row.name ?? "Client" };
}

// The Client page (A3). The tab lives in the URL (?tab=proposal), so a tab can be linked and reloaded.
export default async function Client({ params, searchParams }: Props) {
  const [me, { id }, { tab, today }] = await Promise.all([requireCrew(), params, searchParams]);
  const found = await load(id, typeof today === "string" ? today : undefined);
  if (!found) notFound();
  const { row, data } = found;
  return (
    <ClientView
      row={row}
      overview={clientFixture(row, data.todayIso)}
      owner={data.crew.find((c) => c.id === row.ownerId)}
      me={data.crew.find((c) => c.id === me.id)}
      issuer={issuer}
      tab={parseClientTab(tab)}
      todayIso={data.todayIso}
      live={data.live}
    />
  );
}
