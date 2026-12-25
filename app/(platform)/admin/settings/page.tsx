import type { Metadata } from "next";
import { SettingsView } from "@/components/platform/settings/settings-view";
import { requireCrew } from "@/lib/auth/server";
import { crewSettings, mySignIn } from "@/lib/server/crew";
import { businessData } from "@/lib/server/invoices";

export const metadata: Metadata = { title: "Settings" };

type Props = { searchParams: Promise<{ invite?: string; github?: string }> };

// Settings (A18): who is in the crew and how someone joins, how you sign in, and the business our invoices are from
// (#business). `?invite` opens the invite, for Cmd K.
export default async function SettingsPage({ searchParams }: Props) {
  const [me, { invite, github }] = await Promise.all([requireCrew(), searchParams]);
  const [settings, mine, business] = await Promise.all([crewSettings(), mySignIn(me.id), businessData()]);
  return <SettingsView {...settings} mine={mine} business={business} github={github === "linked" || github === "failed" ? github : null} me={{ id: me.id, name: me.name }} inviting={invite !== undefined} nowIso={new Date().toISOString()} />;
}
