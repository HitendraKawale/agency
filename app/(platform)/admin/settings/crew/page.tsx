import type { Metadata } from "next";
import { People } from "@/components/platform/settings/people";
import { requireCrew } from "@/lib/auth/server";
import { isAdmin } from "@/lib/crew/access";
import { crewSettings } from "@/lib/server/crew";

export const metadata: Metadata = { title: "Crew" };

type Props = { searchParams: Promise<{ invite?: string }> };

// Who is in the crew and what each may do. `?invite` opens the invite, for Cmd K.
export default async function CrewPage({ searchParams }: Props) {
  const [me, { invite }] = await Promise.all([requireCrew(), searchParams]);
  return <People {...await crewSettings(me)} me={me.id} admin={isAdmin(me)} inviting={invite !== undefined} nowIso={new Date().toISOString()} />;
}
