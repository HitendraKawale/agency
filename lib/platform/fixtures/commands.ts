// The command menu's global groups, built on the server: every page in the sidebar, every client in the Pipeline
// data it is given (Postgres or the fixtures, lib/server/pipeline.ts), every invoice, New request and New invoice, and
// Sign out.
import { sectionHref } from "@/lib/platform/project";
import { allNav } from "@/components/platform/admin/nav";
import { isAdmin, may, type Access } from "@/lib/crew/access";
import { amountOf, daysLate, stateGlyph } from "@/lib/invoices/list";
import { nameOf, type InvoiceRecord } from "@/lib/invoices/record";
import { stateLabel } from "@/lib/invoices/status";
import type { StaticCommand } from "@/lib/platform/commands";
import { formatRupees } from "@/lib/platform/format";
import { stepWord, type PipelineData } from "@/lib/platform/pipeline";

/** The pages that exist first (Inbox, Pipeline), then the rest of the sidebar in its order. */
const goOrder = ["inbox", "pipeline"];

/** `invoices` is empty for someone who may not see prices. */
export function globalCommands(data: PipelineData, invoices: readonly InvoiceRecord[], me: Access): StaticCommand[] {
  const go: StaticCommand[] = allNav
    .filter((n) => !n.takes || may(me, n.takes))
    .sort((a, b) => {
      const ia = goOrder.indexOf(a.slug);
      const ib = goOrder.indexOf(b.slug);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map((n) => ({
      id: `go-${n.slug}`,
      group: "Go to",
      label: n.label,
      lead: { kind: "icon", name: n.icon },
      keys: ["G", n.key.toUpperCase()],
      run: { kind: "go", href: `/admin/${n.slug}` },
    }));

  if (isAdmin(me)) go.push({ id: "go-invite", group: "Go to", label: "Invite someone to the crew", keywords: "add member team user", lead: { kind: "icon", name: "user" }, run: { kind: "go", href: "/admin/settings/crew?invite" } }, { id: "go-automations", group: "Go to", label: "Emails that go by themselves", keywords: "automation reminders chase automatic settings", lead: { kind: "icon", name: "mail" }, run: { kind: "go", href: "/admin/settings/automations" } });

  // clients with a proposal out come first: they are waiting on a move; then everyone else, by name
  const waiting = (step: string) => step === "proposal" || step === "revision";
  const clients: StaticCommand[] = [...data.rows]
    .sort((a, b) => Number(waiting(b.step)) - Number(waiting(a.step)) || a.name.localeCompare(b.name))
    .map((r) => ({
      id: `client-${r.id}`,
      group: "Projects",
      label: r.name,
      sub: stepWord(r),
      keywords: `${r.contact.name} ${r.description ?? r.summary}`,
      lead: { kind: "favicon", src: r.favicon },
      run: { kind: "go", href: sectionHref(r.id, "overview") },
    }));

  const documents = invoices.map(
    (i): StaticCommand => ({
      id: `invoice-${i.id}`,
      group: "Invoices",
      label: nameOf(i),
      sub: `${i.project.clientName}, ${formatRupees(amountOf(i))}${i.kind === "credit" ? ", credit note" : i.state === "overdue" ? `, ${daysLate(i, data.todayIso)}` : `, ${stateLabel[i.state].toLowerCase()}`}`,
      keywords: `invoice ${i.title}`,
      lead: { kind: "glyph", state: stateGlyph[i.state] },
      run: { kind: "go", href: `/admin/invoices/${i.id}` },
    }),
  );

  const account: StaticCommand = { id: "sign-out", group: "Account", label: "Sign out", keywords: "log out", lead: { kind: "icon", name: "user" }, run: { kind: "sign-out" } };

  // saved, so only with a database behind them; the Pipeline and Invoices have their own (C), which open the form in place
  const add: StaticCommand[] = data.live
    ? [
        ...(may(me, "projects") ? [{ id: "new-request", group: "Add", label: "New request", keywords: "client lead call referral", lead: { kind: "icon", name: "plus" }, run: { kind: "go", href: "/admin/pipeline?new=1" } } satisfies StaticCommand] : []),
        ...(may(me, "money") ? [{ id: "new-invoice", group: "Add", label: "New invoice", keywords: "bill payment", lead: { kind: "icon", name: "plus" }, run: { kind: "go", href: "/admin/invoices?new=1" } } satisfies StaticCommand] : []),
        ...(may(me, "clients") ? [{ id: "new-broadcast", group: "Add", label: "New broadcast", keywords: "email newsletter clients referrers", lead: { kind: "icon", name: "plus" }, run: { kind: "go", href: "/admin/broadcasts?new=1" } } satisfies StaticCommand] : []),
        { id: "new-post", group: "Add", label: "New post", keywords: "social linkedin x instagram", lead: { kind: "icon", name: "plus" }, run: { kind: "go", href: "/admin/social?new=1" } } satisfies StaticCommand,
      ]
    : [];

  return [...go, ...clients, ...documents, ...add, account];
}
