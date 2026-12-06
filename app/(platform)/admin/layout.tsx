import { GoKeys } from "@/components/platform/admin/go-keys";
import { CommandMenu } from "@/components/platform/command-menu";
import { globalCommands } from "@/lib/platform/fixtures/commands";
import { MobileNav } from "@/components/platform/admin/mobile-nav";
import { Sidebar } from "@/components/platform/admin/sidebar";
import { TooltipGroup } from "@/components/platform/tooltip";
import { inboxFixture } from "@/lib/platform/fixtures/inbox";
import { crew, currentCrewId } from "@/lib/platform/fixtures/pipeline";
import { buildInbox } from "@/lib/platform/inbox";
import { pipelineData } from "@/lib/server/pipeline";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const me = crew.find((c) => c.id === currentCrewId) ?? crew[0];
  const user = { name: me?.name ?? "Crew", initials: me?.initials ?? "" };
  // what is in my Inbox: mine plus what nobody has, spam left out
  const counts = { inbox: buildInbox(inboxFixture(new Date().toISOString()).items, "mine", currentCrewId).reduce((n, g) => n + g.items.length, 0) };
  return (
    <TooltipGroup>
      <Sidebar user={user} counts={counts} />
      <MobileNav user={user} counts={counts} />
      <main className="pf-main">{children}</main>
      <GoKeys />
      <CommandMenu globals={globalCommands(await pipelineData())} />
    </TooltipGroup>
  );
}
