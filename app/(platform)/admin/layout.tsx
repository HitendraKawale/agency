import { GoKeys } from "@/components/platform/admin/go-keys";
import { Toaster } from "@/components/platform/toast";
import { CommandMenu } from "@/components/platform/command-menu";
import { globalCommands } from "@/lib/platform/fixtures/commands";
import { MobileNav } from "@/components/platform/admin/mobile-nav";
import { Sidebar } from "@/components/platform/admin/sidebar";
import { TooltipGroup } from "@/components/platform/tooltip";
import { inboxFixture } from "@/lib/platform/fixtures/inbox";
import { buildInbox } from "@/lib/platform/inbox";
import { requireCrew } from "@/lib/auth/server";
import { pipelineData } from "@/lib/server/pipeline";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // the pages check too: a layout doesn't run again when you move between pages
  const me = await requireCrew();
  const user = { name: me.name, initials: me.initials };
  // what is in my Inbox: mine plus what nobody has, spam left out
  const counts = { inbox: buildInbox(inboxFixture(new Date().toISOString()).items, "mine", me.id).reduce((n, g) => n + g.items.length, 0) };
  return (
    <TooltipGroup>
      <Sidebar user={user} counts={counts} />
      <MobileNav user={user} counts={counts} />
      <main className="pf-main">{children}</main>
      <GoKeys />
      <Toaster />
      <CommandMenu globals={globalCommands(await pipelineData())} />
    </TooltipGroup>
  );
}
