import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BroadcastsView } from "@/components/platform/broadcast/broadcasts-view";
import { requireCrew } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { broadcastsData } from "@/lib/server/outreach";

export const metadata: Metadata = { title: "Broadcasts" };

// Broadcasts (A10). `?new` starts one, for Cmd K.
export default async function Broadcasts({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [me, asked] = await Promise.all([requireCrew(), searchParams]);
  if (!may(me, "clients")) notFound();
  return <BroadcastsView data={await broadcastsData()} starting={asked.new !== undefined} nowIso={new Date().toISOString()} />;
}
