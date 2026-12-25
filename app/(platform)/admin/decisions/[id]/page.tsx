import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DecisionView } from "@/components/platform/decisions/decision-view";
import { requireCrew } from "@/lib/auth/server";
import { mayChange } from "@/lib/decisions/decision";
import { decisionsData } from "@/lib/server/decisions";

type Props = { params: Promise<{ id: string }> };

const find = async (id: string) => {
  const data = await decisionsData();
  return { data, decision: data.decisions.find((d) => String(d.id) === id) };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // asks who is signed in itself: it is worked out apart from the page
  const { decision } = await find((await params).id);
  return { title: decision?.title ?? "Decision" };
}

// One decision (A14), by its row's id.
export default async function DecisionPage({ params }: Props) {
  const [me, { id }] = await Promise.all([requireCrew(), params]);
  const { data, decision } = await find(id);
  if (!decision) notFound();
  return <DecisionView key={decision.id} decision={decision} projects={data.projects} nowIso={data.nowIso} me={{ id: me.id, name: me.name, initials: me.initials }} editable={mayChange(decision, me)} />;
}
