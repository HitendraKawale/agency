import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BroadcastEditor } from "@/components/platform/broadcast/editor";
import { SentBroadcast } from "@/components/platform/broadcast/sent";
import { requireCrew } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { broadcastData } from "@/lib/server/outreach";

export const metadata: Metadata = { title: "Broadcast" };

// One broadcast: the editor while it is a draft, and what became of each email once it is on its way.
export default async function BroadcastPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireCrew(), params]);
  if (!may(me, "clients")) notFound();
  const broadcast = await broadcastData(id);
  if (!broadcast) notFound();
  const nowIso = new Date().toISOString();
  return broadcast.state === "draft" ? <BroadcastEditor key={broadcast.id} broadcast={broadcast} me={me.name} nowIso={nowIso} /> : <SentBroadcast broadcast={broadcast} nowIso={nowIso} />;
}
