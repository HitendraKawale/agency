import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { You } from "@/components/platform/settings/profile";
import { requireCrew } from "@/lib/auth/server";
import { crewSettings, mySignIn } from "@/lib/server/crew";

export const metadata: Metadata = { title: "Settings" };

type Props = { searchParams: Promise<{ invite?: string; github?: string }> };

// Settings opens on you: your card and how you sign in. The crew is /admin/settings/crew, and what our invoices say /admin/settings/business.
export default async function SettingsPage({ searchParams }: Props) {
  const [me, { invite, github }] = await Promise.all([requireCrew(), searchParams]);
  if (invite !== undefined) redirect("/admin/settings/crew?invite");
  const [{ members, live }, mine] = await Promise.all([crewSettings(me), mySignIn(me.id)]);
  const mySelf = members.find((m) => m.id === me.id);
  if (!mySelf) notFound();
  return <You me={mySelf} live={live} mine={mine} github={github === "linked" || github === "failed" ? github : null} />;
}
