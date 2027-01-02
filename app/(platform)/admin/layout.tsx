import { AccessProvider } from "@/components/platform/access";
import { GoKeys } from "@/components/platform/admin/go-keys";
import { Shortcuts } from "@/components/platform/admin/shortcuts";
import { Toaster } from "@/components/platform/toast";
import { Viewer } from "@/components/platform/viewer";
import { CommandMenu } from "@/components/platform/command-menu";
import { globalCommands } from "@/lib/platform/fixtures/commands";
import { MobileNav } from "@/components/platform/admin/mobile-nav";
import { cookies } from "next/headers";
import { FoldButton, FoldProvider } from "@/components/platform/admin/fold";
import { RAIL_COOKIE } from "@/components/platform/admin/nav";
import { Sidebar } from "@/components/platform/admin/sidebar";
import { TooltipGroup } from "@/components/platform/tooltip";
import { buildInbox } from "@/lib/platform/inbox";
import { requireCrew } from "@/lib/auth/server";
import { newApplications } from "@/lib/server/applications";
import { openDecisions } from "@/lib/server/decisions";
import { may } from "@/lib/crew/access";
import { inboxData } from "@/lib/server/inbox";
import { invoicesData } from "@/lib/server/invoices";
import { pipelineData } from "@/lib/server/pipeline";
import { waitingReferrers } from "@/lib/server/referrals";

/** Time for a write to stay and send its email once the 10 seconds of its undo are over (lib/server/runtime.ts). */
export const maxDuration = 60;

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // the pages check too: a layout doesn't run again when you move between pages
  const me = await requireCrew();
  const user = { name: me.name, initials: me.initials };
  // someone who may not see prices is sent none of the invoices
  const [inbox, pipeline, { invoices }] = await Promise.all([inboxData(), pipelineData(), may(me, "money") ? invoicesData() : { invoices: [] }]);
  const [applications, decisions] = await Promise.all([newApplications(), openDecisions()]);
  const counts = {
    // nobody has answered them yet, and nobody has settled them yet
    applications,
    decisions,
    // what is in my Inbox: mine plus what nobody has, spam left out
    inbox: buildInbox(inbox.items, "mine", me.id).reduce((n, g) => n + g.items.length, 0),
    invoices: invoices.filter((i) => i.state === "overdue").length,
    // someone is owed their share
    referrals: may(me, "money") ? await waitingReferrers() : 0,
  };
  // folded or not is each person's choice, kept in a cookie so a folded sidebar is folded from the first paint
  const rail = (await cookies()).get(RAIL_COOKIE)?.value === "rail";
  return (
    <AccessProvider role={me.role} can={me.can}>
    <TooltipGroup>
      <FoldProvider rail={rail}>
        <Sidebar user={user} counts={counts} />
        <MobileNav user={user} counts={counts} />
        <main className="pf-main pf-folds">
          <FoldButton />
          <Viewer>{children}</Viewer>
        </main>
      </FoldProvider>
      <GoKeys />
      <Shortcuts />
      <Toaster />
      <CommandMenu globals={globalCommands(pipeline, invoices, me)} />
    </TooltipGroup>
    </AccessProvider>
  );
}
