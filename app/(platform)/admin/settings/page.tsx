import type { Metadata } from "next";
import { SettingsView } from "@/components/platform/settings/settings-view";
import { requireCrew } from "@/lib/auth/server";
import { crewSettings, mySignIn } from "@/lib/server/crew";

export const metadata: Metadata = { title: "Settings" };

type Props = { searchParams: Promise<{ invite?: string; github?: string }> };

// Settings (A18) is the crew: who is in it, how someone joins, and how you sign in. `?invite` opens the invite, for Cmd K.
export default async function SettingsPage({ searchParams }: Props) {
  const [me, { invite, github }] = await Promise.all([requireCrew(), searchParams]);
  const [settings, mine] = await Promise.all([crewSettings(), mySignIn(me.id)]);
  return <SettingsView {...settings} mine={mine} github={github === "linked" || github === "failed" ? github : null} me={{ id: me.id, name: me.name }} inviting={invite !== undefined} nowIso={new Date().toISOString()} />;
}
